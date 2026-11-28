importScripts("common.js");

const ALARM = "dw-poll";
const FAST = 0.5; // minutes, while something is running
const SLOW = 1;   // minutes, when idle

chrome.runtime.onInstalled.addListener(() => { schedule(SLOW); poll(); });
chrome.runtime.onStartup.addListener(() => { schedule(SLOW); poll(); });
chrome.alarms.onAlarm.addListener(a => { if (a.name === ALARM) poll(); });

chrome.runtime.onMessage.addListener((msg, _sender, reply) => {
  if (msg && msg.type === "poll") { poll().then(reply); return true; }
});

chrome.notifications.onClicked.addListener(async id => {
  const { links = {} } = await chrome.storage.session.get("links");
  if (links[id]) chrome.tabs.create({ url: links[id] });
  chrome.notifications.clear(id);
});

function schedule(minutes) {
  chrome.alarms.get(ALARM, a => {
    if (!a || a.periodInMinutes !== minutes) chrome.alarms.create(ALARM, { periodInMinutes: minutes });
  });
}

async function setBadge(text, color) {
  await chrome.action.setBadgeText({ text });
  if (color) await chrome.action.setBadgeBackgroundColor({ color });
}

async function poll() {
  const s = await getSettings();
  if (!s.server || !s.code) {
    await setBadge("?", "#8b949e");
    await chrome.action.setTitle({ title: "Deploy Watch: click to connect your server" });
    return { ok: false, error: "nocode" };
  }
  let data;
  try {
    data = await fetchJSON(s.server, "/api/deploys", s.code);
  } catch (e) {
    await setBadge(e.message === "unauthorized" ? "?" : "×", "#8b949e");
    await chrome.action.setTitle({ title: "Deploy Watch: " + (e.message === "unauthorized" ? "wrong access code" : "connection problem") });
    await chrome.storage.local.set({ lastError: e.message });
    return { ok: false, error: e.message };
  }

  const runs = data.runs || [];
  const { prev = {} } = await chrome.storage.local.get("prev");
  const next = {};
  for (const r of runs) {
    const key = r.repo + "#" + r.id;
    const st = runState(r);
    next[key] = st;
    // Alert only on a transition we saw happen (was running, now finished).
    if (prev[key] === "running" && st !== "running") {
      if (st === "failure" && s.notifyFailure) await notify(r, "🔴 Deploy FAILED", true);
      if (st === "success" && s.notifySuccess) await notify(r, "✅ Deploy succeeded", false);
    }
  }

  const running = runs.filter(r => runState(r) === "running").length;
  const recentFail = runs.some(r => runState(r) === "failure" &&
    Date.now() - new Date(r.updated || r.created).getTime() < 15 * 60 * 1000);
  if (running) await setBadge(String(running), "#d29922");
  else if (recentFail) await setBadge("!", "#f85149");
  else await setBadge("", null);
  await chrome.action.setTitle({ title: "Deploy Watch: " + (running ? running + " running" : "nothing running") });

  await chrome.storage.local.set({ prev: next, data, lastError: "" });
  schedule(running ? FAST : SLOW);
  return { ok: true, data };
}

async function notify(r, title, sticky) {
  const id = "dw-" + r.repo + "-" + r.id;
  const { links = {} } = await chrome.storage.session.get("links");
  links[id] = r.url;
  await chrome.storage.session.set({ links });
  chrome.notifications.create(id, {
    type: "basic",
    iconUrl: "icons/icon-128.png",
    title,
    message: r.name + "\n" + r.repo + " (" + (r.branch || "-") + ")",
    contextMessage: r.title || "",
    requireInteraction: sticky,
    priority: sticky ? 2 : 0
  });
}
