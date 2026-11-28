const $ = id => document.getElementById(id);
let code = "", server = "";
const ui = { runs: [], repos: [], updated: null, filter: "running", repo: "" };
const expanded = new Set();
const stepsHtml = {}; // last rendered steps per run, so re-renders don't flicker

function esc(s) { return String(s || "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c])); }
function fmtAgo(iso) {
  const s = (Date.now() - new Date(iso).getTime()) / 1000;
  if (s < 60) return Math.floor(s) + "s ago";
  if (s < 3600) return Math.floor(s / 60) + "m ago";
  if (s < 86400) return Math.floor(s / 3600) + "h ago";
  return Math.floor(s / 86400) + "d ago";
}
function fmtDur(s) {
  s = Math.max(0, Math.round(s));
  if (s < 60) return s + "s";
  if (s < 3600) return Math.floor(s / 60) + "m " + (s % 60) + "s";
  return Math.floor(s / 3600) + "h " + Math.floor((s % 3600) / 60) + "m";
}
function runDuration(r) {
  const end = runState(r) === "running" ? Date.now() : new Date(r.updated).getTime();
  return Math.max(0, (end - new Date(r.created).getTime()) / 1000);
}
// Median duration of completed runs per workflow, used to estimate progress.
function medians() {
  const by = {};
  for (const r of ui.runs) {
    if (r.status !== "completed") continue;
    (by[r.repo + "#" + r.name] = by[r.repo + "#" + r.name] || []).push(runDuration(r));
  }
  const out = {};
  for (const k in by) { const a = by[k].sort((x, y) => x - y); out[k] = a[Math.floor(a.length / 2)]; }
  return out;
}

function card(r, med) {
  const st = runState(r);
  const label = { running: r.status === "queued" ? "QUEUED" : "RUNNING", success: "SUCCESS",
    failure: "FAILED", cancelled: (r.conclusion || "cancelled").toUpperCase() }[st];
  const el = runDuration(r);
  let line = '<div class="pline"><div class="fill" style="width:0"></div></div>';
  if (st === "running") {
    const m = med[r.repo + "#" + r.name];
    line = `<div class="pline ${m ? "run" : "det"}"><div class="fill" style="width:${m ? Math.min(96, el / m * 100) : 0}%"></div></div>`;
  } else if (st === "success") line = '<div class="pline ok"><div class="fill"></div></div>';
  else if (st === "failure") line = '<div class="pline bad"><div class="fill"></div></div>';
  const ago = st === "running" ? "" : " · " + fmtAgo(r.updated || r.created);
  return `<div class="card s-${st}" data-url="${esc(r.url)}">
    <div class="row">
      ${r.avatar ? `<img class="avatar" src="${esc(r.avatar)}" alt="">` : ""}
      <div class="main">
        <div class="wf">${esc(r.name)}</div>
        <div class="meta">${r.forge === "gitea" ? '<span class="forge">gitea</span> ' : ""}${esc(r.repo)} · <b>${esc(r.branch || "-")}</b> · ${esc(r.sha)}</div>
      </div>
      <div class="right">
        <div class="state ${st}">${label}</div>
        <div class="time">${fmtDur(el)}${st === "running" ? " elapsed" : ago}</div>
      </div>
    </div>
    ${line}
    ${st === "running" ? `<button class="stepbtn" data-run="${r.id}">${expanded.has(r.id) ? "Hide steps" : "Show steps"}${r.title ? " · " + esc(r.title) : ""}</button>` : ""}
    ${st === "running" && expanded.has(r.id) ? `<div class="steps" id="steps-${r.id}">${stepsHtml[r.id] || '<div class="more">Loading steps…</div>'}</div>` : ""}
  </div>`;
}

function render() {
  let runs = ui.runs;
  if (ui.repo) runs = runs.filter(r => r.repo === ui.repo);
  if (ui.filter === "running") {
    const cutoff = Date.now() - 5 * 60 * 1000;
    runs = runs.filter(r => runState(r) === "running" ||
      (runState(r) === "failure" && new Date(r.updated || r.created).getTime() >= cutoff));
  } else if (ui.filter !== "all") runs = runs.filter(r => runState(r) === ui.filter);

  const med = medians();
  $("feed").innerHTML = runs.length ? runs.map(r => card(r, med)).join("")
    : `<div class="empty">${ui.filter === "running" ? "No deploys running right now" : "Nothing here yet"}</div>`;
  if (ui.updated) $("updated").textContent = "updated " + fmtAgo(ui.updated);

  const repos = [...new Set([...(ui.repos || []).map(r => r.name || r), ...ui.runs.map(r => r.repo)])].sort();
  const sel = $("repoSel");
  if (sel.options.length - 1 !== repos.length) {
    sel.innerHTML = '<option value="">All repos</option>' + repos.map(n => `<option>${esc(n)}</option>`).join("");
    sel.value = ui.repo;
  }
}

function refreshSteps() {
  for (const id of expanded) {
    const run = ui.runs.find(r => r.id === id && runState(r) === "running");
    if (run) loadSteps(run);
  }
}

function stepDot(s) {
  if (s.status === "completed") return s.conclusion === "success" ? "ok" : s.conclusion === "failure" ? "bad" : "";
  return s.status === "in_progress" ? "cur" : "";
}
function stepTime(s) {
  if (s.started && s.completed) return fmtDur((new Date(s.completed) - new Date(s.started)) / 1000);
  if (s.started) return fmtDur((Date.now() - new Date(s.started)) / 1000) + " …";
  return "";
}
async function loadSteps(run) {
  let html;
  try {
    const data = await fetchJSON(server, `/api/steps?repo=${encodeURIComponent(run.repo)}&run=${run.id}&forge=${run.forge || "github"}`, code);
    const steps = data.steps || [];
    if (!steps.length) html = '<div class="more">No step data yet…</div>';
    else {
      const cur = steps.findIndex(s => s.status === "in_progress");
      const show = cur === -1 ? steps : steps.slice(0, cur + 1);
      html = show.map(s => `<div class="srow ${stepDot(s) === "cur" ? "cur" : ""}"><span class="sdot ${stepDot(s)}"></span>` +
        `<span class="sname">${esc(s.name)}</span><span class="stime">${stepTime(s)}</span></div>`).join("") +
        (steps.length > show.length ? `<div class="more">+ ${steps.length - show.length} pending steps</div>` : "");
    }
  } catch { html = stepsHtml[run.id] || '<div class="more">Couldn\'t load steps</div>'; }
  stepsHtml[run.id] = html;
  const el = $("steps-" + run.id);
  if (el) el.innerHTML = html;
}

function apply(data) {
  ui.runs = data.runs || [];
  ui.updated = data.updated;
  if (data.repos) ui.repos = data.repos;
  $("live").classList.remove("off");
  $("banner").style.display = "none";
  render();
  refreshSteps();
}

async function refresh() {
  const res = await chrome.runtime.sendMessage({ type: "poll" });
  if (res && res.ok) return apply(res.data);
  if (res && res.error === "unauthorized") return showGate("Your access code no longer works");
  $("live").classList.add("off");
  $("banner").style.display = "block";
  $("banner").textContent = "Connection problem — retrying… (" + (res ? res.error : "no response") + ")";
}

function showGate(msg) {
  $("app").hidden = true;
  $("gate").hidden = false;
  $("gateErr").textContent = msg || "";
  $("server").value = server;
  (server ? $("passcode") : $("server")).focus();
}

async function unlock() {
  const srv = normalizeServer($("server").value);
  const c = $("passcode").value.trim();
  if (!srv) { $("gateErr").textContent = "Enter your Deploy Watch server URL"; return; }
  $("gateErr").textContent = "Checking…";
  try {
    await fetchJSON(srv, "/api/deploys", c);
  } catch (e) {
    $("gateErr").textContent = e.message === "unauthorized" ? "Wrong access code" : "Can't reach " + srv + " (" + e.message + ")";
    return;
  }
  code = c; server = srv;
  await chrome.storage.local.set({ server: srv, code: c, prev: {} });
  $("open").href = srv + "/";
  $("gate").hidden = true;
  $("app").hidden = false;
  refresh();
}

document.addEventListener("click", e => {
  const sb = e.target.closest(".stepbtn");
  if (sb) {
    e.stopPropagation();
    const id = Number(sb.dataset.run);
    expanded.has(id) ? expanded.delete(id) : expanded.add(id);
    render();
    refreshSteps();
    return;
  }
  const c = e.target.closest(".card");
  if (c && c.dataset.url) chrome.tabs.create({ url: c.dataset.url });
});
document.querySelectorAll(".tab").forEach(t => t.addEventListener("click", () => {
  document.querySelectorAll(".tab").forEach(x => x.classList.remove("on"));
  t.classList.add("on");
  ui.filter = t.dataset.f;
  render();
}));
$("repoSel").addEventListener("change", e => { ui.repo = e.target.value; render(); });
$("updated").addEventListener("click", refresh);
$("unlock").addEventListener("click", unlock);
$("passcode").addEventListener("keydown", e => { if (e.key === "Enter") unlock(); });
$("server").addEventListener("keydown", e => { if (e.key === "Enter") $("passcode").focus(); });
$("gear").addEventListener("click", () => { $("settings").hidden = !$("settings").hidden; });
for (const k of ["notifyFailure", "notifySuccess"])
  $(k).addEventListener("change", e => chrome.storage.local.set({ [k]: e.target.checked }));
$("logout").addEventListener("click", async () => {
  await chrome.storage.local.set({ code: "", data: null });
  code = "";
  showGate();
});

(async function boot() {
  const s = await getSettings();
  $("notifyFailure").checked = s.notifyFailure;
  $("notifySuccess").checked = s.notifySuccess;
  code = s.code; server = s.server;
  if (!server || !code) return showGate();
  $("open").href = server + "/";
  $("app").hidden = false;
  const { data } = await chrome.storage.local.get("data");
  if (data) apply(data); // show the last snapshot instantly, then refresh
  refresh();
  setInterval(refresh, 15000);
  setInterval(render, 1000 * 5); // keep elapsed timers moving
})();
