// Demo mode (DEMO=1): a believable, moving feed with no tokens — used by the public live demo
// and the screenshots. Runs cycle on the wall clock, so pollers see real running -> done transitions.

const LINK = "https://github.com/ehabmansour1/DeployWatch#live-demo";
const COLORS = ["#2f81f7", "#a371f7", "#3fb950", "#d29922", "#db61a2", "#39c5cf"];

function avatar(name) {
  const c = COLORS[[...name].reduce((a, ch) => a + ch.charCodeAt(0), 0) % COLORS.length];
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="64" height="64"><rect width="64" height="64" rx="32" fill="${c}"/>` +
    `<text x="32" y="41" font-family="Segoe UI,Arial,sans-serif" font-size="26" font-weight="700" fill="#fff" text-anchor="middle">${name.slice(0, 1).toUpperCase()}</text></svg>`;
  return "data:image/svg+xml;utf8," + encodeURIComponent(svg);
}

const SHAS = "4f1c9e2a7b3d8c6e5a0f9b2d1c7e4a8b3f6d0e9c2a5b7d1e8f3c6a0b9d2e5f7a1c4";
const sha = (n) => SHAS.slice(n % 40, (n % 40) + 7);

// Live cycles: [repo, forge, workflow, file, branch, actor, title, cycleSec, runSec, offsetSec, failEvery]
const LIVE = [
  ["acme/storefront", "github", "Deploy production", "deploy-prod.yml", "main", "maya", "Checkout: show delivery date before payment", 300, 210, 0, 3],
  ["platform/billing", "gitea", "Deploy staging → staging.example.com", "deploy-staging.yml", "staging", "omar", "Invoices: round VAT per line, not per total", 300, 200, 60, 4],
  ["acme/api", "github", "Deploy preview", "deploy-preview.yml", "PR #482", "lena", "Rate-limit the public search endpoint", 300, 190, 30, 0],
];

// History: [repo, forge, workflow, file, branch, actor, title, minutesAgo, durationSec, conclusion]
const HISTORY = [
  ["acme/mobile-app", "github", "Deploy to TestFlight", "deploy-ios.yml", "release/4.2", "sam", "Release 4.2.0", 12, 611, "success"],
  ["platform/infra", "gitea", "Deploy cluster config", "deploy.yml", "main", "omar", "Bump ingress controller to 1.12", 26, 204, "success"],
  ["acme/storefront", "github", "Security gate", "security.yml", "main", "maya", "Checkout: show delivery date before payment", 34, 88, "failure"],
  ["acme/docs", "github", "Deploy docs site", "deploy-docs.yml", "main", "lena", "Add webhooks guide", 51, 73, "success"],
  ["platform/billing", "gitea", "Deploy production", "deploy-prod.yml", "main", "omar", "Invoices: credit notes", 95, 252, "success"],
  ["acme/api", "github", "Deploy production", "deploy-prod.yml", "main", "lena", "Cache product lookups for 30s", 140, 187, "cancelled"],
  ["acme/mobile-app", "github", "Deploy to Play Store (internal)", "deploy-android.yml", "release/4.2", "sam", "Release 4.2.0", 190, 534, "failure"],
  ["platform/infra", "gitea", "Deploy cluster config", "deploy.yml", "main", "omar", "Rotate registry credentials", 260, 199, "success"],
  ["acme/storefront", "github", "Deploy production", "deploy-prod.yml", "main", "maya", "Faster image CDN", 330, 166, "success"],
];

function liveRuns(now) {
  const out = [];
  LIVE.forEach(([repo, forge, name, file, branch, actor, title, cycle, run, offset, failEvery], i) => {
    const t = Math.floor(now / 1000) - offset;
    const n = Math.floor(t / cycle);
    for (const k of [n, n - 1]) {
      const start = (k * cycle + offset) * 1000;
      const done = start + run * 1000;
      const running = now < done;
      const failed = failEvery && k % failEvery === 0;
      // a "Deploy preview" waits in the queue for its first 20 s
      const queued = running && i === 2 && now - start < 20000;
      out.push({
        id: 900000 + i * 100000 + (k % 100000), forge, repo, name, file, branch,
        status: running ? (queued ? "queued" : "in_progress") : "completed",
        conclusion: running ? null : failed ? "failure" : "success",
        actor, avatar: avatar(actor),
        created: new Date(start).toISOString(),
        updated: new Date(running ? now : done).toISOString(),
        url: LINK, event: "push", sha: sha(k + i * 7), title,
      });
    }
  });
  return out;
}

function historyRuns(now) {
  return HISTORY.map(([repo, forge, name, file, branch, actor, title, ago, dur, conclusion], i) => {
    const start = now - ago * 60000 - (now % 60000);
    return {
      id: 500000 + i, forge, repo, name, file, branch, status: "completed", conclusion,
      actor, avatar: avatar(actor),
      created: new Date(start).toISOString(),
      updated: new Date(start + dur * 1000).toISOString(),
      url: LINK, event: "push", sha: sha(i * 3 + 11), title,
    };
  });
}

export function demoFeed() {
  const now = Date.now();
  const runs = [...liveRuns(now), ...historyRuns(now)].sort((a, b) => new Date(b.created) - new Date(a.created));
  const repos = [...new Map(runs.map((r) => [r.repo, { name: r.repo, pushed_at: r.created, forge: r.forge }])).values()]
    .sort((a, b) => (a.name < b.name ? -1 : 1));
  return { updated: new Date(now).toISOString(), demo: true, forges: { github: true, gitea: "git.example.com" }, errors: [], repos, runs };
}

export function demoRepoRuns(repo) {
  return demoFeed().runs.filter((r) => r.repo === repo);
}

const JOBS = ["Install dependencies", "Lint & unit tests", "Build", "Upload artifacts", "Deploy", "Smoke tests"];
export function demoSteps(runId) {
  const run = demoFeed().runs.find((r) => String(r.id) === String(runId));
  if (!run) return [];
  const start = new Date(run.created).getTime();
  const end = new Date(run.updated).getTime();
  const total = run.status === "completed" ? end - start : Math.max(end - start, 1);
  const live = LIVE.find((l) => l[0] === run.repo && l[2] === run.name);
  const planned = (live ? live[8] : total / 1000) * 1000;
  const slice = planned / JOBS.length;
  const now = Date.now();
  return JOBS.map((name, i) => {
    const s = start + i * slice, e = s + slice;
    if (run.status === "completed" || now >= e) return { name, status: "completed", conclusion: "success", started: new Date(s).toISOString(), completed: new Date(e).toISOString() };
    if (now >= s) return { name, status: "in_progress", conclusion: null, started: new Date(s).toISOString(), completed: null };
    return { name, status: "queued", conclusion: null, started: null, completed: null };
  });
}
