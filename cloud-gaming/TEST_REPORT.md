# Cloud Gaming Shell — Headless Verification

**Result: PASS**

- Date: 2026-12-07T05:08:09.713Z
- Command: `npm test`
- Browser: headless Chromium (no GUI, no Firefox)
- Server: http://127.0.0.1:55711 (isolated port)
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
| Server starts on an isolated port and answers /healthz | PASS | http://127.0.0.1:55711 |
| COOP/COEP credentialless headers are served | PASS | same-origin / credentialless |
| Service-Worker-Allowed is served for /sw.js | PASS | / |
| Shell document loads | PASS | HTTP 200 |
| Shell title is set | PASS | Cloud Gaming Browser |
| Service worker is registered at /sw.js and controls the page | PASS | {"controller":"http://127.0.0.1:55711/sw.js","active":"http://127.0.0.1:55711/sw.js","state":"activated"} |
| Connection pill reaches Ready | PASS | Ready |
| Scramjet v2 bundle and controller loaded with the Epoxy transport | PASS | {"scramjet":true,"controller":true,"transport":"epoxy","proxy":"ready"} |
| Live Wisp handshake latency is shown | PASS | Ping 7 ms |
| Gamepad indicator is present | PASS | No gamepad |
| Settings dialog opens and saves | PASS | Wisp + panic settings persisted |
| Shell storage keys are prefixed and the settings payload is written | PASS | {"keys":["cloud-gaming-shell:theme","cloud-gaming-shell:settings"]} |
| Back, forward, reload and Wisp switcher controls exist | PASS | {"back":true,"forward":true,"reload":true,"wisp":true} |
| Sample URL renders inside the proxied frame | PASS | http://127.0.0.1:55711/scramjet/qbvwd1wl/5no3qb3j/https%3A%2F%2Fexample.com%2F |
| Recent session is stored under the shell prefix | PASS | ["https://example.com/"] |
| Panic hotkey works while the proxied frame has focus | PASS | New Tab |
| Escape restores the shell from panic mode | PASS | Cloud Gaming Browser |
| Double-tap Escape triggers panic mode | PASS | New Tab |
| Startup fails over from an unreachable primary to a fallback Wisp | PASS | ws://127.0.0.1:55711/wisp/ |

### Phase 2

| Check | Result | Detail |
| --- | --- | --- |
| Quick-launch presets render on the home screen | PASS | 2 cards |
| Editable preset persists with the shell storage prefix | PASS | cloud-gaming-shell:presets |
| about:blank launcher proxies the URL in the popup shell | PASS | http://127.0.0.1:55711/scramjet/co243csj/9o9i6xx9/https%3A%2F%2Fexample.com%2F |
| Cloaked popup title follows the tab cloak | PASS | Cloud Gaming Browser |
| Preset launches through the Scramjet proxy | PASS | http://127.0.0.1:55711/scramjet/co243csj/wnatmmu6/https%3A%2F%2Fexample.com%2F |
| Browser reload shortcut is captured inside the proxied frame | PASS | Ctrl+R |
| Telemetry pill shows FPS, ping, jitter and buffer state | PASS | FPS 193·Ping 4 ms·Jitter 1 ms·Buf 0 B |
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
| Wisp benchmarker ranks relays with a selectable fastest node | PASS | Fastest: 127.0.0.1:55711/wisp/ at 10 ms. |
| HUD viewport scaler constrains the active iframe | PASS | {"width":"1280px","height":"720px"} |
| Per-preset user-agent and platform spoofing reaches the proxied iframe | PASS | {"userAgent":"Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1","platform":"iPhone","touch":5} |
| Stream watchdog banner is present and idle while frames update | PASS | hidden |
| Soft reconnect action clears the stall banner without reloading the HUD | PASS | soft reconnect |

### Phase 6

| Check | Result | Detail |
| --- | --- | --- |
| Playtime is tracked per preset under cloud-gaming-shell:stats | PASS | {"playedMs":2667,"lastPlayed":1796620088116,"launches":1} |
| Preset cards show playtime and Last Played badges | PASS | played 3slast just now |
| All shell storage keys use the cloud-gaming-shell: prefix | PASS | ["cloud-gaming-shell:recent","cloud-gaming-shell:presets","cloud-gaming-shell:stats"] |
| A preset card doubles as quick resume | PASS | http://127.0.0.1:55711/scramjet/d6j5yvfj/0m99c8ih/https%3A%2F%2Fexample.com%2F |

### Phase 7

| Check | Result | Detail |
| --- | --- | --- |
| Direct stream page loads | PASS | Direct stream · Cloud Gaming Browser |
| Direct stream provider picker lists the broker's providers | PASS | [{"value":"gamelift","disabled":true},{"value":"generic","disabled":true}] |
| Direct stream page reports its configuration state | PASS | Not configured (error) |
| Unconfigured page names the env vars to set | PASS | No provider is configured yet. Missing environment variables: AWS_ACCESS_KEY_ID, AWS_SECRET_ACCESS_KEY, AWS_REGION, GAME |
| Direct stream broker answers with provider state | PASS | ["gamelift","generic"] |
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
[2026/12/07 - 05:07:43] info: new connection on /wisp/ from 127.0.0.1 (origin: http://127.0.0.1:55711)
[2026/12/07 - 05:07:43] info: setting up new wisp v2 connection with id 8f484273
[2026/12/07 - 05:07:43] info: (8f484273) wisp connection closed
[2026/12/07 - 05:07:45] info: (193f5632) wisp connection closed
[2026/12/07 - 05:07:45] info: (21e0922c) wisp connection closed
[2026/12/07 - 05:07:46] info: new connection on /wisp/ from 127.0.0.1 (origin: http://127.0.0.1:55711)
[2026/12/07 - 05:07:46] info: setting up new wisp v2 connection with id 7286ae53
[2026/12/07 - 05:07:46] info: (7286ae53) wisp connection closed
[2026/12/07 - 05:07:46] info: new connection on /wisp/ from 127.0.0.1 (origin: http://127.0.0.1:55711)
[2026/12/07 - 05:07:46] info: setting up new wisp v2 connection with id 66b8613d
[2026/12/07 - 05:07:46] info: (66b8613d) wisp connection closed
[2026/12/07 - 05:07:46] info: new connection on /wisp/ from 127.0.0.1 (origin: http://127.0.0.1:55711)
[2026/12/07 - 05:07:46] info: setting up new wisp v2 connection with id bacf0890
[2026/12/07 - 05:07:46] info: (bacf0890) wisp connection closed
[2026/12/07 - 05:07:46] info: new connection on /wisp/ from 127.0.0.1 (origin: http://127.0.0.1:55711)
[2026/12/07 - 05:07:46] info: setting up new wisp v2 connection with id 35b3a655
[2026/12/07 - 05:07:46] info: (35b3a655) wisp connection closed
[2026/12/07 - 05:07:47] info: new connection on /wisp/ from 127.0.0.1 (origin: http://127.0.0.1:55711)
[2026/12/07 - 05:07:47] info: setting up new wisp v2 connection with id 99754165
[2026/12/07 - 05:07:47] info: (99754165) opening new TCP stream to example.com:443
[2026/12/07 - 05:07:50] info: new connection on /wisp/ from 127.0.0.1 (origin: http://127.0.0.1:55711)
[2026/12/07 - 05:07:50] info: setting up new wisp v2 connection with id 42c9b5bc
[2026/12/07 - 05:07:50] info: (42c9b5bc) wisp connection closed
[2026/12/07 - 05:07:51] info: (99754165) wisp connection closed
[2026/12/07 - 05:07:51] info: new connection on /wisp/ from 127.0.0.1 (origin: http://127.0.0.1:55711)
[2026/12/07 - 05:07:51] info: setting up new wisp v2 connection with id f9ee8980
[2026/12/07 - 05:07:51] info: (f9ee8980) wisp connection closed
[2026/12/07 - 05:07:52] info: new connection on /wisp/ from 127.0.0.1 (origin: http://127.0.0.1:55711)
[2026/12/07 - 05:07:52] info: setting up new wisp v2 connection with id daae6b8a
[2026/12/07 - 05:07:52] info: (daae6b8a) wisp connection closed
[2026/12/07 - 05:07:53] info: new connection on /wisp/ from 127.0.0.1 (origin: http://127.0.0.1:55711)
[2026/12/07 - 05:07:53] info: setting up new wisp v2 connection with id e15f0522
[2026/12/07 - 05:07:53] info: (e15f0522) opening new TCP stream to example.com:443
[2026/12/07 - 05:07:56] info: new connection on /wisp/ from 127.0.0.1 (origin: http://127.0.0.1:55711)
[2026/12/07 - 05:07:56] info: setting up new wisp v2 connection with id f6309e2a
[2026/12/07 - 05:07:56] info: (f6309e2a) wisp connection closed
[2026/12/07 - 05:07:56] info: new connection on /wisp/ from 127.0.0.1 (origin: http://127.0.0.1:55711)
[2026/12/07 - 05:07:56] info: setting up new wisp v2 connection with id 4d8b1a53
[2026/12/07 - 05:07:56] info: (4d8b1a53) wisp connection closed
[2026/12/07 - 05:08:01] info: new connection on /wisp/ from 127.0.0.1 (origin: http://127.0.0.1:55711)
[2026/12/07 - 05:08:01] info: setting up new wisp v2 connection with id 71e0ec0d
[2026/12/07 - 05:08:01] info: (71e0ec0d) wisp connection closed
[2026/12/07 - 05:08:01] info: (e15f0522) wisp connection closed
[2026/12/07 - 05:08:01] info: new connection on /wisp/ from 127.0.0.1 (origin: http://127.0.0.1:55711)
[2026/12/07 - 05:08:01] info: setting up new wisp v2 connection with id 8d60aa13
[2026/12/07 - 05:08:01] info: (8d60aa13) wisp connection closed
[2026/12/07 - 05:08:01] info: new connection on /wisp/ from 127.0.0.1 (origin: http://127.0.0.1:55711)
[2026/12/07 - 05:08:01] info: setting up new wisp v2 connection with id 1c13ae5b
[2026/12/07 - 05:08:01] info: (1c13ae5b) wisp connection closed
[2026/12/07 - 05:08:01] info: new connection on /wisp/ from 127.0.0.1 (origin: http://127.0.0.1:55711)
[2026/12/07 - 05:08:01] info: setting up new wisp v2 connection with id 5aa1d91f
[2026/12/07 - 05:08:01] info: (5aa1d91f) wisp connection closed
[2026/12/07 - 05:08:01] info: new connection on /wisp/ from 127.0.0.1 (origin: http://127.0.0.1:55711)
[2026/12/07 - 05:08:01] info: setting up new wisp v2 connection with id b8c8ee42
[2026/12/07 - 05:08:01] info: (b8c8ee42) wisp connection closed
[2026/12/07 - 05:08:02] info: new connection on /wisp/ from 127.0.0.1 (origin: http://127.0.0.1:55711)
[2026/12/07 - 05:08:02] info: setting up new wisp v2 connection with id 9e02976b
[2026/12/07 - 05:08:02] info: (9e02976b) wisp connection closed
[2026/12/07 - 05:08:02] info: new connection on /wisp/ from 127.0.0.1 (origin: http://127.0.0.1:55711)
[2026/12/07 - 05:08:02] info: setting up new wisp v2 connection with id 40c18243
[2026/12/07 - 05:08:02] info: (40c18243) opening new TCP stream to example.com:443
[2026/12/07 - 05:08:04] info: (40c18243) wisp connection closed
[2026/12/07 - 05:08:05] info: new connection on /wisp/ from 127.0.0.1 (origin: http://127.0.0.1:55711)
[2026/12/07 - 05:08:05] info: setting up new wisp v2 connection with id 8e98cf6b
[2026/12/07 - 05:08:05] info: (8e98cf6b) wisp connection closed
[2026/12/07 - 05:08:05] info: new connection on /wisp/ from 127.0.0.1 (origin: http://127.0.0.1:55711)
[2026/12/07 - 05:08:05] info: setting up new wisp v2 connection with id 04202bc4
[2026/12/07 - 05:08:05] info: (04202bc4) opening new TCP stream to example.com:443
[2026/12/07 - 05:08:07] info: new connection on /wisp/ from 127.0.0.1 (origin: http://127.0.0.1:55711)
[2026/12/07 - 05:08:07] info: setting up new wisp v2 connection with id 75c30820
[2026/12/07 - 05:08:07] info: (75c30820) wisp connection closed
[2026/12/07 - 05:08:08] info: (04202bc4) wisp connection closed
[2026/12/07 - 05:08:09] info: (ad95ab20) wisp connection closed

```
