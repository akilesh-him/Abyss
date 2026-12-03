# Cloud Gaming Shell — Headless Verification

**Result: PASS**

- Date: 2026-12-03T05:00:00.393Z
- Command: `npm test`
- Browser: headless Chromium (no GUI, no Firefox)
- Server: http://127.0.0.1:62901 (isolated port)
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
| Server starts on an isolated port and answers /healthz | PASS | http://127.0.0.1:62901 |
| COOP/COEP credentialless headers are served | PASS | same-origin / credentialless |
| Service-Worker-Allowed is served for /sw.js | PASS | / |
| Shell document loads | PASS | HTTP 200 |
| Shell title is set | PASS | Cloud Gaming Browser |
| Service worker is registered at /sw.js and controls the page | PASS | {"controller":"http://127.0.0.1:62901/sw.js","active":"http://127.0.0.1:62901/sw.js","state":"activated"} |
| Connection pill reaches Ready | PASS | Ready |
| Scramjet v2 bundle and controller loaded with the Epoxy transport | PASS | {"scramjet":true,"controller":true,"transport":"epoxy","proxy":"ready"} |
| Live Wisp handshake latency is shown | PASS | Ping 4 ms |
| Gamepad indicator is present | PASS | No gamepad |
| Settings dialog opens and saves | PASS | Wisp + panic settings persisted |
| Shell storage keys are prefixed and the settings payload is written | PASS | {"keys":["cloud-gaming-shell:theme","cloud-gaming-shell:settings"]} |
| Back, forward, reload and Wisp switcher controls exist | PASS | {"back":true,"forward":true,"reload":true,"wisp":true} |
| Sample URL renders inside the proxied frame | PASS | http://127.0.0.1:62901/scramjet/j7vvtsfk/wgnb0qd9/https%3A%2F%2Fexample.com%2F |
| Recent session is stored under the shell prefix | PASS | ["https://example.com/"] |
| Panic hotkey works while the proxied frame has focus | PASS | New Tab |
| Escape restores the shell from panic mode | PASS | Cloud Gaming Browser |
| Double-tap Escape triggers panic mode | PASS | New Tab |
| Startup fails over from an unreachable primary to a fallback Wisp | PASS | ws://127.0.0.1:62901/wisp/ |

### Phase 2

| Check | Result | Detail |
| --- | --- | --- |
| Quick-launch presets render on the home screen | PASS | 2 cards |
| Editable preset persists with the shell storage prefix | PASS | cloud-gaming-shell:presets |
| about:blank launcher proxies the URL in the popup shell | PASS | http://127.0.0.1:62901/scramjet/s6igzsxz/2zwcwrov/https%3A%2F%2Fexample.com%2F |
| Cloaked popup title follows the tab cloak | PASS | Cloud Gaming Browser |
| Preset launches through the Scramjet proxy | PASS | http://127.0.0.1:62901/scramjet/s6igzsxz/vs2134h4/https%3A%2F%2Fexample.com%2F |
| Browser reload shortcut is captured inside the proxied frame | PASS | Ctrl+R |
| Telemetry pill shows FPS, ping, jitter and buffer state | PASS | FPS 1·Ping 3935 ms·Jitter 1966 ms·Buf 0 B |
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
| Wisp benchmarker ranks relays with a selectable fastest node | PASS | Fastest: 127.0.0.1:62901/wisp/ at 12 ms. |
| HUD viewport scaler constrains the active iframe | PASS | {"width":"1280px","height":"720px"} |
| Per-preset user-agent and platform spoofing reaches the proxied iframe | PASS | {"userAgent":"Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1","platform":"iPhone","touch":5} |
| Stream watchdog banner is present and idle while frames update | PASS | hidden |
| Soft reconnect action clears the stall banner without reloading the HUD | PASS | soft reconnect |

### Phase 6

| Check | Result | Detail |
| --- | --- | --- |
| Playtime is tracked per preset under cloud-gaming-shell:stats | PASS | {"playedMs":4552,"lastPlayed":1796273999312,"launches":1} |
| Preset cards show playtime and Last Played badges | PASS | played 5slast just now |
| All shell storage keys use the cloud-gaming-shell: prefix | PASS | ["cloud-gaming-shell:recent","cloud-gaming-shell:presets","cloud-gaming-shell:stats"] |
| A preset card doubles as quick resume | PASS | http://127.0.0.1:62901/scramjet/4wkfxzp9/0qewp89t/https%3A%2F%2Fexample.com%2F |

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
[2026/12/03 - 04:59:33] info: (51d22130) wisp connection closed
[2026/12/03 - 04:59:33] info: (e0ad9b11) wisp connection closed
[2026/12/03 - 04:59:33] info: new connection on /wisp/ from 127.0.0.1 (origin: http://127.0.0.1:62901)
[2026/12/03 - 04:59:33] info: setting up new wisp v2 connection with id 3b9c4f6d
[2026/12/03 - 04:59:33] info: (3b9c4f6d) wisp connection closed
[2026/12/03 - 04:59:33] info: new connection on /wisp/ from 127.0.0.1 (origin: http://127.0.0.1:62901)
[2026/12/03 - 04:59:33] info: setting up new wisp v2 connection with id b72e4ff0
[2026/12/03 - 04:59:33] info: (b72e4ff0) wisp connection closed
[2026/12/03 - 04:59:34] info: new connection on /wisp/ from 127.0.0.1 (origin: http://127.0.0.1:62901)
[2026/12/03 - 04:59:34] info: setting up new wisp v2 connection with id f8c8fb9a
[2026/12/03 - 04:59:34] info: (f8c8fb9a) wisp connection closed
[2026/12/03 - 04:59:34] info: new connection on /wisp/ from 127.0.0.1 (origin: http://127.0.0.1:62901)
[2026/12/03 - 04:59:34] info: setting up new wisp v2 connection with id 34e54355
[2026/12/03 - 04:59:34] info: (34e54355) opening new TCP stream to example.com:443
[2026/12/03 - 04:59:37] info: new connection on /wisp/ from 127.0.0.1 (origin: http://127.0.0.1:62901)
[2026/12/03 - 04:59:37] info: setting up new wisp v2 connection with id d2856cf8
[2026/12/03 - 04:59:37] info: (d2856cf8) wisp connection closed
[2026/12/03 - 04:59:38] info: new connection on /wisp/ from 127.0.0.1 (origin: http://127.0.0.1:62901)
[2026/12/03 - 04:59:38] info: setting up new wisp v2 connection with id 180684b8
[2026/12/03 - 04:59:38] info: (180684b8) wisp connection closed
[2026/12/03 - 04:59:39] info: (34e54355) wisp connection closed
[2026/12/03 - 04:59:39] info: new connection on /wisp/ from 127.0.0.1 (origin: http://127.0.0.1:62901)
[2026/12/03 - 04:59:39] info: setting up new wisp v2 connection with id 3f01060e
[2026/12/03 - 04:59:39] info: (3f01060e) wisp connection closed
[2026/12/03 - 04:59:41] info: new connection on /wisp/ from 127.0.0.1 (origin: http://127.0.0.1:62901)
[2026/12/03 - 04:59:41] info: setting up new wisp v2 connection with id 2c9afcff
[2026/12/03 - 04:59:41] info: (2c9afcff) opening new TCP stream to example.com:443
[2026/12/03 - 04:59:42] info: new connection on /wisp/ from 127.0.0.1 (origin: http://127.0.0.1:62901)
[2026/12/03 - 04:59:42] info: setting up new wisp v2 connection with id 4976f656
[2026/12/03 - 04:59:42] info: (4976f656) wisp connection closed
[2026/12/03 - 04:59:44] info: new connection on /wisp/ from 127.0.0.1 (origin: http://127.0.0.1:62901)
[2026/12/03 - 04:59:44] info: setting up new wisp v2 connection with id bd0c01dd
[2026/12/03 - 04:59:44] info: (bd0c01dd) wisp connection closed
[2026/12/03 - 04:59:47] info: new connection on /wisp/ from 127.0.0.1 (origin: http://127.0.0.1:62901)
[2026/12/03 - 04:59:47] info: setting up new wisp v2 connection with id c2ea2d8a
[2026/12/03 - 04:59:47] info: (c2ea2d8a) wisp connection closed
[2026/12/03 - 04:59:49] info: new connection on /wisp/ from 127.0.0.1 (origin: http://127.0.0.1:62901)
[2026/12/03 - 04:59:49] info: setting up new wisp v2 connection with id 10eb9b81
[2026/12/03 - 04:59:49] info: (10eb9b81) wisp connection closed
[2026/12/03 - 04:59:49] info: (2c9afcff) wisp connection closed
[2026/12/03 - 04:59:50] info: new connection on /wisp/ from 127.0.0.1 (origin: http://127.0.0.1:62901)
[2026/12/03 - 04:59:50] info: setting up new wisp v2 connection with id 2eb163fc
[2026/12/03 - 04:59:50] info: (2eb163fc) wisp connection closed
[2026/12/03 - 04:59:50] info: new connection on /wisp/ from 127.0.0.1 (origin: http://127.0.0.1:62901)
[2026/12/03 - 04:59:50] info: setting up new wisp v2 connection with id 6c3b9474
[2026/12/03 - 04:59:50] info: (6c3b9474) wisp connection closed
[2026/12/03 - 04:59:50] info: new connection on /wisp/ from 127.0.0.1 (origin: http://127.0.0.1:62901)
[2026/12/03 - 04:59:50] info: setting up new wisp v2 connection with id d4812ae4
[2026/12/03 - 04:59:50] info: (d4812ae4) wisp connection closed
[2026/12/03 - 04:59:50] info: new connection on /wisp/ from 127.0.0.1 (origin: http://127.0.0.1:62901)
[2026/12/03 - 04:59:50] info: setting up new wisp v2 connection with id b409d4cb
[2026/12/03 - 04:59:50] info: (b409d4cb) wisp connection closed
[2026/12/03 - 04:59:50] info: new connection on /wisp/ from 127.0.0.1 (origin: http://127.0.0.1:62901)
[2026/12/03 - 04:59:50] info: setting up new wisp v2 connection with id bb2540a3
[2026/12/03 - 04:59:50] info: (bb2540a3) opening new TCP stream to example.com:443
[2026/12/03 - 04:59:52] info: new connection on /wisp/ from 127.0.0.1 (origin: http://127.0.0.1:62901)
[2026/12/03 - 04:59:52] info: setting up new wisp v2 connection with id c33e8dbe
[2026/12/03 - 04:59:52] info: (c33e8dbe) wisp connection closed
[2026/12/03 - 04:59:53] info: (bb2540a3) wisp connection closed
[2026/12/03 - 04:59:54] info: new connection on /wisp/ from 127.0.0.1 (origin: http://127.0.0.1:62901)
[2026/12/03 - 04:59:54] info: setting up new wisp v2 connection with id 73dcfe8b
[2026/12/03 - 04:59:54] info: (73dcfe8b) wisp connection closed
[2026/12/03 - 04:59:54] info: new connection on /wisp/ from 127.0.0.1 (origin: http://127.0.0.1:62901)
[2026/12/03 - 04:59:54] info: setting up new wisp v2 connection with id 85273bae
[2026/12/03 - 04:59:54] info: (85273bae) opening new TCP stream to example.com:443
[2026/12/03 - 04:59:57] info: new connection on /wisp/ from 127.0.0.1 (origin: http://127.0.0.1:62901)
[2026/12/03 - 04:59:57] info: setting up new wisp v2 connection with id bd5f11d4
[2026/12/03 - 04:59:57] info: (bd5f11d4) wisp connection closed
[2026/12/03 - 04:59:58] info: new connection on /wisp/ from 127.0.0.1 (origin: http://127.0.0.1:62901)
[2026/12/03 - 04:59:58] info: setting up new wisp v2 connection with id 246d39ef
[2026/12/03 - 04:59:58] info: (246d39ef) wisp connection closed
[2026/12/03 - 05:00:00] info: (85273bae) wisp connection closed
[2026/12/03 - 05:00:00] info: (ee306a67) wisp connection closed

```
