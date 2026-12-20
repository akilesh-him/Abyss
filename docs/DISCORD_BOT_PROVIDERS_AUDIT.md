# Discord bot provider audit

Date: 2026-12-20

## Active providers (10; all no login)

Only hosts that load the site, allow the proxy service worker, and work from
the user's network are registered. The bot refreshes them every hour from
GitHub Actions (`node src/index.js --once`).

| Key | Provider | Build | Free expiry | Notes |
| --- | --- | --- | --- | --- |
| `zerodeploy` | ZeroDeploy Drop API | optimized `web` | 72 hours | Service worker and Chrome proxy verified live |
| `cool` | Cool Computers | optimized `web` | 24 hours | Service worker and Chrome proxy verified live |
| `herenow` | here.now | optimized `web` | 24 hours | Service worker and Chrome proxy verified live |
| `anyshare` | anyshare.ai | optimized `web` | 1 hour | Service worker and Chrome proxy verified live |
| `flypod` | flypod.dev | optimized `small` | 14 days | Service worker and Chrome proxy verified live |
| `deedpage` | deed.page | optimized `tiny` | permanent | Service worker and Chrome proxy verified live |
| `waft` | waft.page | optimized `small` | 7 days | Service worker and Chrome proxy verified live |
| `shipstatic` | ShipStatic | optimized `web` | 3 days unclaimed | Service worker and Chrome proxy verified live |
| `shippage` | ship.page (`ship.place`) | standalone + proxy files | temporary | 25 MB ZIP / 100 files cap; 41 files, 13 MB ZIP |
| `drophtml` | drophtml.page (`drophtml.run`) | standalone + proxy files | temporary | 25 MB ZIP / 100 files cap; 41 files, 13 MB ZIP |

The 2026-12-20 manual Actions run (`3206c921`) finished 11/11 hosts, but the
Vercel temporary link returned HTTP 403 (`X-Vercel-Mitigated: deny`) for both
the page and `/sw.js` when opened from the user's network. Vercel was removed,
leaving the 10 hosts above. All 10 passed a live Playwright check: page loaded,
service worker active for the host, and the Chrome app loaded `google.com`
through the proxy.

## Why the old links were broken

| Removed provider | Reason |
| --- | --- |
| `beacon` | `beacon.host` is blocked by the local ISP (T-Mobile redirects HTTP and breaks HTTPS) |
| `blue83` | Serves the site under `/s/<slug>/`, returns `.mjs` as `application/octet-stream`, and `/sw.js` is 404; modules and service worker cannot work |
| `whdrop` | `*.xdr.no` wildcard certificate expired (Sep 18, 2026); service worker fetch fails with an SSL error |
| `harvis` | `*.harvis.page` does not resolve on the user's network (public DNS works; local DNS returns NXDOMAIN) |
| `zipsite` | Deploy was stopped by an automatic content check; site returns 403 |
| `dropcat` | Control API accepts deploys, but every site URL returns DropCat 404 "Site Not Found" |
| `vercel` | Temporary deploy succeeds, but the live link and `/sw.js` return HTTP 403 from the user's network |
| `dropto.run` | Tested only; `*.dropto.live` fails TLS on the user's network, so it was not added |

Cloudflare Pages, EdgeOne Pages and Netlify stay removed: they need an account
or token, and the user asked not to add them back. Render is not used for the
bot.

## Two build shapes

1. **Optimized builds** (`site-build.js`): used by 8 hosts.
   - `game-pictures/` is replaced by compressed WebP data URLs inlined into
     `games/game-art.js` and `shared/provider-catalog.json`.
   - `img/` images are recompressed; docs, source maps, shell scripts, `vm/`
     heavy files, `boxedwine/`, `apps/wispcraft/` and `standalone.html` are
     skipped.
   - Tiers: `web` (298 files, ~25 MB), `small` (298 files, ~25 MB), `tiny`
     (293 files, ~21 MB, skips the motion wallpaper MP4 and `.bin` files).
2. **Standalone + proxy files** (`getStandaloneSite`): used by
   `ship.page` and `drophtml.page`.
   - `index.html` is `dist/standalone.html` (app, styles, images and game
     covers already inlined).
   - The proxy runtime folders are copied next to it: `rt`, `rt2`, `rctl`,
     `uv`, `baremux`, `epoxy`, `sherpa`, `proxy-v2`, `proxy-sherpa`, `browser`
     and `sw.js` (41 files, 32 MB unpacked, 13 MB ZIP).
   - This fits the 100-file / 25 MB ZIP / 100 MB unpacked free limit and lets
     the service worker and proxy engine load from the site root.

## Not added / rejected

| Provider | Reason |
| --- | --- |
| Cloudflare Pages, Netlify, EdgeOne Pages | Removed earlier; need account + token |
| Spacefast | Anonymous preview URL carries the private Space key; types are restricted |
| is-on.site, upload.tf, app.nz | Need account, email, or API key |
| shipsite.co, stasho, temp.md, publish.my, sitebin, iko, freekit, htmlshare | Too small (20 files / 10 MB), time-limited (24h), or need login |
| brewpage.app | 20 MB total cap is below the 25 MB single-file app |
| DeployQC | API needs an account key |

## Notes

- Provider keys stay server-side; none of the active hosts need an API key.
- The GitHub Actions workflow builds `dist/` first, so `standalone.html` and
  the runtime folders exist before the bot runs.
- Short-lived links are replaced every hour. `anyshare` lasts 1 hour, so it can
  briefly expire if the hourly run is delayed.
- Request errors prefer the server's message, include the network cause, and
  retry dropped connections and temporary 502/503/504 responses twice.
