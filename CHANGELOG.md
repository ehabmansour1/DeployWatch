# Changelog

## 1.0.0 — 2026-11-29

First public release.

- Live dashboard (PWA) of GitHub Actions and Gitea / Forgejo Actions deploys: In Progress, All, Failed, Succeeded, per-repo history.
- Gitea / Forgejo support via the organisation-wide runs API, with real workflow names read from the YAML on the run's branch.
- Failure alerts (notification, toast, beep) for runs that were running and then failed.
- Live job steps for running deploys.
- Chrome extension: running-deploys badge, failure / success notifications, popup feed; connects to any Deploy Watch server.
- Deploy to Vercel (default) or Cloudflare Workers (Durable Object poller with WebSocket push), or run on any Node.js 20+ server.
- Access code required; CORS-enabled API for the extension; demo mode with sample data.
