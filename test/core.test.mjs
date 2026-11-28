// node --test test/   — no network: fetch is replaced by a fake GitHub + Gitea.
import { test, beforeEach } from "node:test";
import assert from "node:assert/strict";

const now = Date.now();
const iso = (minAgo) => new Date(now - minAgo * 60000).toISOString();
let giteaUp = true;

const routes = {
  // ---- Gitea ----
  "https://git.example.com/api/v1/user": () => ({ login: "me" }),
  "https://git.example.com/api/v1/user/orgs?limit=50": () => [{ username: "infra" }],
  "https://git.example.com/api/v1/user/actions/runs?limit=50": () => ({ workflow_runs: [] }),
  "https://git.example.com/api/v1/repos/search?limit=50&page=1&sort=updated&order=desc": () => ({
    data: [{ full_name: "infra/web", updated_at: iso(5) }],
  }),
  "https://git.example.com/api/v1/orgs/infra/actions/runs?limit=50&page=1": () => ({
    workflow_runs: [
      { id: 7, path: "deploy-staging.yml@refs/heads/staging", head_branch: "staging", status: "running", conclusion: null,
        created_at: iso(2), updated_at: "0001-01-01T00:00:00Z", html_url: "https://git.example.com/infra/web/actions/runs/7",
        head_sha: "abcdef1234", repository: { full_name: "infra/web" }, actor: { login: "omar" } },
      { id: 6, path: "lint.yml@refs/pull/12/head", head_branch: "", status: "completed", conclusion: "success",
        created_at: iso(30), updated_at: iso(29), repository: { full_name: "infra/web" } },
      { id: 5, path: "lint.yml@refs/heads/main", head_branch: "main", status: "completed", conclusion: "failure",
        created_at: iso(40), updated_at: iso(39), repository: { full_name: "infra/web" } },
    ],
  }),
  "https://git.example.com/api/v1/orgs/infra/actions/runs?limit=50&page=2": () => ({ workflow_runs: [] }),
  "https://git.example.com/api/v1/repos/infra/web/raw/.gitea/workflows/deploy-staging.yml?ref=staging": () =>
    new Response("name: Deploy staging\non: push\n"),
  "https://git.example.com/api/v1/repos/infra/web/actions/runs/7/jobs?limit=50": () => ({
    jobs: [{ name: "build", status: "completed", conclusion: "skipped", started_at: "1970-01-01T00:00:00Z", completed_at: "1970-01-01T00:00:00Z" }],
  }),
  // ---- GitHub ----
  "https://api.github.com/user": () => ({ login: "me" }),
  "https://api.github.com/user/orgs?per_page=100": () => [],
  "https://api.github.com/user/repos?affiliation=owner&per_page=100&sort=pushed": () => [
    { full_name: "me/app", pushed_at: iso(10) },
    { full_name: "infra/web", pushed_at: iso(10) }, // a GitHub mirror of the Gitea repo
    { full_name: "me/old", pushed_at: iso(60 * 24 * 90) },
  ],
  "https://api.github.com/repos/me/app/actions/runs?per_page=10": () => ({
    workflow_runs: [
      { id: 101, name: "Deploy production", path: ".github/workflows/deploy.yml", status: "completed", conclusion: "success",
        created_at: iso(20), updated_at: iso(18), repository: { full_name: "me/app" }, head_sha: "1234567890" },
      { id: 100, name: "Tests", path: ".github/workflows/test.yml", status: "completed", conclusion: "success",
        created_at: iso(25), updated_at: iso(24), repository: { full_name: "me/app" } },
    ],
  }),
};

const calls = [];
beforeEach(() => { calls.length = 0; giteaUp = true; });
globalThis.fetch = async (url) => {
  url = String(url);
  calls.push(url);
  if (!giteaUp && url.startsWith("https://git.example.com")) return new Response("down", { status: 502 });
  const h = routes[url];
  if (!h) return new Response("not found", { status: 404 });
  const out = h();
  return out instanceof Response ? out : Response.json(out);
};

const { buildFeed, handleApi, config } = await import("../lib/core.js");
const env = { ACCESS_CODE: "secret", GITHUB_TOKEN: "gh", GITEA_URL: "https://git.example.com/", GITEA_TOKEN: "gt" };

test("merges Gitea and GitHub, keeps deploys, failures and running runs", async () => {
  const feed = await buildFeed(env, null);
  const ids = feed.runs.map((r) => r.forge + ":" + r.id);
  assert.deepEqual(ids.sort(), ["gitea:5", "gitea:7", "github:101"].sort());
  const run = feed.runs.find((r) => r.id === 7);
  assert.equal(run.name, "Deploy staging"); // from the YAML on its branch
  assert.equal(run.status, "in_progress");
  assert.equal(run.branch, "staging");
  assert.equal(run.updated, run.created); // 0001-01-01 is "never"
  assert.equal(feed.forges.gitea, "git.example.com");
  assert.deepEqual(feed.errors, []);
});

test("skips GitHub mirrors of Gitea repos and stale repos", async () => {
  await buildFeed(env, null);
  assert.ok(!calls.some((u) => u.includes("api.github.com/repos/infra/web")));
  assert.ok(!calls.some((u) => u.includes("api.github.com/repos/me/old")));
});

test("a forge outage keeps that forge's previous runs", async () => {
  const prev = await buildFeed(env, null);
  giteaUp = false;
  const feed = await buildFeed({ ...env, GITEA_URL: "https://git.example.com" }, prev);
  assert.ok(feed.runs.some((r) => r.forge === "gitea" && r.id === 7));
  assert.equal(feed.errors.length, 1);
  assert.match(feed.errors[0], /Gitea/);
});

test("API: access code, CORS preflight, steps", async () => {
  const getFeed = () => buildFeed(env, null);
  const r401 = await handleApi(new Request("https://x/api/deploys"), env, getFeed);
  assert.equal(r401.status, 401);
  const pre = await handleApi(new Request("https://x/api/deploys", { method: "OPTIONS" }), env, getFeed);
  assert.equal(pre.status, 204);
  assert.equal(pre.headers.get("access-control-allow-origin"), "*");
  const ok = await handleApi(new Request("https://x/api/deploys", { headers: { "x-access-code": "secret" } }), env, getFeed);
  assert.equal(ok.status, 200);
  const steps = await handleApi(new Request("https://x/api/steps?repo=infra/web&run=7&forge=gitea", { headers: { "x-access-code": "secret" } }), env, getFeed);
  const body = await steps.json();
  assert.equal(body.steps[0].started, null); // 1970 is "never"
});

test("refuses to run without ACCESS_CODE, demo mode needs nothing", async () => {
  const r = await handleApi(new Request("https://x/api/deploys"), { GITHUB_TOKEN: "gh" }, async () => ({}));
  assert.equal(r.status, 503);
  const d = await handleApi(new Request("https://x/api/deploys"), { DEMO: "1" }, () => buildFeed({ DEMO: "1" }));
  const feed = await d.json();
  assert.equal(feed.demo, true);
  assert.ok(feed.runs.length > 5);
});

test("config parsing", () => {
  const c = config({ GITHUB_OWNERS: "a, b c", WATCH_PATTERN: "release|deploy", SKIP_GITHUB_MIRRORS: "false" });
  assert.deepEqual(c.githubOwners, ["a", "b", "c"]);
  assert.ok(c.watch.test("Release v2"));
  assert.equal(c.skipMirrors, false);
});
