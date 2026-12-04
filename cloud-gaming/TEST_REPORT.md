# Cloud Gaming Shell — Headless Verification

**Result: PASS**

- Date: 2026-12-03T23:28:21.938Z
- Command: `npm test`
- Browser: headless Chromium (no GUI, no Firefox)
- Server: http://127.0.0.1:54488 (isolated port)
- Sample target: https://example.com/
- Checks: 59 passed, 0 failed

## Phase matrix

| Phase | Checks | Passed | Failed | Result |
| --- | --- | --- | --- | --- |
| Phase 1 | 19 | 19 | 0 | PASS |
| Phase 2 | 11 | 11 | 0 | PASS |
| Phase 3 | 8 | 8 | 0 | PASS |
| Phase 4 | 7 | 7 | 0 | PASS |
| Phase 5 | 5 | 5 | 0 | PASS |
| Phase 6 | 4 | 4 | 0 | PASS |
| Integration | 5 | 5 | 0 | PASS |

## Checks

### Phase 1

| Check | Result | Detail |
| --- | --- | --- |
| Server starts on an isolated port and answers /healthz | PASS | http://127.0.0.1:54488 |
| COOP/COEP credentialless headers are served | PASS | same-origin / credentialless |
| Service-Worker-Allowed is served for /sw.js | PASS | / |
| Shell document loads | PASS | HTTP 200 |
| Shell title is set | PASS | Cloud Gaming Browser |
| Service worker is registered at /sw.js and controls the page | PASS | {"controller":"http://127.0.0.1:54488/sw.js","active":"http://127.0.0.1:54488/sw.js","state":"activated"} |
| Connection pill reaches Ready | PASS | Ready |
| Scramjet v2 bundle and controller loaded with the Epoxy transport | PASS | {"scramjet":true,"controller":true,"transport":"epoxy","proxy":"ready"} |
| Live Wisp handshake latency is shown | PASS | Ping 15 ms |
| Gamepad indicator is present | PASS | No gamepad |
| Settings dialog opens and saves | PASS | Wisp + panic settings persisted |
| Shell storage keys are prefixed and the settings payload is written | PASS | {"keys":["cloud-gaming-shell:theme","cloud-gaming-shell:settings"]} |
| Back, forward, reload and Wisp switcher controls exist | PASS | {"back":true,"forward":true,"reload":true,"wisp":true} |
| Sample URL renders inside the proxied frame | PASS | http://127.0.0.1:54488/scramjet/f9jj0kyb/pxqo7dx2/https%3A%2F%2Fexample.com%2F |
| Recent session is stored under the shell prefix | PASS | ["https://example.com/"] |
| Panic hotkey works while the proxied frame has focus | PASS | New Tab |
| Escape restores the shell from panic mode | PASS | Cloud Gaming Browser |
| Double-tap Escape triggers panic mode | PASS | New Tab |
| Startup fails over from an unreachable primary to a fallback Wisp | PASS | ws://127.0.0.1:54488/wisp/ |

### Phase 2

| Check | Result | Detail |
| --- | --- | --- |
| Quick-launch presets render on the home screen | PASS | 2 cards |
| Editable preset persists with the shell storage prefix | PASS | cloud-gaming-shell:presets |
| about:blank launcher proxies the URL in the popup shell | PASS | http://127.0.0.1:54488/scramjet/27t1fn0w/ue1bcjpc/https%3A%2F%2Fexample.com%2F |
| Cloaked popup title follows the tab cloak | PASS | Cloud Gaming Browser |
| Preset launches through the Scramjet proxy | PASS | http://127.0.0.1:54488/scramjet/27t1fn0w/6h902o1b/https%3A%2F%2Fexample.com%2F |
| Browser reload shortcut is captured inside the proxied frame | PASS | Ctrl+R |
| Telemetry pill shows FPS, ping, jitter and buffer state | PASS | FPS 220·Ping 9 ms·Jitter 1 ms·Buf 0 B |
| Tab cloak preset changes the document title | PASS | New Tab |
| Config export downloads a JSON backup | PASS | cloud-gaming-config.json |
| Config import restores prefixed settings | PASS | reloaded after import |
| Wake Lock API is available for active sessions | PASS | navigator.wakeLock |

### Phase 3

| Check | Result | Detail |
| --- | --- | --- |
| First session gets a HUD tab and split stays disabled | PASS | 1 session |
| New Session opens the launcher over existing sessions | PASS | launcher visible |
| A second proxied session runs concurrently | PASS | 2 sessions |
| Split view lays two sessions out at 75/25 | PASS | [{"display":"block","left":"75%","width":"25%"},{"display":"block","left":"0px","width":"75%"}] |
| Tab switching swaps the active split pane | PASS | {"active":"example.com","frames":[{"left":"0px","width":"75%"},{"left":"75%","width":"25%"}]} |
| Theme engine persists a built-in theme under cloud-gaming-shell:theme | PASS | {"stored":"{\"name\":\"neon\",\"accent\":\"\",\"blur\":16}","bg":"#07040f","accent":"#ff5cf6"} |
| Gamepad B closes an open menu | PASS | B / Circle |
| Closing a session tears down its iframe and split mode | PASS | 1 session |

### Phase 4

| Check | Result | Detail |
| --- | --- | --- |
| Controller tester visualizes sticks and buttons | PASS | Fake Pad · 1 connected · deadzone 8% |
| Deadzone, Y inversion and button state apply live | PASS | {"left":"translate(12.6267px, -22.7281px)","readout":"Fake Pad · 1 connected · deadzone 30% · Y inverted","pressed":true} |
| Keyboard virtual gamepad is injected into the proxied frame | PASS | ["Cloud Gaming Virtual Gamepad (keyboard)"] |
| WASD and Space map to virtual stick and A button | PASS | axis -1, A true |
| Audio mute toggle reaches the proxied media element | PASS | {"muted":false,"volume":1} |
| Panic mode auto-mutes session audio | PASS | decoy active |
| Restoring from panic unmutes session audio | PASS | shell restored |

### Phase 5

| Check | Result | Detail |
| --- | --- | --- |
| Wisp benchmarker ranks relays with a selectable fastest node | PASS | Fastest: 127.0.0.1:54488/wisp/ at 26 ms. |
| HUD viewport scaler constrains the active iframe | PASS | {"width":"1280px","height":"720px"} |
| Per-preset user-agent and platform spoofing reaches the proxied iframe | PASS | {"userAgent":"Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1","platform":"iPhone","touch":5} |
| Stream watchdog banner is present and idle while frames update | PASS | hidden |
| Soft reconnect action clears the stall banner without reloading the HUD | PASS | soft reconnect |

### Phase 6

| Check | Result | Detail |
| --- | --- | --- |
| Playtime is tracked per preset under cloud-gaming-shell:stats | PASS | {"playedMs":2689,"lastPlayed":1796340500850,"launches":1} |
| Preset cards show playtime and Last Played badges | PASS | played 3slast just now |
| All shell storage keys use the cloud-gaming-shell: prefix | PASS | ["cloud-gaming-shell:recent","cloud-gaming-shell:presets","cloud-gaming-shell:stats"] |
| A preset card doubles as quick resume | PASS | http://127.0.0.1:54488/scramjet/oqoxguvw/1oqlqigi/https%3A%2F%2Fexample.com%2F |

### Integration

| Check | Result | Detail |
| --- | --- | --- |
| No uncaught page errors | PASS | none |
| No console errors | PASS | none |
| No missing shell assets | PASS | none |
| Wisp v2 handshake observed by the relay | PASS | server log |
| Server shuts down cleanly | PASS | exit ok |

## Failure

None.

## Notes

- The suite is split into `tests/phases/phase2.mjs` … `phase6.mjs`; each gets a
  fresh browser context so storage and gamepad fakes cannot leak between
  phases. All phases share one isolated server.
- Gamepad UI and the controller tester are exercised by overriding
  `navigator.getGamepads()` with a fake standard pad in headless Chromium.
- **BareMux is not in this path.** Scramjet v2's `Controller` accepts an
  `EpoxyTransport` (a `ProxyTransport`) directly. `bare-mux` is the v1
  transport API; installing it here would be dead code. The test verifies the
  actual transport (Epoxy) and the Wisp v2 handshake instead.
- Wisp v2 is negotiated (`wisp_v2: true`). Wisp's UDP extension is advertised by
  the server, but browser WebRTC media never travels over Wisp.
- Cross-origin isolation is active on the shell; proxied documents do not
  inherit a COEP policy, so third-party embeds keep working.
- The sample page verifies the proxy pipeline only. It does not verify GeForce
  NOW playback, DRM, or Widevine.

## Start the shell

```sh
cd cloud-gaming
npm install
npm start
# open http://localhost:3000
```

For the headless suite (first run only, to install the browser):

```sh
cd cloud-gaming
npm install
npx playwright install chromium
npm run test:smoke
```

## Server log (tail)

```
p connection closed
[2026/12/03 - 23:27:54] info: new connection on /wisp/ from 127.0.0.1 (origin: http://127.0.0.1:54488)
[2026/12/03 - 23:27:54] info: setting up new wisp v2 connection with id 41492250
[2026/12/03 - 23:27:54] info: (41492250) wisp connection closed
[2026/12/03 - 23:27:56] info: (49495f57) wisp connection closed
[2026/12/03 - 23:27:56] info: (0e20176f) wisp connection closed
[2026/12/03 - 23:27:56] info: new connection on /wisp/ from 127.0.0.1 (origin: http://127.0.0.1:54488)
[2026/12/03 - 23:27:56] info: setting up new wisp v2 connection with id a5383c67
[2026/12/03 - 23:27:56] info: (a5383c67) wisp connection closed
[2026/12/03 - 23:27:56] info: new connection on /wisp/ from 127.0.0.1 (origin: http://127.0.0.1:54488)
[2026/12/03 - 23:27:56] info: setting up new wisp v2 connection with id f6e90f3e
[2026/12/03 - 23:27:56] info: (f6e90f3e) wisp connection closed
[2026/12/03 - 23:27:57] info: new connection on /wisp/ from 127.0.0.1 (origin: http://127.0.0.1:54488)
[2026/12/03 - 23:27:57] info: setting up new wisp v2 connection with id 9f39d705
[2026/12/03 - 23:27:57] info: (9f39d705) wisp connection closed
[2026/12/03 - 23:27:57] info: new connection on /wisp/ from 127.0.0.1 (origin: http://127.0.0.1:54488)
[2026/12/03 - 23:27:57] info: setting up new wisp v2 connection with id 3c4fd07c
[2026/12/03 - 23:27:57] info: (3c4fd07c) opening new TCP stream to example.com:443
[2026/12/03 - 23:27:59] info: new connection on /wisp/ from 127.0.0.1 (origin: http://127.0.0.1:54488)
[2026/12/03 - 23:27:59] info: setting up new wisp v2 connection with id 89263fd5
[2026/12/03 - 23:27:59] info: (89263fd5) wisp connection closed
[2026/12/03 - 23:28:01] info: new connection on /wisp/ from 127.0.0.1 (origin: http://127.0.0.1:54488)
[2026/12/03 - 23:28:01] info: setting up new wisp v2 connection with id c79ab3cf
[2026/12/03 - 23:28:01] info: (c79ab3cf) wisp connection closed
[2026/12/03 - 23:28:02] info: (3c4fd07c) wisp connection closed
[2026/12/03 - 23:28:03] info: new connection on /wisp/ from 127.0.0.1 (origin: http://127.0.0.1:54488)
[2026/12/03 - 23:28:03] info: setting up new wisp v2 connection with id 8bc84887
[2026/12/03 - 23:28:03] info: (8bc84887) wisp connection closed
[2026/12/03 - 23:28:04] info: new connection on /wisp/ from 127.0.0.1 (origin: http://127.0.0.1:54488)
[2026/12/03 - 23:28:04] info: setting up new wisp v2 connection with id 1dadde76
[2026/12/03 - 23:28:04] info: (1dadde76) wisp connection closed
[2026/12/03 - 23:28:04] info: new connection on /wisp/ from 127.0.0.1 (origin: http://127.0.0.1:54488)
[2026/12/03 - 23:28:04] info: setting up new wisp v2 connection with id b3dee0c8
[2026/12/03 - 23:28:04] info: (b3dee0c8) opening new TCP stream to example.com:443
[2026/12/03 - 23:28:07] info: new connection on /wisp/ from 127.0.0.1 (origin: http://127.0.0.1:54488)
[2026/12/03 - 23:28:07] info: setting up new wisp v2 connection with id bc712a39
[2026/12/03 - 23:28:07] info: (bc712a39) wisp connection closed
[2026/12/03 - 23:28:09] info: new connection on /wisp/ from 127.0.0.1 (origin: http://127.0.0.1:54488)
[2026/12/03 - 23:28:09] info: setting up new wisp v2 connection with id ee9b296f
[2026/12/03 - 23:28:09] info: (ee9b296f) wisp connection closed
[2026/12/03 - 23:28:12] info: new connection on /wisp/ from 127.0.0.1 (origin: http://127.0.0.1:54488)
[2026/12/03 - 23:28:12] info: setting up new wisp v2 connection with id 105f5081
[2026/12/03 - 23:28:12] info: (105f5081) wisp connection closed
[2026/12/03 - 23:28:12] info: (b3dee0c8) wisp connection closed
[2026/12/03 - 23:28:13] info: new connection on /wisp/ from 127.0.0.1 (origin: http://127.0.0.1:54488)
[2026/12/03 - 23:28:13] info: setting up new wisp v2 connection with id f1df759c
[2026/12/03 - 23:28:13] info: (f1df759c) wisp connection closed
[2026/12/03 - 23:28:13] info: new connection on /wisp/ from 127.0.0.1 (origin: http://127.0.0.1:54488)
[2026/12/03 - 23:28:13] info: setting up new wisp v2 connection with id 37cd1fda
[2026/12/03 - 23:28:13] info: (37cd1fda) wisp connection closed
[2026/12/03 - 23:28:13] info: new connection on /wisp/ from 127.0.0.1 (origin: http://127.0.0.1:54488)
[2026/12/03 - 23:28:13] info: setting up new wisp v2 connection with id e8b69c69
[2026/12/03 - 23:28:13] info: (e8b69c69) wisp connection closed
[2026/12/03 - 23:28:13] info: new connection on /wisp/ from 127.0.0.1 (origin: http://127.0.0.1:54488)
[2026/12/03 - 23:28:13] info: setting up new wisp v2 connection with id 0b831ce6
[2026/12/03 - 23:28:13] info: (0b831ce6) wisp connection closed
[2026/12/03 - 23:28:14] info: new connection on /wisp/ from 127.0.0.1 (origin: http://127.0.0.1:54488)
[2026/12/03 - 23:28:14] info: setting up new wisp v2 connection with id b3dfad39
[2026/12/03 - 23:28:14] info: (b3dfad39) wisp connection closed
[2026/12/03 - 23:28:14] info: new connection on /wisp/ from 127.0.0.1 (origin: http://127.0.0.1:54488)
[2026/12/03 - 23:28:14] info: setting up new wisp v2 connection with id ff660c8e
[2026/12/03 - 23:28:14] info: (ff660c8e) opening new TCP stream to example.com:443
[2026/12/03 - 23:28:17] info: (ff660c8e) wisp connection closed
[2026/12/03 - 23:28:17] info: new connection on /wisp/ from 127.0.0.1 (origin: http://127.0.0.1:54488)
[2026/12/03 - 23:28:17] info: setting up new wisp v2 connection with id 58243e04
[2026/12/03 - 23:28:17] info: (58243e04) wisp connection closed
[2026/12/03 - 23:28:18] info: new connection on /wisp/ from 127.0.0.1 (origin: http://127.0.0.1:54488)
[2026/12/03 - 23:28:18] info: setting up new wisp v2 connection with id fa24b9ee
[2026/12/03 - 23:28:18] info: (fa24b9ee) opening new TCP stream to example.com:443
[2026/12/03 - 23:28:19] info: new connection on /wisp/ from 127.0.0.1 (origin: http://127.0.0.1:54488)
[2026/12/03 - 23:28:19] info: setting up new wisp v2 connection with id 628c98b4
[2026/12/03 - 23:28:19] info: (628c98b4) wisp connection closed
[2026/12/03 - 23:28:21] info: (fa24b9ee) wisp connection closed
[2026/12/03 - 23:28:21] info: (cc9e2abe) wisp connection closed

```
