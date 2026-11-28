// Deploy Watch core: builds the live feed from GitHub Actions and Gitea / Forgejo Actions.
// Platform-agnostic (fetch + Web Response only) — used by the Vercel functions in /api
// and by the Cloudflare Worker in /cloudflare.

import { demoFeed, demoSteps, demoRepoRuns } from "./demo.js";

// ---------- config ----------
const list = (v) => String(v || "").split(/[\s,]+/).map((s) => s.trim()).filter(Boolean);
const num = (v, d) => (Number.isFinite(Number(v)) && String(v).trim() !== "" ? Number(v) : d);

export function config(env) {
  return {
    accessCode: env.ACCESS_CODE || "",
    demo: /^(1|true|yes)$/i.test(env.DEMO || ""),
    githubToken: env.GITHUB_TOKEN || "",
    githubApi: (env.GITHUB_API_URL || "https://api.github.com").replace(/\/+$/, ""),
    githubOwners: list(env.GITHUB_OWNERS),
    giteaToken: env.GITEA_TOKEN || "",
    giteaUrl: (env.GITEA_URL || "").replace(/\/+$/, ""),
    giteaOwners: list(env.GITEA_OWNERS),
    watch: new RegExp(env.WATCH_PATTERN || "deploy", "i"),
    activeDays: num(env.ACTIVE_DAYS, 30),
    maxRepos: num(env.MAX_REPOS, 40),
    skipMirrors: !/^(0|false|no)$/i.test(env.SKIP_GITHUB_MIRRORS || ""),
  };
}

// ---------- HTTP helpers ----------
const UA = "deploy-watch (+https://github.com/ehabmansour1/DeployWatch)";
export const REPO_RE = /^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/;

function ghFetch(cfg, path) {
  return fetch(cfg.githubApi + path, {
    headers: {
      Authorization: `Bearer ${cfg.githubToken}`,
      Accept: "application/vnd.github+json",
      "X-GitHub-Api-Version": "2022-11-28",
      "User-Agent": UA,
    },
  });
}
const gh = (cfg, path) => ghFetch(cfg, path).then((r) =>
  r.ok ? r.json() : Promise.reject(new Error(`GitHub ${path} -> ${r.status}`)));

function gtFetch(cfg, path) {
  return fetch(cfg.giteaUrl + "/api/v1" + path, {
    headers: { Authorization: `token ${cfg.giteaToken}`, Accept: "application/json", "User-Agent": UA },
  });
}
const gt = (cfg, path) => gtFetch(cfg, path).then((r) =>
  r.ok ? r.json() : Promise.reject(new Error(`Gitea ${path} -> ${r.status}`)));

const giteaOn = (cfg) => Boolean(cfg.giteaToken && cfg.giteaUrl);
const githubOn = (cfg) => Boolean(cfg.githubToken);

// ---------- normalising ----------
// Gitea uses 0001-01-01 (runs) or 1970-01-01 (skipped jobs) for "never"
const gtime = (t) => (t && Date.parse(t) > 946684800000 ? t : null);
// Gitea / Forgejo: completed | in_progress | running | queued | waiting | blocked ... -> GitHub's three
function gstatus(o) {
  if (o.status === "completed") return { status: "completed", conclusion: o.conclusion || "cancelled" };
  if (o.status === "in_progress" || o.status === "running") return { status: "in_progress", conclusion: null };
  return { status: "queued", conclusion: null };
}
const cleanRef = (ref) => String(ref || "")
  .replace(/^refs\/(heads|tags)\//, "")
  .replace(/^refs\/pull\/(\d+)\/(head|merge)$/, "PR #$1");

function slimGithub(r) {
  return {
    id: r.id,
    forge: "github",
    repo: (r.repository && r.repository.full_name) || "",
    name: r.name,
    file: String(r.path || "").split("/").pop(),
    branch: r.head_branch,
    status: r.status === "completed" || r.status === "in_progress" ? r.status : "queued", // waiting/requested/pending -> queued
    conclusion: r.conclusion,
    actor: r.actor && r.actor.login,
    avatar: r.actor && r.actor.avatar_url,
    created: r.created_at,
    updated: r.updated_at,
    url: r.html_url,
    event: r.event,
    sha: (r.head_sha || "").slice(0, 7),
    title: r.display_title,
  };
}

// Gitea's workflows API only reads the default branch, so the display name of a workflow
// comes from its YAML on the run's branch. Cached per instance; misses are cached too.
const wfNames = new Map(); // "repo|file" -> { name, at }
const WF_TTL = 3600000;
const NAME_LOOKUPS_PER_BUILD = 12; // keeps Cloudflare's per-request subrequest budget safe

async function giteaWorkflowName(cfg, repo, file, branch) {
  let name = null;
  for (const dir of [".gitea/workflows", ".forgejo/workflows", ".github/workflows"]) {
    try {
      const ref = branch && !branch.startsWith("PR #") ? "?ref=" + encodeURIComponent(branch) : "";
      const res = await gtFetch(cfg, `/repos/${repo}/raw/${dir}/${encodeURIComponent(file)}${ref}`);
      if (!res.ok) continue;
      const m = (await res.text()).match(/^name:\s*(.+?)\s*$/m);
      if (m) name = m[1].replace(/^(["'])(.*)\1$/, "$2");
      break;
    } catch { /* next dir */ }
  }
  wfNames.set(repo + "|" + file, { name, at: Date.now() });
}

function slimGitea(r) {
  const repo = (r.repository && r.repository.full_name) || "";
  const [file, ref = ""] = String(r.path || "").split("@");
  const st = gstatus(r);
  const named = wfNames.get(repo + "|" + file);
  return {
    id: r.id,
    forge: "gitea",
    repo,
    name: (named && named.name) || file.replace(/\.ya?ml$/i, ""),
    file,
    branch: cleanRef(r.head_branch || ref),
    status: st.status,
    conclusion: st.conclusion,
    actor: r.actor && r.actor.login,
    avatar: r.actor && r.actor.avatar_url,
    created: r.created_at,
    updated: gtime(r.updated_at) || r.created_at,
    url: r.html_url,
    event: r.event,
    sha: (r.head_sha || "").slice(0, 7),
    title: r.display_title,
  };
}

async function slimGiteaRuns(cfg, raw) {
  const todo = new Map();
  for (const r of raw) {
    const repo = (r.repository && r.repository.full_name) || "";
    const [file, ref = ""] = String(r.path || "").split("@");
    const key = repo + "|" + file;
    const hit = wfNames.get(key);
    if (!todo.has(key) && !(hit && Date.now() - hit.at < WF_TTL)) todo.set(key, [repo, file, cleanRef(r.head_branch || ref)]);
  }
  await Promise.all([...todo.values()].slice(0, NAME_LOOKUPS_PER_BUILD).map((a) => giteaWorkflowName(cfg, ...a)));
  return raw.map(slimGitea);
}

// ---------- Gitea / Forgejo ----------
const cache = new Map(); // small per-instance TTL cache
async function cached(key, ttl, fn) {
  const hit = cache.get(key);
  if (hit && Date.now() - hit.at < ttl) return hit.value;
  try {
    const value = await fn();
    cache.set(key, { at: Date.now(), value });
    return value;
  } catch (e) {
    if (hit) return hit.value; // serve stale on error
    throw e;
  }
}

async function giteaRepos(cfg) {
  return cached("gitea-repos", 600000, async () => {
    const repos = [];
    for (let page = 1; page <= 6; page++) {
      const d = await gt(cfg, `/repos/search?limit=50&page=${page}&sort=updated&order=desc`);
      const rows = d.data || [];
      repos.push(...rows);
      if (rows.length < 50) break;
    }
    return repos;
  });
}

async function giteaOwners(cfg) {
  return cached("gitea-owners", 600000, async () => {
    const me = await gt(cfg, "/user");
    if (cfg.giteaOwners.length) {
      return cfg.giteaOwners.map((n) => ({ name: n, kind: n.toLowerCase() === me.login.toLowerCase() ? "me" : "org" }));
    }
    const orgs = await gt(cfg, "/user/orgs?limit=50").catch(() => []);
    return [{ name: me.login, kind: "me" }, ...orgs.map((o) => ({ name: o.username || o.name, kind: "org" }))];
  });
}

async function giteaFeed(cfg) {
  const owners = await giteaOwners(cfg);
  const calls = [];
  for (const o of owners) {
    if (o.kind === "me") calls.push(gt(cfg, "/user/actions/runs?limit=50").catch(() => null));
    else for (const page of [1, 2]) {
      calls.push(gt(cfg, `/orgs/${encodeURIComponent(o.name)}/actions/runs?limit=50&page=${page}`).catch(() => null));
    }
  }
  const [repos, ...pages] = await Promise.all([giteaRepos(cfg).catch(() => []), ...calls]);
  if (pages.every((p) => p === null)) throw new Error("Gitea runs listing failed");
  const byKey = new Map();
  for (const p of pages) for (const r of (p && p.workflow_runs) || []) {
    byKey.set(((r.repository && r.repository.full_name) || "") + "#" + r.id, r);
  }
  return { runs: await slimGiteaRuns(cfg, [...byKey.values()]), repos };
}

// ---------- GitHub ----------
async function githubOwners(cfg) {
  return cached("github-owners", 600000, async () => {
    const me = await gh(cfg, "/user");
    if (cfg.githubOwners.length) {
      return Promise.all(cfg.githubOwners.map(async (n) => {
        if (n.toLowerCase() === me.login.toLowerCase()) return { name: n, kind: "me" };
        const u = await gh(cfg, `/users/${encodeURIComponent(n)}`).catch(() => ({ type: "Organization" }));
        return { name: n, kind: u.type === "Organization" ? "org" : "user" };
      }));
    }
    const orgs = await gh(cfg, "/user/orgs?per_page=100").catch(() => []);
    return [{ name: me.login, kind: "me" }, ...orgs.map((o) => ({ name: o.login, kind: "org" }))];
  });
}

async function githubFeed(cfg, cutoff, skip) {
  const owners = await githubOwners(cfg);
  const listings = await Promise.all(owners.map((o) => gh(cfg,
    o.kind === "me" ? "/user/repos?affiliation=owner&per_page=100&sort=pushed"
      : o.kind === "org" ? `/orgs/${encodeURIComponent(o.name)}/repos?per_page=100&sort=pushed`
        : `/users/${encodeURIComponent(o.name)}/repos?per_page=100&sort=pushed&type=owner`).catch(() => null)));
  if (listings.every((l) => l === null)) throw new Error("GitHub repo listing failed");
  const seen = new Set();
  const active = [];
  for (const r of listings.flat().filter(Boolean)) {
    if (seen.has(r.full_name)) continue;
    seen.add(r.full_name);
    if (r.pushed_at && r.pushed_at >= cutoff && !r.archived && !r.fork && !skip.has(r.full_name.toLowerCase())) active.push(r);
  }
  active.sort((a, b) => (a.pushed_at < b.pushed_at ? 1 : -1));
  const polled = active.slice(0, cfg.maxRepos);
  const lists = await Promise.all(polled.map((r) =>
    gh(cfg, `/repos/${r.full_name}/actions/runs?per_page=10`).then((d) => d.workflow_runs || []).catch(() => [])));
  return {
    runs: lists.flat().map(slimGithub),
    repos: polled.map((r) => ({ name: r.full_name, pushed_at: r.pushed_at, forge: "github" })),
  };
}

// ---------- feed ----------
// prev = last good snapshot; a forge that errors keeps its previous runs, so a hiccup never
// makes a running deploy vanish (which would also swallow its "finished" alert).
export async function buildFeed(env, prev) {
  const cfg = config(env);
  if (cfg.demo) return demoFeed();
  const cutoff = new Date(Date.now() - cfg.activeDays * 86400000).toISOString();
  const prevOf = (forge) => ((prev && prev.runs) || []).filter((r) => r.forge === forge);
  const keep = (r) => cfg.watch.test(r.name || "") || cfg.watch.test(r.file || "") ||
    r.conclusion === "failure" || r.status !== "completed";
  const errors = [];

  let gRuns = [], gRepos = [];
  if (giteaOn(cfg)) {
    try {
      const g = await giteaFeed(cfg);
      gRuns = g.runs.filter(keep);
      gRepos = g.repos;
    } catch (e) {
      errors.push(String(e.message || e));
      gRuns = prevOf("gitea");
      gRepos = (cache.get("gitea-repos") || {}).value || [];
    }
  }
  // A repo that lives on Gitea is usually only mirrored to GitHub: don't poll it twice.
  const skip = new Set(cfg.skipMirrors ? gRepos.map((r) => r.full_name.toLowerCase()) : []);

  let hRuns = [], hRepos = [];
  if (githubOn(cfg)) {
    try {
      const h = await githubFeed(cfg, cutoff, skip);
      hRuns = h.runs.filter(keep);
      hRepos = h.repos;
    } catch (e) {
      errors.push(String(e.message || e));
      hRuns = prevOf("github");
      hRepos = ((prev && prev.repos) || []).filter((r) => r.forge === "github");
    }
  }

  const repos = new Map();
  for (const r of gRepos) {
    if (r.updated_at >= cutoff && !r.archived) repos.set(r.full_name, { name: r.full_name, pushed_at: r.updated_at, forge: "gitea" });
  }
  for (const r of hRepos) if (!repos.has(r.name)) repos.set(r.name, r);

  return {
    updated: new Date().toISOString(),
    forges: { github: githubOn(cfg), gitea: giteaOn(cfg) ? new URL(cfg.giteaUrl).host : false },
    errors,
    repos: [...repos.values()].sort((a, b) => (a.name.toLowerCase() < b.name.toLowerCase() ? -1 : 1)),
    runs: [...gRuns, ...hRuns].sort((a, b) => new Date(b.created) - new Date(a.created)),
  };
}

export async function repoRuns(env, repo, forge) {
  const cfg = config(env);
  if (cfg.demo) return demoRepoRuns(repo);
  const want = (f) => !forge || forge === f;
  const [g, h] = await Promise.allSettled([
    want("gitea") && giteaOn(cfg)
      ? gt(cfg, `/repos/${repo}/actions/runs?limit=50`).then((d) => slimGiteaRuns(cfg, d.workflow_runs || []))
      : Promise.resolve([]),
    want("github") && githubOn(cfg)
      ? gh(cfg, `/repos/${repo}/actions/runs?per_page=50`).then((d) => (d.workflow_runs || []).map(slimGithub))
      : Promise.resolve([]),
  ]);
  if (g.status === "rejected" && h.status === "rejected") throw g.reason;
  return [...(g.value || []), ...(h.value || [])].sort((a, b) => new Date(b.created) - new Date(a.created));
}

export async function runSteps(env, repo, runId, forge) {
  const cfg = config(env);
  if (cfg.demo) return demoSteps(runId);
  if (forge === "gitea") {
    const d = await gt(cfg, `/repos/${repo}/actions/runs/${runId}/jobs?limit=50`);
    return (d.jobs || []).map((j) => {
      const st = gstatus(j);
      return { name: j.name, status: st.status, conclusion: st.conclusion, started: gtime(j.started_at), completed: gtime(j.completed_at) };
    });
  }
  const d = await gh(cfg, `/repos/${repo}/actions/runs/${runId}/jobs?per_page=50`);
  return (d.jobs || []).map((j) => ({
    name: j.name, status: j.status, conclusion: j.conclusion, started: j.started_at, completed: j.completed_at,
  }));
}

// ---------- shared API router ----------
const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "X-Access-Code, Content-Type",
  "Access-Control-Allow-Methods": "GET, OPTIONS",
  "Access-Control-Max-Age": "86400",
};
export function json(obj, status = 200) {
  return new Response(JSON.stringify(obj), {
    status,
    headers: { "content-type": "application/json", "cache-control": "no-store", "x-robots-tag": "noindex", ...CORS },
  });
}

function sameString(a, b) {
  if (typeof a !== "string" || typeof b !== "string" || a.length !== b.length) return false;
  let d = 0;
  for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return d === 0;
}

// Returns null when the access code is fine, else an error Response.
export function checkAccess(env, code) {
  const cfg = config(env);
  if (cfg.demo) return null;
  if (!cfg.accessCode) return json({ error: "server not configured: set ACCESS_CODE" }, 503);
  if (!githubOn(cfg) && !giteaOn(cfg)) return json({ error: "server not configured: set GITHUB_TOKEN and/or GITEA_URL + GITEA_TOKEN" }, 503);
  return sameString(code || "", cfg.accessCode) ? null : json({ error: "unauthorized" }, 401);
}

// getFeed: () => Promise<snapshot> — lets each platform cache the feed its own way.
export async function handleApi(request, env, getFeed) {
  const url = new URL(request.url);
  if (request.method === "OPTIONS") return new Response(null, { status: 204, headers: CORS });
  const denied = checkAccess(env, request.headers.get("x-access-code"));
  if (denied) return denied;

  if (url.pathname === "/api/deploys") {
    const repo = url.searchParams.get("repo");
    if (!repo) return json(await getFeed());
    if (!REPO_RE.test(repo)) return json({ error: "bad repo" }, 400);
    const forge = url.searchParams.get("forge");
    try {
      return json({ updated: new Date().toISOString(), repo, runs: await repoRuns(env, repo, forge === "gitea" || forge === "github" ? forge : null) });
    } catch (e) { return json({ error: String(e.message || e) }, 502); }
  }

  if (url.pathname === "/api/steps") {
    const runId = (url.searchParams.get("run") || "").replace(/[^0-9]/g, "");
    const repo = url.searchParams.get("repo") || "";
    if (!runId || !REPO_RE.test(repo)) return json({ error: "run and repo required" }, 400);
    let forge = url.searchParams.get("forge");
    if (forge !== "gitea" && forge !== "github") {
      const snap = await getFeed().catch(() => null);
      const hit = ((snap && snap.runs) || []).find((r) => r.repo === repo && String(r.id) === runId);
      forge = (hit && hit.forge) || "github";
    }
    try {
      return json({ updated: new Date().toISOString(), steps: await runSteps(env, repo, runId, forge) });
    } catch (e) { return json({ error: String(e.message || e) }, 502); }
  }
  return json({ error: "not found" }, 404);
}
