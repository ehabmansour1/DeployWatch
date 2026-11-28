// Regenerates docs/images/*.png from the demo data:  node scripts/screenshots/shoot.mjs
// Uses the Chrome you already have (headless, throwaway profile). Override with CHROME=path.
import { spawn, execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.join(here, "..", "..");
const out = path.join(root, "docs", "images");
const PORT = 8799;
const chrome = process.env.CHROME || [
  "C:/Program Files/Google/Chrome/Application/chrome.exe",
  "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
  "/usr/bin/google-chrome", "/usr/bin/chromium",
].find((p) => fs.existsSync(p));
if (!chrome) throw new Error("Chrome not found; set CHROME=/path/to/chrome");

const server = spawn(process.execPath, [path.join(root, "scripts", "dev-server.mjs")], {
  env: { ...process.env, DEMO: "1", PORT: String(PORT) }, stdio: "ignore",
});
await new Promise((r) => setTimeout(r, 1500));
if (server.exitCode !== null) throw new Error(`demo server did not start (is port ${PORT} in use?)`);

const profile = fs.mkdtempSync(path.join(os.tmpdir(), "dw-shot-"));
function shot(url, file, w, h, scale = 1) {
  execFileSync(chrome, [
    "--headless=new", "--disable-gpu", "--hide-scrollbars", "--no-first-run", "--mute-audio",
    `--user-data-dir=${profile}`, `--window-size=${w},${h}`, `--force-device-scale-factor=${scale}`,
    "--allow-file-access-from-files", "--virtual-time-budget=4000",
    `--screenshot=${path.join(out, file)}`, url,
  ], { stdio: "ignore", timeout: 60000 });
  console.log("wrote", file);
}

// demo cycles: wait for a moment when several deploys are running at once
let ready = false;
for (let i = 0; i < 160 && !ready; i++) {
  const d = await (await fetch(`http://localhost:${PORT}/api/deploys`)).json();
  const live = d.runs.filter((r) => r.status === "in_progress");
  ready = live.length >= 3 && live.every((r) => Date.now() - new Date(r.created) > 60000);
  if (!ready) await new Promise((r) => setTimeout(r, 2000));
}
const base = `http://localhost:${PORT}/?embed`;
try {
  shot(base, "dashboard-in-progress.png", 1280, 720);
  shot(base + "#all", "dashboard-all.png", 1280, 900);
  const phone = pathToFileURL(path.join(here, "phone-frame.html")).href + "?src=" + encodeURIComponent(base + "#all");
  shot(phone, "dashboard-mobile.png", 520, 920, 2);
  const popup = pathToFileURL(path.join(here, "popup-preview.html")).href + `?server=http://localhost:${PORT}`;
  shot(popup + "&steps", "extension-popup.png", 460, 590, 2);
  shot(popup + "&tab=all", "extension-popup-all.png", 460, 590, 2);
  const social = pathToFileURL(path.join(here, "social.html")).href;
  shot(social, "social-preview.png", 1280, 640);
  shot(social, "store-screenshot-1280x800.png", 1280, 800);
} finally {
  server.kill();
  fs.rmSync(profile, { recursive: true, force: true });
}
