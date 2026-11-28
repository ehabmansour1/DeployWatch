<div align="center">

# Deploy Watch — live GitHub Actions &amp; Gitea deploy monitor

**See every deploy that is running right now across all your repos, and get an alert the moment one fails.**
A live dashboard plus a Chrome extension for **GitHub Actions**, **Gitea Actions** and **Forgejo Actions**. Free, open source, self-hosted in two minutes on Vercel or Cloudflare.

[![Live demo](https://img.shields.io/badge/live%20demo-open-009fac)](https://deploy-watch-demo.vercel.app)
[![Latest release](https://img.shields.io/github/v/release/ehabmansour1/DeployWatch?label=extension&color=0067D6)](https://github.com/ehabmansour1/DeployWatch/releases/latest)
[![CI](https://img.shields.io/github/actions/workflow/status/ehabmansour1/DeployWatch/ci.yml?label=tests)](https://github.com/ehabmansour1/DeployWatch/actions)
[![License: MIT](https://img.shields.io/github/license/ehabmansour1/DeployWatch)](LICENSE)

![Deploy Watch dashboard: deploys running now across GitHub and Gitea repos](docs/images/dashboard-in-progress.png)

**[▶ Try the live demo](https://deploy-watch-demo.vercel.app)** · **[Deploy your own](#deploy-your-own)** · **[⬇ Chrome extension](https://github.com/ehabmansour1/DeployWatch/releases/latest)**

</div>

## Why Deploy Watch

GitHub shows Actions one repository at a time. When you ship from many repos — or across GitHub **and** a self-hosted Gitea / Forgejo — there is no single place that answers *"what is deploying right now, and did anything break?"* Deploy Watch is that place:

- **Every deploy in one live feed** — all your repos and organisations, GitHub and Gitea / Forgejo side by side, refreshed every 15 seconds.
- **"In Progress" view** — only what is running or queued now, with a progress bar estimated from that workflow's usual duration.
- **Failure alerts** — a desktop notification, toast and beep when a deploy that was running fails. Optional success notifications.
- **Live steps** — open a running deploy to see which job it is on and how long each took.
- **Chrome extension** — a toolbar badge with the number of running deploys (red `!` after a failure) and the full feed in a popup, without keeping a tab open.
- **Works with self-hosted forges** — Gitea Actions is first-class (Forgejo experimental): real workflow names, branches and PR numbers, a `GITEA` tag on each card.
- **Smart about mirrors** — repos that moved to Gitea and are only mirrored to GitHub are not polled twice.
- **Private by design** — your tokens stay on your server; browsers only get the feed, behind an access code. No accounts, no tracking, no third-party service.
- **Install as an app** — the dashboard is a PWA that works on phones too.

<p align="center">
  <img src="docs/images/dashboard-mobile.png" alt="Deploy Watch on a phone: all recent deploys with status" width="300">
  &nbsp;&nbsp;
  <img src="docs/images/extension-popup.png" alt="Deploy Watch Chrome extension popup showing running deploys and live job steps" width="380">
</p>

## What it watches

| Shown | When |
|---|---|
| Deploy workflows | Any workflow whose name or file matches `deploy` (change it with `WATCH_PATTERN`) |
| Failures | Any failed run — tests, security gates, builds — so nothing red goes unnoticed |
| Anything running | Every queued or in-progress run |

Repos with no push in the last 30 days are skipped (`ACTIVE_DAYS`).

## Deploy your own

You need an **access code** (any password you choose) and at least one token:

- **GitHub:** a token that can read Actions. A [fine-grained token](https://github.com/settings/personal-access-tokens/new) with *Actions: read* and *Metadata: read* on the repos you want, or a classic token with `repo` (+ `read:org` for organisations).
- **Gitea / Forgejo:** a token from *Settings → Applications* with **read** access to *repository*, *organization* and *user*, plus your server URL.

### Vercel (recommended)

[![Deploy with Vercel](https://vercel.com/button)](https://vercel.com/new/clone?repository-url=https%3A%2F%2Fgithub.com%2Fehabmansour1%2FDeployWatch&project-name=deploy-watch&repository-name=deploy-watch&env=ACCESS_CODE,GITHUB_TOKEN&envDescription=ACCESS_CODE%20is%20any%20password%20you%20choose.%20Add%20GITEA_URL%20and%20GITEA_TOKEN%20later%20for%20Gitea%20%2F%20Forgejo.&envLink=https%3A%2F%2Fgithub.com%2Fehabmansour1%2FDeployWatch%23configuration)

1. Click the button, sign in, and fill in `ACCESS_CODE` and `GITHUB_TOKEN`.
2. For Gitea / Forgejo, add `GITEA_URL` and `GITEA_TOKEN` in *Project → Settings → Environment Variables*, then redeploy.
3. Open your `https://<project>.vercel.app`, enter the access code — done. The free Hobby plan is plenty.

Or from a terminal:

```bash
git clone https://github.com/ehabmansour1/DeployWatch && cd DeployWatch
npx vercel link
npx vercel env add ACCESS_CODE production
npx vercel env add GITHUB_TOKEN production
npx vercel deploy --prod
```

### Cloudflare Workers

Runs one Durable Object that polls every 15 s while someone is watching and **pushes updates over WebSocket** — instant updates, free plan friendly.

```bash
git clone https://github.com/ehabmansour1/DeployWatch && cd DeployWatch
npx wrangler secret put ACCESS_CODE
npx wrangler secret put GITHUB_TOKEN      # and/or GITEA_TOKEN (set GITEA_URL in wrangler.toml [vars])
npx wrangler deploy
```

### Any Node.js server

```bash
ACCESS_CODE=... GITHUB_TOKEN=... PORT=8787 node scripts/dev-server.mjs
```

No dependencies, Node 20+. Put it behind HTTPS (Caddy, nginx) if it is reachable from the internet.

## Configuration

| Variable | Required | Default | What it does |
|---|---|---|---|
| `ACCESS_CODE` | yes | — | The code the dashboard and the extension ask for. The server refuses to run without it. |
| `GITHUB_TOKEN` | one of the two | — | Reads GitHub Actions. |
| `GITEA_URL` + `GITEA_TOKEN` | one of the two | — | Your Gitea / Forgejo, e.g. `https://git.example.com`. |
| `GITHUB_OWNERS` | no | you + your orgs | Comma-separated users / orgs to watch on GitHub. |
| `GITEA_OWNERS` | no | you + your orgs | Comma-separated users / orgs to watch on Gitea. |
| `WATCH_PATTERN` | no | `deploy` | Regex for which workflows count as deploys (name or file). E.g. `deploy\|release`. |
| `ACTIVE_DAYS` | no | `30` | Skip repos with no push in this many days. |
| `MAX_REPOS` | no | `40` | Most GitHub repos polled per refresh (keeps API use and Cloudflare subrequests in check). |
| `SKIP_GITHUB_MIRRORS` | no | `true` | Don't poll a GitHub repo that also exists on your Gitea (a mirror). |
| `GITHUB_API_URL` | no | `https://api.github.com` | For GitHub Enterprise Server: `https://github.example.com/api/v3`. |
| `DEMO` | no | — | `1` serves sample data and needs no tokens (that's how the live demo runs). |

API use is modest: GitHub is polled once per refresh (one call per active repo, within the 5,000 requests/hour limit); Gitea needs only a few calls per refresh thanks to its organisation-wide runs API.

## Chrome extension

The extension shows a badge with the number of running deploys and notifies you when one fails — even with no Deploy Watch tab open.

<img align="right" src="docs/images/extension-popup-all.png" alt="Deploy Watch extension: all recent deploys" width="300">

1. Download **`deploy-watch-extension-<version>.zip`** from the [latest release](https://github.com/ehabmansour1/DeployWatch/releases/latest) and unzip it.
2. Open `chrome://extensions`, turn on **Developer mode**, click **Load unpacked** and pick the unzipped folder.
3. Click the Deploy Watch icon, enter your server URL (e.g. `https://deploy-watch.vercel.app`) and your access code.
4. In ⚙ choose which notifications you want: failures (on by default) and successes.

Works in Chrome, Edge, Brave and other Chromium browsers. It needs no access to the sites you visit — only to your own Deploy Watch server.

Badge: **number** = deploys running · **!** = a deploy failed in the last 15 minutes · **?** = not connected.

<br clear="right">

## How it works

```
GitHub API ─┐                         ┌─ dashboard (PWA)  — polls 15 s, or WebSocket on Cloudflare
            ├─ your Deploy Watch ─────┤
Gitea API ──┘   server (tokens here)  └─ Chrome extension — polls every 30–60 s, badge + notifications
```

- [`lib/core.js`](lib/core.js) — builds the feed from both forges, normalises Gitea runs to GitHub's shape, and keeps the last good runs of a forge that hiccups so a running deploy never vanishes.
- [`api/`](api) — Vercel functions. [`cloudflare/worker.js`](cloudflare/worker.js) — Worker + Durable Object poller. [`public/`](public) — the dashboard. [`extension/`](extension) — the Chrome extension.
- Alerts fire only for runs seen **running** that then fail — no flood of old failures when you open the page.

## FAQ

**Is there a hosted version?** No — Deploy Watch runs on your own Vercel or Cloudflare account, so your tokens never leave your control. The [live demo](https://deploy-watch-demo.vercel.app) uses sample data.

**Which Gitea / Forgejo versions work?** Gitea **1.24 or newer** (it needs the Actions runs API, including the organisation-wide one). Forgejo support is **experimental**: it works where Forgejo's API matches Gitea's — please open an issue with your version if it doesn't.

**Does it support GitLab CI or Bitbucket Pipelines?** Not yet — PRs welcome (see CONTRIBUTING.md).

**Can I watch only some repos?** Yes — use a fine-grained token limited to those repos, or `GITHUB_OWNERS` / `GITEA_OWNERS`.

**Does it work with GitHub Enterprise Server?** Set `GITHUB_API_URL` to your instance's API URL.

**Why does Gitea need a read token for "user" and "organization"?** To list your organisations and read their run feeds in one call each.

## Development

```bash
DEMO=1 node scripts/dev-server.mjs      # http://localhost:8787 with sample data
npm test                                # node --test, no network
node scripts/screenshots/shoot.mjs      # regenerate docs/images with headless Chrome
```

See [CONTRIBUTING.md](CONTRIBUTING.md). Security issues: [SECURITY.md](SECURITY.md).

## License

[MIT](LICENSE) © Ehab Mansour
