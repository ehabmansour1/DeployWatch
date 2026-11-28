# Security

Deploy Watch holds forge tokens on your server, so please report vulnerabilities privately:
use **[Report a vulnerability](https://github.com/ehabmansour1/DeployWatch/security/advisories/new)**
on GitHub rather than opening a public issue. I aim to reply within a few days.

## How your data is protected

- Tokens (`GITHUB_TOKEN`, `GITEA_TOKEN`) live only in your server's environment. Browsers and the
  extension never see them — they get the feed, which contains run names, branches, commit titles
  and links.
- Every API call needs the `ACCESS_CODE` (sent as the `X-Access-Code` header, or `?code=` on the
  Cloudflare WebSocket). The server refuses to start serving without one.
- Use a long, random access code and read-only tokens: GitHub *Actions: read* + *Metadata: read*;
  Gitea *read* on repository, organization and user.
- The API allows cross-origin requests (so the extension works without broad host permissions);
  that is safe because nothing is returned without the access code.
- Pages are served with `noindex` so a self-hosted dashboard is not picked up by search engines.
