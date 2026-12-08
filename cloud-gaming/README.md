# Cloud Gaming Browser

A standalone Scramjet v2 + Wisp browser shell for cloud gaming, with quick
launch for GeForce NOW and now.gg. Everything lives in `cloud-gaming/`; it does
not import from, modify, or share a process with the main Abyss server.

## Run

```sh
cd cloud-gaming
npm install
npm start
# open http://localhost:3000
```

Node 22.9+ is required (`import.meta.resolve`, `--env-file-if-exists`). `npm start`
loads `../.env` and then `.env` from this folder, so the repository's
`WISP_URL` / `WISP_URLS` apply without repeating them. The listener reads `PORT`
(default `3000`) and binds `0.0.0.0`; set `BIND_HOST` (or `HOST`) to pin it to an
interface. Deployment must be HTTPS (or localhost) because service workers only
run in a secure context.

### Wisp defaults

`GET /api/wisp` publishes the relay list from `WISP_URL` plus the comma-separated
`WISP_URLS`. The shell treats the first entry as its **Default** relay: the
settings field can be left blank, in which case the HUD shows `Default` and the
proxy connects there. A URL typed into Settings still wins over the default, and
its fallback lines are tried before the server list. The relay URLs themselves
are never printed in the UI — they stay private to the deployment — so the
benchmark and relay picker label them `Default`, `Default 2`, … instead.
With neither variable set, the default is this server's own `/wisp/` endpoint.

```sh
WISP_URL=wss://relay.example.com/wisp/
WISP_URLS=wss://relay2.example.com/wisp/,wss://relay3.example.com/wisp/
```

The shell uses its own process and its own `/wisp/` relay. Do not expose the
relay publicly without an allowlist or network restrictions; `WISP_DISABLED=1`
turns it off when a deployment only needs `/direct.html`.

`public/manifest.webmanifest` plus `public/icons/` make the shell installable:
Chrome and Edge show an install button in the address bar and open it in a
standalone window, and mobile browsers offer "Add to Home Screen". The manifest
is same-origin (`start_url: "./"`), so an installed copy keeps the read-only
stream setting from its own host.

To put the viewer on Render while a home PC stays the capture host, see
[`docs/DEPLOY_RENDER.md`](docs/DEPLOY_RENDER.md).

## Layout

| File | Purpose |
| --- | --- |
| `server.js` | Express shell, vendored Scramjet/controller/Epoxy assets, `/healthz`, Wisp at `/wisp/`, direct-stream routes, graceful shutdown. |
| `src/stream-broker.js` | `/api/stream/providers` and `/api/stream/session`: SDP offer in, SDP answer out, provider credentials server-side. Also the host-authenticated relay routes. |
| `src/stream-relay.js` | In-memory relay for a media host behind NAT: parks a viewer's offer until the host polls for it, then hands back the answer. |
| `src/sigv4.js` | AWS Signature Version 4 signer used for GameLift Streams `StartStreamSession`. |
| `public/sw.js` | Root-scope worker; forwards the `/scramjet/` prefix to the v2 controller. |
| `public/index.html` | HUD, home/preset screen, settings, controller tester, benchmark table, decoy, stall banner. |
| `public/app.js` | Transport/controller setup, failover, sessions, HUD, presets, themes, telemetry, input, audio, watchdog and stats. |
| `public/stream.html` | Same-origin shell used by the cloaked popup; hosts one proxied frame. |
| `public/direct.html` | Standalone direct-stream viewer: negotiates WebRTC outside the proxy, with a stats panel. |
| `public/direct.js` | Offer/answer negotiation, media attach, `getStats` polling, readable failures. |
| `docs/STREAMING.md` | Provider contracts and verified specs (GameLift Streams, generic endpoint, PureWeb, GFN). |
| `tests/direct-e2e.mjs` | Two-page WebRTC end-to-end: offer, broker, answer, decoded frames. |
| `STREAM_AUDIT.md` | Recorded verification runs and the audit of this surface. |
| `tests/smoke.mjs` | Isolated-server headless runner; writes `TEST_REPORT.md`. |
| `tests/phases/*.mjs` | Per-phase Playwright checks imported by the runner. |
| `tests/stream-broker.test.mjs` | `node --test` suite for the signer and the direct-stream routes. |
| `TEST_REPORT.md` | Latest generated phase matrix and check details. |

## Architecture

### Isolation

- Browser assets are referenced relatively (`./app.js`, `./vendor/...`,
  `import("./vendor/epoxy/index.mjs")`, `importScripts("./vendor/...")`). The
  Scramjet prefix and injected engine paths are derived from the page's own
  directory (`new URL("./", location.href)`), not from a hardcoded root, so the
  shell stays inside its deployment path.
- `/sw.js` is served with `Service-Worker-Allowed: /`.
- COOP `same-origin` and COEP `credentialless` are set only on the shell's own
  responses. Proxied service-worker responses intentionally do not inherit a
  COEP policy, so third-party embeds keep working.
- All shell-owned storage is prefixed:

  | Key | Storage | Purpose |
  | --- | --- | --- |
  | `cloud-gaming-shell:settings` | localStorage | Wisps, panic hotkey, cloak, telemetry, wake lock, background media, controller, audio and virtual-pad bindings. |
  | `cloud-gaming-shell:presets` | localStorage | Editable quick-launch presets. |
  | `cloud-gaming-shell:theme` | localStorage | Theme name, optional custom accent, glass blur. |
  | `cloud-gaming-shell:stats` | localStorage | Per-preset playtime and last-played timestamps. |
  | `cloud-gaming-shell:recent` | localStorage | Recent launched URLs (max 8). |
  | `cloud-gaming-shell:reload-once` | sessionStorage | One-shot worker recovery reload guard. |

  Library-owned storage (Scramjet's IndexedDB cookie/controller databases) is
  left untouched.
- Startup worker recovery only removes a registration it owns. If a foreign
  worker controls the same scope, the shell refuses to unregister it and shows
  an error instead.

### Transport

Scramjet v2's `Controller` takes a `ProxyTransport` instance directly. **BareMux
is not in this path**: it is the v1 transport API. Installing it here would be
dead code. The shell eagerly initializes `EpoxyTransport` with `wisp_v2: true`
and calls `init()` before creating the controller, then hands it over.

On load the shell:

1. Checks or registers `/sw.js`, updates an existing registration, waits for
   activation, and reloads once if the worker did not claim the page.
2. Probes the configured Wisp URLs and creates the Epoxy transport with the
   first reachable one.
3. Sets the status pill to `Ready`, or `Error` with a readable reason.

The Wisp URL default uses `wss:` on HTTPS and `ws:` on HTTP so local development
works. Remote Wisp URLs must be `wss://`; `ws://` is accepted only for
`localhost`, `127.0.0.1`, and `[::1]`.

### Failover, telemetry and watchdog

- A health probe runs every 5 seconds. After two consecutive failures the shell
  probes each fallback, calls `controller.setTransport()`, and reloads every
  session target.
- When no relay answers, retries use exponential backoff from 1s to 30s.
- The telemetry pill shows client FPS (a `requestAnimationFrame` counter in the
  active proxied frame), Wisp handshake latency and jitter, and the persistent
  monitor socket's `bufferedAmount`. Epoxy does not expose its internal socket,
  so `bufferedAmount` is measured on the shell's separate monitor Wisp socket,
  not on the transport socket.
- The watchdog shows a dismissible "Soft reconnect" banner when the active frame
  has produced no animation frames for 8 seconds or the Wisp monitor has not
  answered for 8 seconds. Soft reconnect re-navigates the active frame and keeps
  the HUD, sessions and settings intact. It is a heuristic: a game that pauses
  its own animation loop can trigger it.

## Features

### HUD and sessions

- URL/launch field with recent URLs, back/forward/reload, Wisp switcher and live
  ping.
- Up to three concurrent proxied sessions, each with a HUD tab. `+ Session`
  opens the launcher; the next preset or URL starts another session. Active
  session is limited to three; close a tab to free a slot.
- Background sessions are muted and throttled (display:none) by default. Both
  behaviors can be disabled in Settings.
- Split view lays the active session and one other at 75/25. Click a tab to swap
  which pane is active.
- Viewport presets: `Native`, `1080p`, `720p`, `16:9`, `21:9`. Non-native modes
  constrain the iframe and scale it to fit with CSS transforms. Scaling is
  disabled while split view is on.
- Fullscreen targets the document so the HUD stays available. Pointer lock is
  requested on the active proxied iframe after focusing it.
- In fullscreen, the HUD hides after 3 seconds without pointer movement and
  reappears when the pointer reaches the top 8px. Pointer movement inside the
  proxied iframe is bridged to the host.

### Panic and tab cloak

Default panic/quick-hide is double-tap Escape or `~`. Settings can switch to
Escape-only, `~`-only, or Ctrl+Shift+H. Panic replaces the title with "New Tab",
swaps in a neutral favicon, hides the HUD and stage, shows a static new-tab
decoy, and auto-mutes session audio. Escape restores it.

The key bridge runs inside the proxied frame, so panic works while the game has
focus. Tab cloak presets change the restored title and favicon. The "cloaked
window" button opens a real popup on `about:blank`, then navigates that popup to
`stream.html` and gives it its own proxied frame. The initial document is
`about:blank`; the shell itself is same-origin so the popup can be driven. A
literal `about:blank` document cannot be proxied because it is outside the
service-worker scope.

### Presets and portable config

The home screen shows editable preset cards (name, URL, preferred Wisp,
viewport, user agent, controller deadzone, Y inversion) plus playtime and
last-played badges. Presets are stored under
`cloud-gaming-shell:presets`. A card click doubles as quick resume. JSON
**Export config** downloads every `cloud-gaming-shell:` key; **Import config**
restores them and reloads the page.

### Themes

Four built-in themes — Abyssal Dark, Cyber Neon, OLED Black, Retro Handheld —
plus a custom accent color and a 0–30px glass blur slider. Theme state lives
under `cloud-gaming-shell:theme`. The Theme HUD button opens Settings at the
appearance controls.

### Input

- **Big Picture navigation:** while the launcher or a dialog is open, D-pad or
  left stick moves focus spatially; A/Cross activates; B/Circle closes the
  dialog (or cancels a pending new session). The launcher's first control is
  focused automatically.
- **Controller tester:** live dual-stick visualizers and a 16-button grid,
  0–30% radial deadzone, and Y inversion. The same values are saved globally and
  per preset, and are applied to the virtual gamepad.
- **Keyboard virtual gamepad:** when enabled, the shell injects a synthetic
  standard Gamepad into each proxied frame. Defaults are `W/A/S/D` for the left
  stick, `Space` for A, and `Shift` for B; every binding is editable in Settings.
  The mapping is live, ignores modifier combinations and typing fields, and is
  visible to the game through `navigator.getGamepads()`.
- **Audio mixer:** HUD volume 0–200%, quick mute, and panic auto-mute. Up to
  100% uses `HTMLMediaElement.volume`; above 100% is built lazily with a Web
  Audio `GainNode`. Some protected media or already-routed media cannot be
  boosted and fall back to native volume.

### Spoofing

Presets can spoof the in-frame `navigator.userAgent`, `navigator.appVersion`,
`navigator.platform`, `navigator.vendor`, and `navigator.maxTouchPoints` with
Desktop Chrome, Steam Deck, or Mobile Touch profiles. The override happens in
the Scramjet iframe injection, so proxied scripts see it. It does **not** change
HTTP request headers or the browser's real TLS/Client Hints fingerprint.

### Direct stream (unproxied)

`/direct.html` is linked from the home screen. It builds a WebRTC offer in the
page, posts it to `/api/stream/session`, and applies the SDP answer the broker
returns. Media then flows directly to the stream host — no service worker, no
Wisp, no proxy origin. Provider credentials stay on the server; the page only
learns which providers exist and which env vars are missing.

Three providers are implemented: **Amazon GameLift Streams** (signed
`StartStreamSession`, no AWS SDK installed), a **generic** endpoint you point at
any WebRTC host you run, and a **relay host** for a machine behind NAT that polls
the broker for offers. The page is a viewer: forwarding input needs the media
host's own protocol, which this shell does not guess, so input is attached only
when the provider advertises a `generic` channel. Contracts, limits and citations
live in `docs/STREAMING.md`; the phone-plus-home-PC deployment is described in
`docs/DEPLOY_RENDER.md`.

### Benchmarker

Settings → **Benchmark all Wisp servers** probes every configured relay in
parallel, with three samples per relay, and ranks latency with jitter
(max−min). The fastest reachable relay is selected and persisted automatically;
each row also has a **Use** button for a manual choice.

### Playtime

Open sessions account wall-clock time every 15 seconds and on close/page hide.
Totals and last-played timestamps are stored per preset (or per host for ad-hoc
URLs) under `cloud-gaming-shell:stats`; preset cards show `played …` and
`last …` badges.

## Keyboard and gamepad shortcuts

| Input | Action |
| --- | --- |
| Double-tap Escape or `~` | Panic / quick hide (default) |
| Escape | Restore from panic, release pointer lock, close an open menu |
| D-pad / left stick | Move focus in the launcher or a dialog |
| A / Cross (button 0) | Activate focused control |
| B / Circle (button 1) | Close the open dialog / cancel a pending session |
| `W/A/S/D` (virtual pad) | Left stick |
| `Space` / `Shift` (virtual pad) | A / B buttons |
| Ctrl/Cmd+R, Alt+Left/Right | Best-effort captured while a game frame has focus |

`Ctrl/Cmd+W` is requested by the guard, but browsers reserve it and web content
cannot reliably prevent a tab from closing.

## Configuration guide

Settings are saved in one JSON object under `cloud-gaming-shell:settings`:

```json
{
  "primaryWisp": "wss://relay.example/wisp/",
  "fallbackWisps": ["wss://backup.example/wisp/"],
  "panicHotkey": "escape-tilde",
  "cloak": "new-tab",
  "cloakTitle": "",
  "telemetry": true,
  "wakeLock": true,
  "muteBackground": true,
  "throttleBackground": true,
  "deadzone": 8,
  "invertY": false,
  "audioGain": 100,
  "audioMuted": false,
  "vpad": {
    "enabled": false,
    "up": "w", "down": "s", "left": "a", "right": "d",
    "a": " ", "b": "Shift"
  }
}
```

A preset looks like:

```json
{
  "id": "preset-...",
  "name": "GeForce NOW",
  "url": "https://geforcenow.com/",
  "wisp": "",
  "viewport": "native",
  "ua": "default",
  "deadzone": 8,
  "invertY": false
}
```

`viewport` is one of `native`, `1080p`, `720p`, `16-9`, `21-9`; `ua` is one of
`default`, `desktop-chrome`, `steam-deck`, `mobile-touch`. Theme state is
`{ "name": "abyssal|neon|oled|retro", "accent": "#rrggbb or empty", "blur": 0..30 }`.

**Export config** captures all shell keys; **Import config** accepts that file or
a bare map of `cloud-gaming-shell:` keys. Import overwrites matching keys and
reloads.

## Headless verification

```sh
cd cloud-gaming
npm install
npx playwright install chromium   # first run only
npm test              # headless phase suite (needs outbound network)
npm run test:stream   # signer vectors + direct-stream routes, no browser
npm run test:direct   # two-page WebRTC end-to-end (needs Chromium)
```

Results of the direct-stream runs are recorded in `STREAM_AUDIT.md`.

`npm test` starts `server.js` on an isolated free port, uses headless Chromium
only (never Firefox or a GUI browser), and runs the per-phase modules against
that server. It always writes `cloud-gaming/TEST_REPORT.md` with:

- a phase matrix (`Phase 1` through `Phase 6`, plus integration checks);
- every check with PASS/FAIL and detail;
- failure details, the server log tail, and start instructions.

The suite verifies relative-path/worker setup, prefixed storage, Epoxy/Scramjet
initialization, Wisp failover, presets and config round-trip, cloaked popup,
panic from inside the frame, multi-session switching, split view, themes,
gamepad UI navigation, controller tuning/virtual gamepad, audio mute/panic,
benchmarking, viewport scaling, UA spoofing, the stall banner, and playtime
stats. The sample request needs outbound network access.

## What works, and what does not

- Proxied pages, sign-in forms, WebSockets, cookies, gamepads, fullscreen,
  pointer lock, clipboard, autoplay, and WebGL run normally.
- **WebRTC is not proxied.** `RTCPeerConnection` is a browser API; its media and
  data channels do not pass through the service worker or Wisp. Scramjet 2.1 has
  no WebRTC rewrite/proxy flag. GeForce NOW and now.gg use WebRTC for the stream,
  so the page can load and sign in while the game feed fails on networks that
  block direct UDP/STUN/TURN. That is what `/direct.html` is for: it negotiates
  WebRTC outside the proxy against a provider you configure, so the media never
  has to cross the relay. See `docs/STREAMING.md`.
- Wisp's UDP extension carries UDP for proxied application traffic. It cannot
  carry the browser's own WebRTC peer connections.
- Widevine/EME playback goes through the proxy origin and commonly fails for
  DRM-protected titles. The `encrypted-media` permission is granted, but that
  does not make license origin checks pass.
- Sign-in may be rejected when the relay's egress IP is a datacenter address,
  and bot checks may not be satisfiable through a proxy.
- Audio gain above 100% depends on Web Audio and a resumable `AudioContext`. A
  media element already routed by the page cannot be connected a second time;
  it falls back to native volume.
- UA/platform spoofing is JavaScript-visible state only. HTTP headers, Client
  Hints, TLS fingerprints, and browser engine behavior are unchanged.
- `Ctrl/Cmd+W` cannot be reliably blocked by page code.
- The watchdog is heuristic, and playtime counts wall-clock time for open
  sessions, including time spent in a background tab.
- `/wisp/` is an open relay. Do not expose it publicly without an allowlist or
  network restrictions.
