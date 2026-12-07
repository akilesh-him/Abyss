# Roblox webport (in-browser Roblox)

Two self-hosted clients can serve `/api/roblox/launch`:

- **webblox** (default): [x8rr/webblox-built](https://github.com/x8rr/webblox-built).
  Serves Roblox's `WebClientApp` engine and relays its HTTP traffic over Wisp.
  This site hosts the client itself: `static/roblox/webport/` holds webblox's
  shell, so launching opens `/roblox/webport/?placeId=<id>` **on this domain**
  instead of the upstream deployment. The client signs itself in from its own
  page (paste the `.ROBLOSECURITY` value, or sign in through the browser proxy),
  so the portal neither stores nor forwards the cookie in this mode.
- **classic**: [Rubiks-Head/RobloxWebport](https://github.com/Rubiks-Head/robloxWebport),
  which takes the visitor's cookie through the portal's sealed vault and a
  single-use launch ticket. Selected with `ROBLOX_WEBPORT_MODE=classic`.

Both serve Roblox's own web client and tunnel the game connection, so an
experience runs in a browser tab instead of the native Roblox app.

## The client served by this site

`static/roblox/webport/` is webblox's host page, unchanged apart from where it
imports Epoxy from, which files it loads, and the Abyss toolbar:

| File | Role |
| --- | --- |
| `index.html`, `host.css` | The page the engine boots into (canvas, IME inputs, loading screen). |
| `host.js` | Relays every cross-origin request over Wisp, keeps the cookie jar in `localStorage`, takes the sign-in, and boots `WasmPlayer.js`. |
| `sw.js` | Service worker in scope `/roblox/webport/`: hands cross-origin fetches to `host.js` and pins the engine's flags file. |
| `engine/WasmPlayer.js`, `engine/WebClient.js`, `engine/audio-processor-fast.js`, `engine/PinnedFlags.json` | Engine glue and the flag set that matches it. |
| `abyss.js`, `abyss.css` | The toolbar: **Lock mouse**, **Fullscreen**, **Sign out**, **Close**. `host.js` never reads it. |

The page is served `no-store` but the shell beside it is cached like any other
static file, so `index.html` loads `host.js` with a `?v=` cache-buster (bump it
when `host.js` changes) and `host.js` re-fetches the three engine glue files
with `cache: "reload"` before booting. Both exist because a cached copy from
before a server header change leaves Chrome refusing the worker script the
engine spawns from `WebClient.js`, and a reload alone does not replace it.

Two more pieces come from this server rather than from disk:

- **The engine package.** `WebClient.wasm` is ~104 MB, `WebClient.fsindex.txt`
  lists every file the engine reads from that build, and the content it names
  (fonts, textures, Lua packages) is another ~130 MB across ~2,900 files, so
  none of it is in the repository. Everything under
  `/roblox/webport/engine/` except the four pinned glue files
  (`WasmPlayer.js`, `WebClient.js`, `audio-processor-fast.js`,
  `PinnedFlags.json`) streams from `ROBLOX_WEBPORT_URL` with a one-day cache,
  passing `Range` requests through. The binary, index and assets have to come
  from the same build: an index from a newer engine names files the cached wasm
  does not contain.
- **The Wisp endpoint.** `host.js` defaults to `/wisp/` on whatever origin it is
  served from, which is this server's own Wisp. Set `ROBLOX_WISP_URL` to hand
  it a different Wisp server instead (the upstream webblox's, for example).

Every Roblox request the page makes, including the engine's own API calls, goes
out through that Wisp connection, so the game traffic is proxied by this site
rather than by the visitor's network.

**Lock mouse** puts the pointer into pointer lock on the engine's canvas
(`unadjustedMovement` first, plain pointer lock as the fallback), which is what
keeps a first-person camera turning when the cursor would otherwise leave the
window. `Esc` releases it; the toolbar fades while the pointer is locked and
comes back when it is released.

### Signing out and deleting data

Two controls exist because the session is not the only thing the client stores
on this origin:

| Control | Where | What it clears |
| --- | --- | --- |
| **Sign out** | game window toolbar, and the Roblox section's *Roblox data* row | The `.ROBLOSECURITY` entry in the client's cookie jar (`blox.cookies`), the `blox.manual` flag, the portal's sealed `rbx_vault` (`DELETE /api/roblox/session`) and any launch ticket still in memory. Other cookies in the jar stay, so signing back in is one paste. |
| **Delete all data** | Roblox section's *Roblox data* row (asks for confirmation) | Everything above plus every `blox.*` key, the engine's OPFS game files (`rbx-storage-*`), Roblox caches and the `/roblox/webport/` service worker registration. |

`DELETE /api/roblox/session` also clears `robloxTickets`, so a cookie that was
mid-handover cannot be redeemed after a sign-out. Nothing is sent anywhere: the
browser deletes its own copy, the server drops its sealed cookie.

### Why it is still its own window

The page is served by this site but cannot live inside a panel of it:

- `host.js` throws unless `window.crossOriginIsolated` is true, because the
  engine needs `SharedArrayBuffer`. `crossOriginIsolated` is inherited from the
  top-level document, so a frame is only isolated if the page around it ships
  `COOP: same-origin` + `COEP: require-corp` — which would break the
  third-party thumbnails, fonts and embedded games the rest of the site loads.
- Going through the app proxy or the Scramjet browser is worse: those frames
  are sandboxed without `allow-same-origin`, so `navigator.serviceWorker` is
  missing and `localStorage` throws, which is exactly what `host.js` needs for
  its service worker, cookie jar and Wisp socket.
- A service worker is also required, scoped to the page, and the engine's
  traffic is relayed through it.

So every file under `/roblox/webport/` sends the isolation headers — the document
plus the engine glue, because Chrome boots that glue as a worker script and
refuses a worker whose response does not carry the COEP header — and the Roblox
section opens it in a window of its own with the site behind it.

This page exists on the Node server only: `functions/` has no Roblox routes and
`static/_headers` deliberately leaves the path alone, so on a static-only host
the client reports that it is not cross-origin isolated and the engine stream
404s. Run `npm start` (or the Render service) for in-browser play.
Classic mode keeps its own separate server: it also needs WebTransport (QUIC on
UDP), which this portal's proxy does not carry.

### Cloudflare Pages parity

`dist/` publishes the same client shell, and three small pieces make the
Roblox section work on Pages instead of only on the Node host:

- `functions/api/roblox/[[path]].js` answers `games`, `search`, `session` and
  `launch` with the same JSON contract as the Node routes. Without it those
  paths fall through to `index.html` and the view reported
  `Unexpected token '<', "<!DOCTYPE" … is not valid JSON`. The cookie vault is
  deliberately Node-only: `POST /session` answers `501` and tells the visitor to
  sign in inside the client, which is how webblox mode works anyway.
- `functions/roblox/webport/engine/[[name]].js` streams the engine binary,
  its index and the assets the index names from `ROBLOX_WEBPORT_URL`, because
  none of them are in the repository. It calls `next()` for the four pinned
  glue files so those stay static assets.
- `static/_headers` gives `/roblox/webport/*` the same COOP/COEP/CORP block as
  `ide.html`. The client is its own top-level window, so isolating that path does
  not cut third-party embeds out of the rest of the site, and a clean document
  keeps `crossOriginIsolated` and `SharedArrayBuffer`.

`ROBLOX_WEBPORT_URL` is optional on Pages: unset, the functions fall back to
the deployed webblox (`https://khan-academy-v8py.onrender.com`), so the engine
stream and Play in browser work without any dashboard variable. The Wisp
endpoint must be a host that can hold a WebSocket — Pages cannot, so an unset
`ROBLOX_WISP_URL` passes the webport deployment's own `/wisp/` to the launch
page. Set `ROBLOX_USER_ID` and `ROBLOX_API_KEY` (or `ROBLOX_API_KEY_ACCOUNT`) to
list one account's experiences instead of only search results.

## Per-visitor cookie flow

Each visitor supplies **their own** `.ROBLOSECURITY` cookie instead of sharing a
single account baked into the webport's `server/cnfg.json`. The cookie is sealed
in an `HttpOnly` cookie on the portal, exchanged server-to-server for a
single-use ticket, and never appears in a URL, page source or log.

```
visitor browser             portal (this repo)                  webport
───────────────             ──────────────────                  ───────
POST /api/roblox/session ──▶ AES-256-GCM seal
   { cookie }                Set-Cookie: rbx_vault (7d,
                             HttpOnly, SameSite=Lax,
                             Secure on HTTPS/prod)
                             { connected: true }

GET /api/roblox/launch?id=123
   (new tab)              ──▶ decrypt rbx_vault
                             mint ticket (30s TTL, memory)
                            302 ─────────────────────────────▶ /play?id=123&ticket=…
                                                               GET /api/roblox/redeem-ticket?ticket=…
                                                          ◀──  { cookie }
                                                               mint per-sid session
                                                               (cookie kept in memory)
                                                          ◀──  302 /pg/<sid>/?gid=123
```

### Environment

| Variable | Purpose |
| --- | --- |
| `COOKIE_SECRET` | Base64 of exactly 32 random bytes, e.g. `openssl rand -base64 32`. Required for the cookie vault; anything else disables it (503) rather than falling back to a weak key. Keep it stable: changing it invalidates every stored session. |
| `ROBLOX_WEBPORT_URL` | Origin of the running webport. A bare host (`khan-academy-v8py.onrender.com`) is read as `https://`, and unset or unusable values fall back to the deployed webblox `https://khan-academy-v8py.onrender.com`, so Play in browser and the engine stream stay available; set it to `https://localhost:9989` for a local classic webport or `http://localhost:8080` for a local webblox to override that. In webblox mode it is only the upstream this server reads the engine binary from; the page itself is `/roblox/webport/` on this domain. It must be the webport server, never a static copy of this portal: `/api/roblox/launch` probes the origin and answers 502 with an explanation when it returns the portal's own `index.html` shell, instead of silently bouncing the visitor to the home screen. The probe is cached for five minutes and fails open, so a cold-starting webport still gets its redirect. |
| `ROBLOX_WEBPORT_MODE` | `webblox` (default) launches `/roblox/webport/?placeId=…` on this site, loaded from `ROBLOX_WEBPORT_URL` only for the engine binary, and leaves sign-in to that page; `classic` keeps the `<base>/play?id=…&ticket=…` handover described below. |
| `ROBLOX_WISP_URL` | Optional. The `wss://` Wisp endpoint the client should tunnel Roblox traffic through, passed to the page as `?wisp=`. Unset, the Node server uses `/wisp/` on its own origin; Cloudflare Pages relays through the webport deployment's `wss://…/wisp/` because Pages cannot hold a WebSocket. Set it to `wss://khan-academy-v8py.onrender.com/wisp/` to force the upstream webblox relay on either host. |
| `WEBPORT_INTERNAL_SECRET` | Optional shared secret. When set, `/api/roblox/redeem-ticket` accepts only callers that send it as `x-webport-secret` (or `?secret=`). Set the same value on the webport. Recommended on a public deployment. |

### Endpoints

| Endpoint | Behaviour |
| --- | --- |
| `POST /api/roblox/session` `{ cookie }` | Requires a non-empty string containing `WARNING:-DO-NOT-SHARE-THIS` and at most 2048 characters. Seals it with AES-256-GCM and sets `rbx_vault` (`HttpOnly`, `SameSite=Lax`, `Secure` over HTTPS/production, `Max-Age` 7 days). Responds `{ connected: true }`. |
| `DELETE /api/roblox/session` | Clears `rbx_vault` (`Max-Age=0`). |
| `GET /api/roblox/launch?id=<placeId>` | Validates a numeric place id. In webblox mode it `302`s to `/roblox/webport/?placeId=<placeId>` (plus `?wisp=` when `ROBLOX_WISP_URL` is set). In classic mode it decrypts `rbx_vault` (401 if absent or tampered), stores `{ cookie, expiresAt: now + 30s }` under a random ticket, and `302`s to `<webport>/play?id=<placeId>&ticket=<ticket>`; expired tickets are swept on each mint. |
| `GET /roblox/webport/` | The client page, sent with `COOP: same-origin` and `COEP: require-corp` so the engine gets `SharedArrayBuffer`. Its files under `/roblox/webport/` are static; `/roblox/webport/engine/WebClient.wasm` is streamed from the upstream webport with range support. |
| `GET /api/roblox/redeem-ticket?ticket=<ticket>` | Called by the **webport server**, not the browser. Retrieves and deletes the ticket in one step, so a replay returns 403. Returns `{ cookie }` for that single join. |
| `GET /api/roblox/games`, `GET /api/roblox/search` | Include `webport: { url, hasSession }`, where `hasSession` is true only when `rbx_vault` is present and decrypts, so the UI never claims a session it cannot use. `webport` is `null` when `ROBLOX_WEBPORT_URL` is unset. |

Tickets live in process memory. A restart invalidates outstanding tickets (the
visitor just presses Play again); the sealed cookie survives, so nothing is lost
beyond a 30-second window.

## Frontend behaviour

When `webport` is configured, the Roblox section shows a session bar under the
header:

- **Not connected:** "In-browser play needs a cookie" with a **Connect Alt
  Cookie** button. The dialog warns, in place, to use an alt account only.
- **Connected:** "Cookie connected" with a **Disconnect** button.

Saving posts the cookie and updates the bar without a reload. Experience cards
keep their existing behaviour (the card opens the official page through the
portal's browser proxy) and gain a sibling **Play in browser** button: with a
session it opens `/api/roblox/launch?id=<placeId>` in its own window, without one
it opens the cookie dialog first. Webblox mode skips the cookie dialog because
that client signs itself in. The button is never nested inside the card link.

The window is not a tab and not a frame on purpose; see
[The client served by this site](#the-client-served-by-this-site) for why an
isolated page cannot be framed by the rest of the site. Keep the separate window
and expect the desktop to stay behind it.

## Wiring it into the portal

```ini
ROBLOX_WEBPORT_URL=https://khan-academy-v8py.onrender.com
COOKIE_SECRET=<openssl rand -base64 32>
WEBPORT_INTERNAL_SECRET=<another random value>
# Optional: tunnel through the upstream webblox's Wisp instead of this site's /wisp/.
# ROBLOX_WISP_URL=wss://khan-academy-v8py.onrender.com/wisp/
```

Restart the portal after changing these. `ROBLOX_WEBPORT_URL` is normalised
(trailing slashes stripped) and must be an absolute `http(s)` origin.

## Running the webport

These steps mirror the repository's own README and `HowToGetUrAuth.md`; they
were not run end to end here, because a join needs a real Roblox account.

1. `git clone https://github.com/Rubiks-Head/robloxWebport` outside this
   project, then `npm install` and `npm run fetch-engine` (Node 18+, `openssl`,
   and Python 3 with `aioquic` for the WebTransport front).
2. `node index.mjs` (or `npm start`). Open `https://localhost:9989`, accept the
   self-signed certificate, and check the landing page still works.
3. Set `PORTAL_URL` and `WEBPORT_INTERNAL_SECRET` in the webport's environment
   (see the patch below) and restart it.

`server/cnfg.json` can stay as the fallback used by the webport's own landing
page. Portal launches never touch it: the token comes from the visitor's own
cookie via the ticket.

## Patch needed in the external webport repo

The webport has no ticket support today, and that code is **not in this
workspace**. Its `POST /pg` already mints a per-sid session from a body token
(`server/lib/sessions.js` → `mintSession({ token })`), so the whole handoff can
stay server-side: exchange the ticket in the `/play` route and redirect into a
minted session. The browser then never sees the ticket or the cookie.

In `server/routes/pages.js`, add this inside `initPages(r, ctx)`, after the
existing `r.get('/pg', …)` block (it must run before the static fallback in
`server/index.js`):

```js
// Portal launch handoff: /play?id=<placeId>&ticket=<ticket>. The ticket is
// redeemed here, server-side, for that visitor's .ROBLOSECURITY; the token is
// kept in the minted session's memory and never reaches the page.
const PORTAL_URL = (process.env.PORTAL_URL || '').replace(/\/+$/, '')
const PORTAL_SECRET = process.env.WEBPORT_INTERNAL_SECRET || ''
r.get('/play', async (req, res, u) => {
  const ticket = u.searchParams.get('ticket')
  if (!ticket) return ctx.serveStatic(u, res, req)   // normal /play, unchanged
  if (!PORTAL_URL) { res.statusCode = 503; return res.end('PORTAL_URL is not set') }
  const placeId = (u.searchParams.get('id') || '').replace(/[^0-9]/g, '')
  try {
    const rq = await fetch(`${PORTAL_URL}/api/roblox/redeem-ticket?ticket=${encodeURIComponent(ticket)}`,
      { headers: PORTAL_SECRET ? { 'x-webport-secret': PORTAL_SECRET } : {}, redirect: 'error' })
    if (!rq.ok) { res.statusCode = 403; return res.end('launch ticket rejected') }
    const { cookie } = await rq.json()
    if (!cookie) { res.statusCode = 403; return res.end('launch ticket rejected') }
    const sess = ctx.mintSession({ token: String(cookie), placeId: placeId || null })
    res.writeHead(302, {
      location: `/pg/${sess.sid}/${placeId ? `?gid=${placeId}` : ''}`,
      'cache-control': 'no-store',
    })
    res.end()
  } catch {
    res.statusCode = 502
    res.end('portal unreachable')
  }
})
```

And in the webport's environment:

```ini
PORTAL_URL=https://your-portal.example.com
WEBPORT_INTERNAL_SECRET=<same value as the portal>
```

Notes on the patch:

- `ctx.mintSession` and `ctx.serveStatic` are already on `ctx`; no new imports
  are needed and Node 18+ provides `fetch`.
- Serving `/play` without a ticket delegates to `ctx.serveStatic`, so the
  webport's own `.ROBLOSECURITY`/`server/cnfg.json` flow keeps working.
- If you would rather not expose `/play` at all, mount the ticket branch on a
  separate path and point `ROBLOX_WEBPORT_URL` launches there; the portal only
  depends on the `/play?id=…&ticket=…` shape.
- Do not persist the redeemed cookie. `mintSession` already keeps tokens in
  memory only and writes metadata (never tokens) to the database.

### If the engine will not boot

The checkout's bundled `core/js` glue can be older than the engine package the
CDN currently serves. Two symptoms and fixes, both verified on `0.748.0`:

1. `[wasm] instantiate failed LinkError: … "js_web_client_…" function import
   requires a callable` — the wasm is newer than the glue. Fetch the package's
   own `WebClient.js` from the same upload `core/sync-staging.mjs` used (via the
   local gateway: `/api/<setup-id>/?arg=<hex of /webclient/<upload>-RobloxWebClient/WebClient.js>`)
   and copy it over `out/webclient/WebClient.js`. Restart the webport; do not
   rerun `npm run build`, which would regenerate the old glue.
2. The engine requests `<service>.localhost:9989/<path>` with no `/api/` prefix
   (for example `apis.localhost/experience-signals-ingest`) and those 404. The
   server already dispatches subdomain Hosts, but only for `/api/*`. In
   `server/routes/api.js`, after the `/api/` mount, add:

   ```js
   r.add(null, /^/, (req, res, u) => handleApi(u, req, res))
   ```

   `handleApi` returns `false` for ordinary page requests, so static serving
   still works.

## Deployment notes (VPS)

- **Portal HTTPS:** the cookie carries full account access, so serve the portal
  over TLS. `Secure` is set automatically when `x-forwarded-proto: https` is
  present, the socket is TLS, or `NODE_ENV=production`.
- **Open both protocols on 9989:** TCP for the HTTPS page and **UDP** for
  WebTransport. In `ufw`/`nftables`/cloud security groups, allow
  `9989/tcp` and `9989/udp`; NAT must forward UDP too. A TCP-only setup loads
  the page and fails the join.
- **Do not put the webport behind an HTTP-only proxy.** Cloudflare's free plan
  and typical nginx HTTP/1.1–2 vhosts do not carry QUIC/WebTransport. Expose
  9989 directly, or terminate only the HTTPS page in the proxy and keep the UDP
  path direct.
- **TLS:** use a real certificate for the webport's page origin if browsers must
  trust it without a warning. Leave the generated `wt-cert.pem` (13-day
  self-signed ECDSA leaf) alone — the engine pins it via
  `serverCertificateHashes`, and a CA-issued leaf is rejected on that path.
- **Shared IP warning:** per-visitor cookies stop account sharing, but every
  visitor behind one VPS still egresses from the same public IP, and Roblox can
  correlate accounts on that basis. Treat this as a personal/alt-account tool,
  not a public multi-tenant service; the webport's WARP pool spreads sessions
  over egress IPs but does not change the account-linking risk.
- **Rotate on suspicion:** `DELETE /api/roblox/session` in the UI clears the
  vault. Changing `COOKIE_SECRET` invalidates every stored cookie at once, and
  rotating the alt account's password invalidates that Roblox cookie anyway.
- **Never log the vault:** the server never writes `rbx_vault`, the decrypted
  value, or the redeem response to logs. Keep it that way if you add logging.
