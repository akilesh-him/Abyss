# Cloud Gaming Shell — Headless Verification

**Result: PASS**

- Date: 2026-12-07T23:54:02.501Z
- Command: `npm test`
- Browser: headless Chromium (no GUI, no Firefox)
- Server: http://127.0.0.1:60985 (isolated port)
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
| Server starts on an isolated port and answers /healthz | PASS | http://127.0.0.1:60985 |
| COOP/COEP credentialless headers are served | PASS | same-origin / credentialless |
| Service-Worker-Allowed is served for /sw.js | PASS | / |
| Shell document loads | PASS | HTTP 200 |
| Shell title is set | PASS | Cloud Gaming Browser |
| Service worker is registered at /sw.js and controls the page | PASS | {"controller":"http://127.0.0.1:60985/sw.js","active":"http://127.0.0.1:60985/sw.js","state":"activated"} |
| Connection pill reaches Ready | PASS | Ready |
| Scramjet v2 bundle and controller loaded with the Epoxy transport | PASS | {"scramjet":true,"controller":true,"transport":"epoxy","proxy":"ready"} |
| Live Wisp handshake latency is shown | PASS | Ping 14 ms |
| Gamepad indicator is present | PASS | No gamepad |
| Settings dialog opens and saves | PASS | Wisp + panic settings persisted |
| Shell storage keys are prefixed and the settings payload is written | PASS | {"keys":["cloud-gaming-shell:theme","cloud-gaming-shell:settings"]} |
| Back, forward, reload and Wisp switcher controls exist | PASS | {"back":true,"forward":true,"reload":true,"wisp":true} |
| Sample URL renders inside the proxied frame | PASS | http://127.0.0.1:60985/scramjet/e79yxopk/bv9qd4oq/https%3A%2F%2Fexample.com%2F |
| Recent session is stored under the shell prefix | PASS | ["https://example.com/"] |
| Panic hotkey works while the proxied frame has focus | PASS | New Tab |
| Escape restores the shell from panic mode | PASS | Cloud Gaming Browser |
| Double-tap Escape triggers panic mode | PASS | New Tab |
| Startup fails over from an unreachable primary to a fallback Wisp | PASS | ws://127.0.0.1:60985/wisp/ |

### Phase 2

| Check | Result | Detail |
| --- | --- | --- |
| Quick-launch presets render on the home screen | PASS | 2 cards |
| Editable preset persists with the shell storage prefix | PASS | cloud-gaming-shell:presets |
| about:blank launcher proxies the URL in the popup shell | PASS | http://127.0.0.1:60985/scramjet/k67nb2d8/72e0gksu/https%3A%2F%2Fexample.com%2F |
| Cloaked popup title follows the tab cloak | PASS | Cloud Gaming Browser |
| Preset launches through the Scramjet proxy | PASS | http://127.0.0.1:60985/scramjet/k67nb2d8/vsnmb97o/https%3A%2F%2Fexample.com%2F |
| Browser reload shortcut is captured inside the proxied frame | PASS | Ctrl+R |
| Telemetry pill shows FPS, ping, jitter and buffer state | PASS | FPS 247·Ping 9 ms·Jitter 1 ms·Buf 0 B |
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
| Wisp benchmarker ranks relays with a selectable fastest node | PASS | Fastest: 127.0.0.1:60985/wisp/ at 10 ms. |
| HUD viewport scaler constrains the active iframe | PASS | {"width":"1280px","height":"720px"} |
| Per-preset user-agent and platform spoofing reaches the proxied iframe | PASS | {"userAgent":"Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1","platform":"iPhone","touch":5} |
| Stream watchdog banner is present and idle while frames update | PASS | hidden |
| Soft reconnect action clears the stall banner without reloading the HUD | PASS | soft reconnect |

### Phase 6

| Check | Result | Detail |
| --- | --- | --- |
| Playtime is tracked per preset under cloud-gaming-shell:stats | PASS | {"playedMs":2774,"lastPlayed":1796687640415,"launches":1} |
| Preset cards show playtime and Last Played badges | PASS | played 3slast just now |
| All shell storage keys use the cloud-gaming-shell: prefix | PASS | ["cloud-gaming-shell:recent","cloud-gaming-shell:presets","cloud-gaming-shell:stats"] |
| A preset card doubles as quick resume | PASS | http://127.0.0.1:60985/scramjet/fu01l5fb/t9it8nmh/https%3A%2F%2Fexample.com%2F |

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
[2026/12/07 - 23:53:33] info: new connection on /wisp/ from 127.0.0.1 (origin: http://127.0.0.1:60985)
[2026/12/07 - 23:53:33] info: setting up new wisp v2 connection with id 11f2b551
[2026/12/07 - 23:53:33] info: (11f2b551) wisp connection closed
[2026/12/07 - 23:53:37] info: (6bb69c17) wisp connection closed
[2026/12/07 - 23:53:37] info: (d7135061) wisp connection closed
[2026/12/07 - 23:53:37] info: new connection on /wisp/ from 127.0.0.1 (origin: http://127.0.0.1:60985)
[2026/12/07 - 23:53:37] info: setting up new wisp v2 connection with id 8124e572
[2026/12/07 - 23:53:37] info: (8124e572) wisp connection closed
[2026/12/07 - 23:53:37] info: new connection on /wisp/ from 127.0.0.1 (origin: http://127.0.0.1:60985)
[2026/12/07 - 23:53:37] info: setting up new wisp v2 connection with id 6def4d0c
[2026/12/07 - 23:53:37] info: (6def4d0c) wisp connection closed
[2026/12/07 - 23:53:37] info: new connection on /wisp/ from 127.0.0.1 (origin: http://127.0.0.1:60985)
[2026/12/07 - 23:53:37] info: setting up new wisp v2 connection with id f9e28ec9
[2026/12/07 - 23:53:37] info: (f9e28ec9) wisp connection closed
[2026/12/07 - 23:53:38] info: new connection on /wisp/ from 127.0.0.1 (origin: http://127.0.0.1:60985)
[2026/12/07 - 23:53:38] info: setting up new wisp v2 connection with id b7ece944
[2026/12/07 - 23:53:38] info: (b7ece944) opening new TCP stream to example.com:443
[2026/12/07 - 23:53:38] info: new connection on /wisp/ from 127.0.0.1 (origin: http://127.0.0.1:60985)
[2026/12/07 - 23:53:38] info: setting up new wisp v2 connection with id 8442e716
[2026/12/07 - 23:53:38] info: (8442e716) wisp connection closed
[2026/12/07 - 23:53:41] info: new connection on /wisp/ from 127.0.0.1 (origin: http://127.0.0.1:60985)
[2026/12/07 - 23:53:41] info: setting up new wisp v2 connection with id 458016f6
[2026/12/07 - 23:53:41] info: (458016f6) wisp connection closed
[2026/12/07 - 23:53:42] info: (b7ece944) wisp connection closed
[2026/12/07 - 23:53:43] info: new connection on /wisp/ from 127.0.0.1 (origin: http://127.0.0.1:60985)
[2026/12/07 - 23:53:43] info: setting up new wisp v2 connection with id 6848562e
[2026/12/07 - 23:53:43] info: (6848562e) wisp connection closed
[2026/12/07 - 23:53:43] info: new connection on /wisp/ from 127.0.0.1 (origin: http://127.0.0.1:60985)
[2026/12/07 - 23:53:43] info: setting up new wisp v2 connection with id 5db405e8
[2026/12/07 - 23:53:43] info: (5db405e8) wisp connection closed
[2026/12/07 - 23:53:44] info: new connection on /wisp/ from 127.0.0.1 (origin: http://127.0.0.1:60985)
[2026/12/07 - 23:53:44] info: setting up new wisp v2 connection with id 71da0c90
[2026/12/07 - 23:53:44] info: (71da0c90) opening new TCP stream to example.com:443
[2026/12/07 - 23:53:47] info: new connection on /wisp/ from 127.0.0.1 (origin: http://127.0.0.1:60985)
[2026/12/07 - 23:53:47] info: setting up new wisp v2 connection with id 54e7e7d8
[2026/12/07 - 23:53:47] info: (54e7e7d8) wisp connection closed
[2026/12/07 - 23:53:48] info: new connection on /wisp/ from 127.0.0.1 (origin: http://127.0.0.1:60985)
[2026/12/07 - 23:53:48] info: setting up new wisp v2 connection with id 17fdf83d
[2026/12/07 - 23:53:48] info: (17fdf83d) wisp connection closed
[2026/12/07 - 23:53:52] info: new connection on /wisp/ from 127.0.0.1 (origin: http://127.0.0.1:60985)
[2026/12/07 - 23:53:52] info: setting up new wisp v2 connection with id 137d4130
[2026/12/07 - 23:53:52] info: (137d4130) wisp connection closed
[2026/12/07 - 23:53:53] info: (71da0c90) wisp connection closed
[2026/12/07 - 23:53:53] info: new connection on /wisp/ from 127.0.0.1 (origin: http://127.0.0.1:60985)
[2026/12/07 - 23:53:53] info: setting up new wisp v2 connection with id 3da8b670
[2026/12/07 - 23:53:53] info: (3da8b670) wisp connection closed
[2026/12/07 - 23:53:53] info: new connection on /wisp/ from 127.0.0.1 (origin: http://127.0.0.1:60985)
[2026/12/07 - 23:53:53] info: setting up new wisp v2 connection with id 79a49f17
[2026/12/07 - 23:53:53] info: (79a49f17) wisp connection closed
[2026/12/07 - 23:53:53] info: new connection on /wisp/ from 127.0.0.1 (origin: http://127.0.0.1:60985)
[2026/12/07 - 23:53:53] info: setting up new wisp v2 connection with id 5577565e
[2026/12/07 - 23:53:53] info: (5577565e) wisp connection closed
[2026/12/07 - 23:53:53] info: new connection on /wisp/ from 127.0.0.1 (origin: http://127.0.0.1:60985)
[2026/12/07 - 23:53:53] info: setting up new wisp v2 connection with id 7ba6839b
[2026/12/07 - 23:53:53] info: (7ba6839b) wisp connection closed
[2026/12/07 - 23:53:53] info: new connection on /wisp/ from 127.0.0.1 (origin: http://127.0.0.1:60985)
[2026/12/07 - 23:53:53] info: setting up new wisp v2 connection with id bca20e64
[2026/12/07 - 23:53:53] info: (bca20e64) wisp connection closed
[2026/12/07 - 23:53:53] info: new connection on /wisp/ from 127.0.0.1 (origin: http://127.0.0.1:60985)
[2026/12/07 - 23:53:53] info: setting up new wisp v2 connection with id 9aaa9ee4
[2026/12/07 - 23:53:53] info: (9aaa9ee4) opening new TCP stream to example.com:443
[2026/12/07 - 23:53:56] info: (9aaa9ee4) wisp connection closed
[2026/12/07 - 23:53:57] info: new connection on /wisp/ from 127.0.0.1 (origin: http://127.0.0.1:60985)
[2026/12/07 - 23:53:57] info: setting up new wisp v2 connection with id 0c09664c
[2026/12/07 - 23:53:57] info: (0c09664c) wisp connection closed
[2026/12/07 - 23:53:57] info: new connection on /wisp/ from 127.0.0.1 (origin: http://127.0.0.1:60985)
[2026/12/07 - 23:53:57] info: setting up new wisp v2 connection with id 7e6360ce
[2026/12/07 - 23:53:57] info: (7e6360ce) opening new TCP stream to example.com:443
[2026/12/07 - 23:53:58] info: new connection on /wisp/ from 127.0.0.1 (origin: http://127.0.0.1:60985)
[2026/12/07 - 23:53:58] info: setting up new wisp v2 connection with id 101c0405
[2026/12/07 - 23:53:58] info: (101c0405) wisp connection closed
[2026/12/07 - 23:54:01] info: (7e6360ce) wisp connection closed
[2026/12/07 - 23:54:02] info: (1395e821) wisp connection closed

```
