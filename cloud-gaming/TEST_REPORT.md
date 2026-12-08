# Cloud Gaming Shell — Headless Verification

**Result: PASS**

- Date: 2026-12-08T01:17:47.306Z
- Command: `npm test`
- Browser: headless Chromium (no GUI, no Firefox)
- Server: http://127.0.0.1:60856 (isolated port)
- Sample target: https://example.com/
- Checks: 67 passed, 0 failed

## Phase matrix

| Phase | Checks | Passed | Failed | Result |
| --- | --- | --- | --- | --- |
| Phase 1 | 19 | 19 | 0 | PASS |
| Phase 2 | 11 | 11 | 0 | PASS |
| Phase 3 | 8 | 8 | 0 | PASS |
| Phase 4 | 7 | 7 | 0 | PASS |
| Phase 5 | 5 | 5 | 0 | PASS |
| Phase 6 | 4 | 4 | 0 | PASS |
| Phase 7 | 8 | 8 | 0 | PASS |
| Integration | 5 | 5 | 0 | PASS |

## Checks

### Phase 1

| Check | Result | Detail |
| --- | --- | --- |
| Server starts on an isolated port and answers /healthz | PASS | http://127.0.0.1:60856 |
| COOP/COEP credentialless headers are served | PASS | same-origin / credentialless |
| Service-Worker-Allowed is served for /sw.js | PASS | / |
| Shell document loads | PASS | HTTP 200 |
| Shell title is set | PASS | Cloud Gaming Browser |
| Service worker is registered at /sw.js and controls the page | PASS | {"controller":"http://127.0.0.1:60856/sw.js","active":"http://127.0.0.1:60856/sw.js","state":"activated"} |
| Connection pill reaches Ready | PASS | Ready |
| Scramjet v2 bundle and controller loaded with the Epoxy transport | PASS | {"scramjet":true,"controller":true,"transport":"epoxy","proxy":"ready"} |
| Live Wisp handshake latency is shown | PASS | Ping 7 ms |
| Gamepad indicator is present | PASS | No gamepad |
| Settings dialog opens and saves | PASS | Wisp + panic settings persisted |
| Shell storage keys are prefixed and the settings payload is written | PASS | {"keys":["cloud-gaming-shell:theme","cloud-gaming-shell:settings"]} |
| Back, forward, reload and Wisp switcher controls exist | PASS | {"back":true,"forward":true,"reload":true,"wisp":true} |
| Sample URL renders inside the proxied frame | PASS | http://127.0.0.1:60856/scramjet/zukt4kng/75nghv8d/https%3A%2F%2Fexample.com%2F |
| Recent session is stored under the shell prefix | PASS | ["https://example.com/"] |
| Panic hotkey works while the proxied frame has focus | PASS | New Tab |
| Escape restores the shell from panic mode | PASS | Cloud Gaming Browser |
| Double-tap Escape triggers panic mode | PASS | New Tab |
| Startup fails over from an unreachable primary to a fallback Wisp | PASS | ws://127.0.0.1:60856/wisp/ |

### Phase 2

| Check | Result | Detail |
| --- | --- | --- |
| Quick-launch presets render on the home screen | PASS | 2 cards |
| Editable preset persists with the shell storage prefix | PASS | cloud-gaming-shell:presets |
| about:blank launcher proxies the URL in the popup shell | PASS | http://127.0.0.1:60856/scramjet/ps774vc8/tpxuzi79/https%3A%2F%2Fexample.com%2F |
| Cloaked popup title follows the tab cloak | PASS | Cloud Gaming Browser |
| Preset launches through the Scramjet proxy | PASS | http://127.0.0.1:60856/scramjet/ps774vc8/d2maxngc/https%3A%2F%2Fexample.com%2F |
| Browser reload shortcut is captured inside the proxied frame | PASS | Ctrl+R |
| Telemetry pill shows FPS, ping, jitter and buffer state | PASS | FPS 217·Ping 7 ms·Jitter 3 ms·Buf 0 B |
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
| Wisp benchmarker ranks relays with a selectable fastest node | PASS | Fastest: 127.0.0.1:60856/wisp/ at 14 ms. |
| HUD viewport scaler constrains the active iframe | PASS | {"width":"1280px","height":"720px"} |
| Per-preset user-agent and platform spoofing reaches the proxied iframe | PASS | {"userAgent":"Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1","platform":"iPhone","touch":5} |
| Stream watchdog banner is present and idle while frames update | PASS | hidden |
| Soft reconnect action clears the stall banner without reloading the HUD | PASS | soft reconnect |

### Phase 6

| Check | Result | Detail |
| --- | --- | --- |
| Playtime is tracked per preset under cloud-gaming-shell:stats | PASS | {"playedMs":2669,"lastPlayed":1796692665159,"launches":1} |
| Preset cards show playtime and Last Played badges | PASS | played 3slast just now |
| All shell storage keys use the cloud-gaming-shell: prefix | PASS | ["cloud-gaming-shell:recent","cloud-gaming-shell:presets","cloud-gaming-shell:stats"] |
| A preset card doubles as quick resume | PASS | http://127.0.0.1:60856/scramjet/9hivtlk2/lh4ofc84/https%3A%2F%2Fexample.com%2F |

### Phase 7

| Check | Result | Detail |
| --- | --- | --- |
| Direct stream page loads | PASS | Direct stream · Cloud Gaming Browser |
| Direct stream provider picker lists the broker's providers | PASS | [{"value":"gamelift","disabled":true},{"value":"generic","disabled":true},{"value":"host","disabled":true}] |
| Direct stream page reports its configuration state | PASS | Not configured (error) |
| Unconfigured page names the env vars to set | PASS | No provider is configured yet. Missing environment variables: AWS_ACCESS_KEY_ID, AWS_SECRET_ACCESS_KEY, AWS_REGION, GAME |
| Direct stream broker answers with provider state | PASS | ["gamelift","generic","host"] |
| Direct stream broker never returns credentials | PASS | no credential fields in the payload |
| Start without a configured provider fails without breaking the page | PASS | no page errors |
| Home screen links to the direct stream page | PASS | launcher action present |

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
[2026/12/08 - 01:17:19] info: new connection on /wisp/ from 127.0.0.1 (origin: http://127.0.0.1:60856)
[2026/12/08 - 01:17:19] info: setting up new wisp v2 connection with id 1da1485f
[2026/12/08 - 01:17:19] info: (1da1485f) wisp connection closed
[2026/12/08 - 01:17:22] info: (a08f90aa) wisp connection closed
[2026/12/08 - 01:17:22] info: (0aae1f79) wisp connection closed
[2026/12/08 - 01:17:22] info: new connection on /wisp/ from 127.0.0.1 (origin: http://127.0.0.1:60856)
[2026/12/08 - 01:17:22] info: setting up new wisp v2 connection with id 588f2a5f
[2026/12/08 - 01:17:22] info: (588f2a5f) wisp connection closed
[2026/12/08 - 01:17:22] info: new connection on /wisp/ from 127.0.0.1 (origin: http://127.0.0.1:60856)
[2026/12/08 - 01:17:22] info: setting up new wisp v2 connection with id 3d463dbe
[2026/12/08 - 01:17:22] info: (3d463dbe) wisp connection closed
[2026/12/08 - 01:17:22] info: new connection on /wisp/ from 127.0.0.1 (origin: http://127.0.0.1:60856)
[2026/12/08 - 01:17:22] info: setting up new wisp v2 connection with id bc06ab26
[2026/12/08 - 01:17:22] info: (bc06ab26) wisp connection closed
[2026/12/08 - 01:17:22] info: new connection on /wisp/ from 127.0.0.1 (origin: http://127.0.0.1:60856)
[2026/12/08 - 01:17:22] info: setting up new wisp v2 connection with id eafaa163
[2026/12/08 - 01:17:22] info: (eafaa163) wisp connection closed
[2026/12/08 - 01:17:23] info: new connection on /wisp/ from 127.0.0.1 (origin: http://127.0.0.1:60856)
[2026/12/08 - 01:17:23] info: setting up new wisp v2 connection with id dc7e563f
[2026/12/08 - 01:17:23] info: (dc7e563f) opening new TCP stream to example.com:443
[2026/12/08 - 01:17:26] info: new connection on /wisp/ from 127.0.0.1 (origin: http://127.0.0.1:60856)
[2026/12/08 - 01:17:26] info: setting up new wisp v2 connection with id 8a4781dd
[2026/12/08 - 01:17:26] info: (8a4781dd) wisp connection closed
[2026/12/08 - 01:17:27] info: new connection on /wisp/ from 127.0.0.1 (origin: http://127.0.0.1:60856)
[2026/12/08 - 01:17:27] info: setting up new wisp v2 connection with id 77c4501f
[2026/12/08 - 01:17:27] info: (77c4501f) wisp connection closed
[2026/12/08 - 01:17:27] info: (dc7e563f) wisp connection closed
[2026/12/08 - 01:17:28] info: new connection on /wisp/ from 127.0.0.1 (origin: http://127.0.0.1:60856)
[2026/12/08 - 01:17:28] info: setting up new wisp v2 connection with id 1b0a06b1
[2026/12/08 - 01:17:28] info: (1b0a06b1) wisp connection closed
[2026/12/08 - 01:17:29] info: new connection on /wisp/ from 127.0.0.1 (origin: http://127.0.0.1:60856)
[2026/12/08 - 01:17:29] info: setting up new wisp v2 connection with id 34089e7f
[2026/12/08 - 01:17:29] info: (34089e7f) opening new TCP stream to example.com:443
[2026/12/08 - 01:17:32] info: new connection on /wisp/ from 127.0.0.1 (origin: http://127.0.0.1:60856)
[2026/12/08 - 01:17:32] info: setting up new wisp v2 connection with id f7b3a31a
[2026/12/08 - 01:17:32] info: (f7b3a31a) wisp connection closed
[2026/12/08 - 01:17:32] info: new connection on /wisp/ from 127.0.0.1 (origin: http://127.0.0.1:60856)
[2026/12/08 - 01:17:32] info: setting up new wisp v2 connection with id 2337e753
[2026/12/08 - 01:17:32] info: (2337e753) wisp connection closed
[2026/12/08 - 01:17:37] info: new connection on /wisp/ from 127.0.0.1 (origin: http://127.0.0.1:60856)
[2026/12/08 - 01:17:37] info: setting up new wisp v2 connection with id ec004e50
[2026/12/08 - 01:17:37] info: (ec004e50) wisp connection closed
[2026/12/08 - 01:17:37] info: new connection on /wisp/ from 127.0.0.1 (origin: http://127.0.0.1:60856)
[2026/12/08 - 01:17:37] info: setting up new wisp v2 connection with id 12259f44
[2026/12/08 - 01:17:37] info: (12259f44) wisp connection closed
[2026/12/08 - 01:17:37] info: (34089e7f) wisp connection closed
[2026/12/08 - 01:17:38] info: new connection on /wisp/ from 127.0.0.1 (origin: http://127.0.0.1:60856)
[2026/12/08 - 01:17:38] info: setting up new wisp v2 connection with id 2b2c4c2e
[2026/12/08 - 01:17:38] info: (2b2c4c2e) wisp connection closed
[2026/12/08 - 01:17:38] info: new connection on /wisp/ from 127.0.0.1 (origin: http://127.0.0.1:60856)
[2026/12/08 - 01:17:38] info: setting up new wisp v2 connection with id 1f3644e6
[2026/12/08 - 01:17:38] info: (1f3644e6) wisp connection closed
[2026/12/08 - 01:17:38] info: new connection on /wisp/ from 127.0.0.1 (origin: http://127.0.0.1:60856)
[2026/12/08 - 01:17:38] info: setting up new wisp v2 connection with id 78d4997d
[2026/12/08 - 01:17:38] info: (78d4997d) wisp connection closed
[2026/12/08 - 01:17:38] info: new connection on /wisp/ from 127.0.0.1 (origin: http://127.0.0.1:60856)
[2026/12/08 - 01:17:38] info: setting up new wisp v2 connection with id 4c864af8
[2026/12/08 - 01:17:38] info: (4c864af8) wisp connection closed
[2026/12/08 - 01:17:38] info: new connection on /wisp/ from 127.0.0.1 (origin: http://127.0.0.1:60856)
[2026/12/08 - 01:17:38] info: setting up new wisp v2 connection with id b336a86c
[2026/12/08 - 01:17:38] info: (b336a86c) opening new TCP stream to example.com:443
[2026/12/08 - 01:17:41] info: (b336a86c) wisp connection closed
[2026/12/08 - 01:17:42] info: new connection on /wisp/ from 127.0.0.1 (origin: http://127.0.0.1:60856)
[2026/12/08 - 01:17:42] info: setting up new wisp v2 connection with id 90bce0f2
[2026/12/08 - 01:17:42] info: (90bce0f2) wisp connection closed
[2026/12/08 - 01:17:42] info: new connection on /wisp/ from 127.0.0.1 (origin: http://127.0.0.1:60856)
[2026/12/08 - 01:17:42] info: setting up new wisp v2 connection with id 869e0dae
[2026/12/08 - 01:17:42] info: (869e0dae) opening new TCP stream to example.com:443
[2026/12/08 - 01:17:42] info: new connection on /wisp/ from 127.0.0.1 (origin: http://127.0.0.1:60856)
[2026/12/08 - 01:17:42] info: setting up new wisp v2 connection with id a6fedce4
[2026/12/08 - 01:17:42] info: (a6fedce4) wisp connection closed
[2026/12/08 - 01:17:46] info: (869e0dae) wisp connection closed
[2026/12/08 - 01:17:47] info: (8ef30c24) wisp connection closed

```
