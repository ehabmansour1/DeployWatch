# Contributing

Thanks for helping! Deploy Watch has no dependencies and no build step — keep it that way.

```bash
DEMO=1 node scripts/dev-server.mjs   # http://localhost:8787, sample data, no tokens
npm test                             # node --test, fetch is mocked
```

- **Server code** is in `lib/core.js` (shared), `api/` (Vercel) and `cloudflare/worker.js`.
  Platform code only caches and routes; feed logic belongs in `lib/core.js`.
- **Dashboard**: `public/index.html` (plain HTML/CSS/JS). **Extension**: `extension/` (Manifest V3).
- Add a test in `test/` for any change to how runs are fetched or normalised.
- If you change the UI, regenerate the screenshots: `node scripts/screenshots/shoot.mjs`.
- New forge (GitLab, Bitbucket…)? Add a `xxxFeed(cfg)` next to `giteaFeed` that returns runs in the
  same shape (`id, forge, repo, name, file, branch, status, conclusion, created, updated, url, …`).

Releases: bump `extension/manifest.json` and `package.json`, add a CHANGELOG entry, then push an
annotated tag `vX.Y.Z` — GitHub Actions attaches the extension zip to the release.
