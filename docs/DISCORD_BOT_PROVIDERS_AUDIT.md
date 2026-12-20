# Discord bot provider audit

Date: 2026-12-19

## What the links must host

The bot uploads the repo's `dist/` build:

| Measure | Full build | Optimized `web` build | Small build |
| --- | --- | --- | --- |
| Files | 3,259 | 338 | 338 |
| Total size | ~838 MB | ~31.7 MiB | ~27.4 MiB |
| Largest file | `vm/ubuntu/rootfs.xz` (~23.0 MiB) | `games/game-art.js` (~8.46 MiB) | `games/game-art.js` (~4.69 MiB) |
| Zip | n/a | ~16.5 MiB | ~13.4 MiB |
| tar.gz | n/a | ~16.5 MiB | n/a |

`os/os-apps.mjs` and `os/os-ui.mjs` import `../vm/vm-hub.mjs`, and the desktop
shell loads `os/icons/chrome.png`. `game-pictures/` holds the game cover art.

## Why the old links were broken

- **Pictures did not load.** Old providers skipped `game-pictures/`, so covers
  such as `game-pictures/cl1v1lol.webp` returned 404.
- **The Chrome button did not open.** Lite mirrors skipped `vm/`, so the import
  of `../vm/vm-hub.mjs` failed and `os/os-apps.mjs` never defined
  `window.OSApps`.
- **Single-file drops** only publish `standalone.html`; the covers, VM modules
  and external shell icons are not in that build.

## Requirement change: no-login providers only

Cloudflare Pages, EdgeOne Pages and Netlify were removed and are NOT added back.
A provider is used only if it needs **no account, login, token or API key** and
can host a **working** site.

## Added providers (15 total, 14 new; all no login)

| Key | Provider | Build | Free expiry | Limits that matter | Status |
| --- | --- | --- | --- | --- | --- |
| `beacon` | beacon.host | full | 24h | 10,000 files, 10 GB, 250 MB/file, 5 publishes/h per IP | Existing; full build fits |
| `vercel` | Vercel temporary (`vercel deploy --temporary`) | full | 1h | 100 MB/file, 1 GB total | Added. No account/token; CLI strips `CI` and Vercel token vars |
| `zerodeploy` | ZeroDeploy Drop API | web | 72h | 50 MB/file, 5,000 files, 100 MB total, 5/h per IP | Added. `POST /drop`, tar.gz |
| `cool` | Cool Computers | web | 24h | 1,000 files, 10 MiB/file, 100 MiB total | Added. `POST /api/publish?name=...`, zip |
| `simplehost` | SimpleHost | web | 24h | 1,000 files, 200 MB/file, 5 requests/h per IP | Added. Manifest, presigned PUTs, finalize |
| `whdrop` | wh-drop (`api.xdr.no`) | web | 24h | 1,000 files, 25 MB/file, 100 MB total | Added. Manifest, presigned PUTs, finalize |
| `herenow` | here.now | web | 24h | 2,500 files per site, 250 MB/file anonymous | Added. Manifest, presigned PUTs, finalize; `X-HereNow-Client` |
| `zipsite` | zipsite.eu | web | free site | 100 MB zip, 250 MB unpacked, 10,000 files, 60 deploys/h | Added. Register once, save token in `discord-bot/.cache/zipsite.json` |
| `anyshare` | anyshare.ai | web | 1h | 50 MB per upload, 1,000 files | Added. Multipart zip to `/api/v1/sites` |
| `flypod` | flypod.dev | small | 14 days | 30 MB content, 800 files, 36 MB zip | Added. `POST /sites`, zip |
| `harvis` | harvis.dev | web | 24h | 50 MB, 500 files | Added. `POST /api/upload` with raw zip body |
| `instantdeploy` | InstantDeploy.site | web | 24h | 100 MB max file, per-IP rate limit | Added. Multipart `file` to `/v1/ship` |
| `waft` | waft.page | small | 7 days | 30 MB unpacked, 5,000 files | Added. Raw zip body to `/api/v1/sites`; small build fits 30 MB |
| `shipstatic` | ShipStatic | web | 3 days unclaimed | 500 files, 50 MB total, 20 MB/file | Re-added with optimized build. Multipart `files[]` to `/deployments` |
| `dropcat` | DropCat | web (static only) | 7 days | 50 MB, 1,000 files, web extensions only | Added. Multipart `site` to `/deploy`; filters out 29 non-web files (`*.d.ts`, `.md`, `.sh`, VM bios helpers) |

The bot refreshes every hour, so the short-lived links are replaced before they
expire (except anyshare's 1h link, which may briefly expire near the next run).

### Optimized build (`site-build.js`)

Most no-login hosts have a 25-100 MB / 1,000-file limit, while the full build is
~838 MB and 3,259 files. The bot builds an optimized copy once per process and
reuses it for every provider:

1. `game-pictures/` is replaced by compressed WebP data URLs (128px for `web`,
   88px for `small`) inlined into `games/game-art.js` and
   `shared/provider-catalog.json`. No `game-pictures/` references remain, so
   covers still load without 2,890 separate files.
2. `img/` images are recompressed (max width 512px) to save space.
3. Files over 300 KB in `vm/`, `terminal/` and `boxedwine/` are skipped
   (25 files), but `vm/vm-hub.mjs` and the other small VM modules stay, so the
   desktop Chrome button still opens.
4. `apps/wispcraft/` is skipped on both tiers because its `assets.epw` is
   10.8 MiB (above Cool's 10 MiB per-file limit). The motion wallpaper stays.
5. `standalone.html` (~21 MB) is skipped on both tiers because no host needs
   the offline copy and it pushed the build over the 30 MB and 20 MB limits.
6. The `small` tier uses smaller covers for flypod's 30 MB limit.

Local build checks passed (no live provider calls were made):

- `web`: 338 files, 33,270,855 bytes (31.7 MiB), largest 8.46 MiB, zip 16.5 MiB,
  tar.gz 16.5 MiB.
- `small`: 338 files, 28,765,567 bytes (27.4 MiB), largest 4.69 MiB, zip
  13.4 MiB; no PE/ELF/Mach-O headers found.
- Both builds contain `index.html`, `os/os-apps.mjs`, `vm/vm-hub.mjs`; both have
  0 remaining `game-pictures/` paths and 2,603 game-art entries using data URLs.
- `games/game-art.js` parses, `shared/provider-catalog.json` parses, syntax
  check and provider import pass.

## Not added / rejected

| Provider | Reason |
| --- | --- |
| Cloudflare Pages, Netlify, EdgeOne Pages | Removed earlier; need account + token. User said do not add them back. |
| Spacefast | Anonymous preview `claim.url` carries the private Space key, and unclaimed Spaces return 403 for non-allowlisted types such as `.wasm`/`.mp4`. Not a public working link. |
| here.now (full build) | 2,500 files/site; full build has 3,259. Now used with optimized build (338 files). |
| ship.page, drophtml.page, deed.page | 100 files or 25 MB limits below the optimized build. ShipStatic was re-added because its 500-file/50 MB limits fit the optimized build. |
| DeployQC | No-account upload works in the browser only; the API needs an account API key. |
| upload.tf, app.nz, dropto.run | API needs an account key or CLI login. |
| 83blue | 300-file site limit is below the 338-file optimized build. |
| blitz.cloud, fylo.host, oxypages, nippy.host | Need an account, or links expire in 30 minutes to 25 MB, below the build. |
| shipsite.co, shipsite.sh, stasho, temp.md, publish.my, drophtml, oxypages, sitebin, fylo, iko, freekit, htmlshare, dropthehassle | Too small, time-limited, or need an email/login. |

## Implementation notes / caveats

- Provider keys stay server-side; none of these providers need an API key.
- The `vercel` CLI requires Node >= 22, so `discord-bot/package.json` now sets
  `engines.node >= 22`.
- The bot runs on GitHub Actions (`.github/workflows/discord-bot.yml`) every
  hour with `node src/index.js --once`. Each run builds `dist/`, deploys, posts
  the links to Discord, and exits. A manual run can pick one provider with the
  `provider` input. There is no Render service anymore. `/deploy` needs a
  long-running process, so it only works when the bot runs as `npm start`.
- The first GitHub Actions run (6 of 15 live) showed `standalone.html` inflating
  the optimized build to ~49 MB. It is now skipped, so the build is back to
  ~31.7 MiB (web) / ~27.4 MiB (small).
- `zipsite` stores its registration token in `discord-bot/.cache/zipsite.json`
  (gitignored). A restart without a persistent disk registers a new free site;
  every GitHub Actions run starts without that cache and registers once.
- If a saved zipsite token gets 401/403, the bot registers a new site once and
  retries.
- **No live deploy was tested.** Limits and response shapes were checked against
  vendor docs/OpenAPI, and the optimized artifacts were built and checked
  locally. The first live `/deploy` run should be watched for provider-specific
  HTTP errors (rate limits, content screening, or changed APIs).
- `dropcat` sends a static-web-only zip: `.d.ts`, `.md`, `.sh`, `.bin`, `.xz`,
  `.config` and extensionless files are left out because DropCat rejects them
  (`FORBIDDEN_EXTENSION`). The remaining ~309 files include the page, scripts,
  covers and game art.
