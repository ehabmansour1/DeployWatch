// Deploy Watch on Cloudflare Workers: one Durable Object polls the forges every 15 s while
// someone is watching, keeps the snapshot in its storage and pushes changes over WebSocket.
// Static files (the dashboard) are served from /public by Workers Static Assets.
import { buildFeed, handleApi, checkAccess } from "../lib/core.js";

const POLL_MS = 15000;
const IDLE_MS = 10 * 60 * 1000; // stop polling 10 min after the last viewer

export class Poller {
  constructor(state, env) {
    this.state = state;
    this.env = env;
  }

  async snapshot() {
    let snap = await this.state.storage.get("feed");
    if (!snap) {
      snap = await buildFeed(this.env, null);
      await this.state.storage.put("feed", snap);
    }
    return snap;
  }

  async touch() {
    await this.state.storage.put("seen", Date.now());
    if (!(await this.state.storage.getAlarm())) await this.state.storage.setAlarm(Date.now() + 1000);
  }

  async fetch(request) {
    const url = new URL(request.url);
    await this.touch();
    if (url.pathname === "/snapshot") return Response.json(await this.snapshot());
    if (url.pathname === "/ws" && request.headers.get("Upgrade") === "websocket") {
      const pair = new WebSocketPair();
      this.state.acceptWebSocket(pair[1]);
      pair[1].send(JSON.stringify({ type: "snapshot", data: await this.snapshot() }));
      return new Response(null, { status: 101, webSocket: pair[0] });
    }
    return new Response("not found", { status: 404 });
  }

  webSocketMessage() {}
  webSocketClose(ws) { try { ws.close(); } catch {} }

  async alarm() {
    const prev = await this.state.storage.get("feed");
    try {
      const data = await buildFeed(this.env, prev);
      await this.state.storage.put("feed", data);
      if (!prev || JSON.stringify(prev.runs) !== JSON.stringify(data.runs)) {
        const msg = JSON.stringify({ type: "update", data });
        for (const ws of this.state.getWebSockets()) { try { ws.send(msg); } catch {} }
      }
    } catch { /* keep the last good snapshot */ }
    const seen = (await this.state.storage.get("seen")) || 0;
    if (this.state.getWebSockets().length || Date.now() - seen < IDLE_MS) {
      await this.state.storage.setAlarm(Date.now() + POLL_MS);
    }
  }
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const stub = env.POLLER.get(env.POLLER.idFromName("global"));

    if (url.pathname === "/ws") {
      if (request.headers.get("Upgrade") !== "websocket") return new Response("expected websocket", { status: 400 });
      const denied = checkAccess(env, url.searchParams.get("code"));
      if (denied) return denied;
      return stub.fetch("https://do/ws", request);
    }
    if (url.pathname.startsWith("/api/")) {
      return handleApi(request, env, () => stub.fetch("https://do/snapshot").then((r) => r.json()));
    }
    return env.ASSETS.fetch(request);
  },
};
