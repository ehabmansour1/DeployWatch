# Chrome Web Store listing

Everything needed to submit `extension/` to the Chrome Web Store
([developer dashboard](https://chrome.google.com/webstore/devconsole), one-time $5 registration).
Upload the `deploy-watch-extension-<version>.zip` from the GitHub release.

## Store listing

**Name:** Deploy Watch — GitHub Actions & Gitea deploy alerts

**Summary (≤132 chars):**
See running GitHub Actions and Gitea deploys on a toolbar badge, and get notified the moment a deploy fails.

**Category:** Developer Tools · **Language:** English

**Description:**

> Deploy Watch puts every deploy from all your repositories one click away — GitHub Actions and Gitea Actions side by side — and tells you the moment one fails.
>
> • Toolbar badge with the number of deploys running right now, and a red "!" after a failure
> • Desktop notification when a deploy fails (and optionally when one succeeds)
> • Popup feed: In Progress, All, Failed, Succeeded, filter by repository
> • Live job steps and an estimated progress bar for running deploys
> • Works with GitHub, GitHub Enterprise Server and self-hosted Gitea (Forgejo experimental)
>
> Deploy Watch is open source (MIT). The extension connects to your own Deploy Watch server — a free, two-minute deploy on Vercel or Cloudflare — which holds your tokens. The extension never sees your tokens and never reads the pages you visit.
>
> Set up: https://github.com/ehabmansour1/DeployWatch
> Live demo: https://deploy-watch-demo.vercel.app

**Screenshots (1280×800):** `docs/images/store-screenshot-1280x800.png`
(more can be made from the popup / dashboard images in `docs/images/`).

**Icon:** `extension/icons/icon-128.png`

**Homepage:** https://github.com/ehabmansour1/DeployWatch · **Support:** https://github.com/ehabmansour1/DeployWatch/issues

## Privacy tab

**Single purpose:** Show the status of the user's CI/CD deploys (GitHub Actions / Gitea Actions) from the user's own Deploy Watch server, with a badge and notifications.

**Permission justifications:**

| Permission | Why |
|---|---|
| `storage` | Saves the user's server URL, access code and notification settings, and the last feed so the popup opens instantly. |
| `alarms` | Checks the user's Deploy Watch server every 30–60 seconds to update the badge. |
| `notifications` | Tells the user when a deploy fails (and, if they turn it on, succeeds). |

No host permissions: requests go only to the server URL the user enters, which allows them with CORS.

**Remote code:** No — all code is in the package.

**Data use:** The extension stores the server URL and access code locally (`chrome.storage.local`) and sends the access code only to that server. It does not collect, sell or transfer user data, and has no analytics.
Tick: *Authentication information* (the access code, stored locally) — not sold, not used for unrelated purposes, not used for creditworthiness.

**Privacy policy URL:** https://github.com/ehabmansour1/DeployWatch/blob/main/SECURITY.md
