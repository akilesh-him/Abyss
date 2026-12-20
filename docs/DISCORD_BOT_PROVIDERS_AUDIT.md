# Discord bot provider audit

Date: 2026-12-20

## What the links must host

The bot uploads the repo's `dist/` build:

| Measure | Full build | Optimized `web` build | Small build | Tiny build |
| --- | --- | --- | --- | --- |
| Files | 3,259 | 298 | 298 | 293 |
| Total size | ~838 MB | 31.5 MiB | 27.2 MiB | ~22.1 MiB |
| Largest file | `vm/ubuntu/rootfs.xz` (~23.0 MiB) | `games/game-art.js` (~8.46 MiB) | `games/game-art.js` (~4.69 MiB) | `games/game-art.js` (~3.83 MiB) |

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

## Providers (15 total; all no login)

| Key | Provider | Build | Free expiry | Limits that matter | Status |
| --- | --- | --- | --- | --- | --- |
| `beacon` | beacon.host | full | 24h | 10,000 files, 10 GB, 250 MB/file, 5 publishes/h per IP | Fixed: unknown types (such as `vm/linux.iso`) now use `application/octet-stream` |
| `vercel` | Vercel temporary (`vercel deploy --temporary`) | full | 1h | 100 MB/file, 1 GB total | Works; CLI strips `CI` and Vercel token vars |
| `zerodeploy` | ZeroDeploy Drop API | web | 72h | 50 MB/file, 5,000 files, 100 MB total, 5/h per IP | Works |
| `cool` | Cool Computers | web | 24h | 1,000 files, 10 MiB/file, 100 MiB total | Fixed by skipping `standalone.html`; local deploy passed |
| `blue83` | 83blue (`upload.83blue.com`) | web | 30 days | 300 files, 50 MB, static web files only | Replaces SimpleHost. Skips paths with spaces and `.bin`; local deploy passed |
| `whdrop` | wh-drop (`api.xdr.no`) | web | 24h | 1,000 files, 25 MB/file, 100 MB total | Works |
| `herenow` | here.now | web | 24h | 2,500 files per site, 250 MB/file anonymous | Works |
| `zipsite` | zipsite.eu | web | free site | 100 MB zip, 250 MB unpacked, 10,000 files, 60 deploys/h | Works; token cached in `discord-bot/.cache/zipsite.json` |
| `anyshare` | anyshare.ai | web | 1h | 50 MB per upload, 1,000 files | Works |
| `flypod` | flypod.dev | small | 14 days | 30 MB content, 800 files, 36 MB zip | Fixed by skipping `standalone.html`; local deploy passed |
| `harvis` | harvis.dev | web | 24h | 50 MB, 500 files | Fixed: retries network and 502/503/504 responses; local deploy passed |
| `deedpage` | deed.page | tiny | permanent | 25 sites, 25 MB per site, 60 publishes/h | Replaces InstantDeploy. Manifest + presigned PUT flow; local deploy passed |
| `waft` | waft.page | small | 7 days | 30 MB unpacked, 5,000 files | Fixed by skipping `standalone.html`; local deploy passed |
| `shipstatic` | ShipStatic | web | 3 days unclaimed | 500 files, 50 MB total, 20 MB/file | Fixed: removed invalid custom `via` tag; local deploy passed |
| `dropcat` | DropCat | web (static only) | 7 days | 50 MB, 1,000 files, web extensions only | Fixed: dropped `.wasm`, `.xml`, `.csv` and `.pdf` from the zip; local deploy passed |

The bot refreshes every hour, so the short-lived links are replaced before they
expire (except anyshare's 1h link, which may briefly expire near the next run).

### Removed providers

SimpleHost and InstantDeploy were removed after the 2026-12-20 GitHub Actions
run failed with `fetch failed` for both. Live checks from multiple regions
showed the SimpleHost host returned a TLS alert and the InstantDeploy API
timed out. They were replaced by 83blue and deed.page, which need no login and
passed live deploy tests.

### Optimized builds (`site-build.js`)

Most no-login hosts have a 25-100 MB / 1,000-file limit, while the full build is
~838 MB and 3,259 files. The bot builds an optimized copy once per process and
reuses it for every provider:

1. `game-pictures/` is replaced by compressed WebP data URLs (128px for `web`,
   88px for `small`, 64px for `tiny`) inlined into `games/game-art.js` and
   `shared/provider-catalog.json`. No `game-pictures/` references remain, so
   covers still load without 2,890 separate files.
2. `img/` images are recompressed (max width 512px on web/small, 384px on tiny).
3. Files over 300 KB in `vm/`, `terminal/` and `boxedwine/` are skipped
   (23 files), but `vm/vm-hub.mjs` and the other small VM modules stay, so the
   desktop Chrome button still opens.
4. `apps/wispcraft/` is skipped because its `assets.epw` is 10.8 MiB.
5. `standalone.html` (~21 MB) is skipped because no host needs the offline copy.
6. Docs and non-runtime files are skipped: `.ts`, `.md`, `.map`, `.sh`,
   `.config`, `.xz`, `.txt`, `_headers` and `sherpa/LICENSE`. This keeps the
   optimized builds under 300 files (needed for 83blue).
7. The `tiny` tier also skips the 2.47 MB motion wallpaper MP4 and the `.bin`
   firmware files, so it stays under deed.page's 25 MB limit and passes its
   `.bin` blocklist.

Local build checks (2026-12-20):

- `web`: 298 files, 33,064,516 bytes (31.53 MiB), largest 8.46 MiB.
- `small`: 298 files, 28,559,228 bytes (27.24 MiB), largest 4.69 MiB.
- `tiny`: 293 files, ~22.1 MiB, largest 3.83 MiB.

Local live deploy tests passed for `cool`, `flypod`, `waft`, `shipstatic`,
`dropcat`, `harvis`, `blue83` and `deedpage`. `beacon` could not be reached
from the local network; its MIME fix is checked by the next Actions run.

## Not added / rejected

| Provider | Reason |
| --- | --- |
| Cloudflare Pages, Netlify, EdgeOne Pages | Removed earlier; need account + token. User said do not add them back. |
| Spacefast | Anonymous preview `claim.url` carries the private Space key, and unclaimed Spaces return 403 for non-allowlisted types. Not a public working link. |
| is-on.site | Needs an account and verified email; REST API is on paid plans. |
| ship.page, drophtml.page | 100 files or 25 MB limits below the optimized build. |
| DeployQC | No-account upload works in the browser only; the API needs an account API key. |
| upload.tf, app.nz, dropto.run | API needs an account key or CLI login. |
| blitz.cloud, fylo.host, oxypages, nippy.host | Need an account, or links expire in 30 minutes to 25 MB, below the build. |
| shipsite.co, shipsite.sh, stasho, temp.md, publish.my, drophtml, sitebin, iko, freekit, htmlshare, dropthehassle | Too small, time-limited, or need an email/login. |

## Implementation notes / caveats

- Provider keys stay server-side; none of these providers need an API key.
- The `vercel` CLI requires Node >= 22, so `discord-bot/package.json` sets
  `engines.node >= 22`.
- The bot runs on GitHub Actions (`.github/workflows/discord-bot.yml`) every
  hour with `node src/index.js --once`. Each run builds `dist/`, deploys, posts
  the links to Discord, and exits. A manual run can pick one provider with the
  `provider` input. There is no Render service anymore. `/deploy` needs a
  long-running process, so it only works when the bot runs as `npm start`.
- The first GitHub Actions run (6 of 15 live) showed `standalone.html` inflating
  the optimized build to ~49 MB. It is now skipped, so Cool Computers, flypod
  and waft fit their limits.
- `zipsite` stores its registration token in `discord-bot/.cache/zipsite.json`
  (gitignored). Every GitHub Actions run starts without that cache and registers
  once.
- If a saved zipsite token gets 401/403, the bot registers a new site once and
  retries.
- Request errors now prefer the server's `message` over a short error code tag,
  include the network cause (for example `ENOTFOUND`), and retry dropped
  connections and temporary 502/503/504 responses twice.
- `dropcat` sends a static-web-only zip: `.wasm`, `.d.ts`, `.md`, `.sh`, `.bin`,
  `.xz`, `.config` and extensionless files are left out because DropCat
  rejects them.
