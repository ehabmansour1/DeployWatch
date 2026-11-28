// Shared between the background worker and the popup.
// The server is your own Deploy Watch deployment (Vercel, Cloudflare or self-hosted).

function runState(r) {
  if (r.status === "in_progress" || r.status === "queued") return "running";
  if (r.conclusion === "success") return "success";
  if (r.conclusion === "failure") return "failure";
  return "cancelled";
}

function normalizeServer(s) {
  s = String(s || "").trim().replace(/\/+$/, "");
  if (s && !/^https?:\/\//i.test(s)) s = "https://" + s;
  return s;
}

async function getSettings() {
  return chrome.storage.local.get({ server: "", code: "", notifyFailure: true, notifySuccess: false });
}

// Throws Error("unauthorized") on a bad/missing code.
async function fetchJSON(server, path, code) {
  const res = await fetch(server + path, { headers: { "X-Access-Code": code }, cache: "no-store" });
  if (res.status === 401) throw new Error("unauthorized");
  if (!res.ok) {
    let msg = "HTTP " + res.status;
    try { const j = await res.json(); if (j.error) msg = j.error; } catch {}
    throw new Error(msg);
  }
  return res.json();
}
