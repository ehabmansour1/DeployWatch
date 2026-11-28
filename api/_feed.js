// Vercel: no background poller, so the feed is rebuilt on demand at most every FEED_TTL ms
// per warm instance (concurrent requests share one build). Clients poll every 15 s.
import { buildFeed } from "../lib/core.js";

const FEED_TTL = 10000;
let last = null;      // { at, data }
let building = null;  // Promise

export function getFeed() {
  if (last && Date.now() - last.at < FEED_TTL) return Promise.resolve(last.data);
  if (!building) {
    building = buildFeed(process.env, last && last.data)
      .then((data) => { last = { at: Date.now(), data }; return data; })
      .finally(() => { building = null; });
  }
  return building;
}
