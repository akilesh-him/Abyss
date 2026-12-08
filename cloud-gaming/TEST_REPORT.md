# Cloud Gaming Shell — Headless Verification

**Result: PASS**

- Date: 2026-12-08T01:35:16.446Z
- Command: `npm test`
- Browser: headless Chromium (no GUI, no Firefox)
- Server: http://127.0.0.1:57840 (isolated port)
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
| Server starts on an isolated port and answers /healthz | PASS | http://127.0.0.1:57840 |
| COOP/COEP credentialless headers are served | PASS | same-origin / credentialless |
| Service-Worker-Allowed is served for /sw.js | PASS | / |
| Shell document loads | PASS | HTTP 200 |
| Shell title is set | PASS | Cloud Gaming Browser |
| Service worker is registered at /sw.js and controls the page | PASS | {"controller":"http://127.0.0.1:57840/sw.js","active":"http://127.0.0.1:57840/sw.js","state":"activated"} |
| Connection pill reaches Ready | PASS | Ready |
| Scramjet v2 bundle and controller loaded with the Epoxy transport | PASS | {"scramjet":true,"controller":true,"transport":"epoxy","proxy":"ready"} |
| Live Wisp handshake latency is shown | PASS | Ping 17 ms |
| Gamepad indicator is present | PASS | No gamepad |
| Settings dialog opens and saves | PASS | Wisp + panic settings persisted |
| Shell storage keys are prefixed and the settings payload is written | PASS | {"keys":["cloud-gaming-shell:theme","cloud-gaming-shell:settings"]} |
| Back, forward, reload and Wisp switcher controls exist | PASS | {"back":true,"forward":true,"reload":true,"wisp":true} |
| Sample URL renders inside the proxied frame | PASS | http://127.0.0.1:57840/scramjet/srialwaz/wtgwaryt/https%3A%2F%2Fexample.com%2F |
| Recent session is stored under the shell prefix | PASS | ["https://example.com/"] |
| Panic hotkey works while the proxied frame has focus | PASS | New Tab |
| Escape restores the shell from panic mode | PASS | Cloud Gaming Browser |
| Double-tap Escape triggers panic mode | PASS | New Tab |
| Startup fails over from an unreachable primary to a fallback Wisp | PASS | ws://127.0.0.1:57840/wisp/ |

### Phase 2

| Check | Result | Detail |
| --- | --- | --- |
| Quick-launch presets render on the home screen | PASS | 2 cards |
| Editable preset persists with the shell storage prefix | PASS | cloud-gaming-shell:presets |
| about:blank launcher proxies the URL in the popup shell | PASS | http://127.0.0.1:57840/scramjet/eap141wx/12j02890/https%3A%2F%2Fexample.com%2F |
| Cloaked popup title follows the tab cloak | PASS | Cloud Gaming Browser |
| Preset launches through the Scramjet proxy | PASS | http://127.0.0.1:57840/scramjet/eap141wx/ponlroul/https%3A%2F%2Fexample.com%2F |
| Browser reload shortcut is captured inside the proxied frame | PASS | Ctrl+R |
| Telemetry pill shows FPS, ping, jitter and buffer state | PASS | FPS 229·Ping 6 ms·Jitter 1 ms·Buf 0 B |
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
| Controller tester visualizes sticks and buttons | PASS | Fake Pad · 1 connected · deadzone 8% · non-standard mapping, axes may differ |
| Deadzone, Y inversion and button state apply live | PASS | {"left":"translate(12.6267px, -22.7281px)","readout":"Fake Pad · 1 connected · deadzone 30% · Y inverted · non-standard mapping, axes may differ","pressed":true} |
| Keyboard virtual gamepad is injected into the proxied frame | PASS | ["Cloud Gaming Virtual Gamepad (keyboard)"] |
| WASD and Space map to virtual stick and A button | PASS | axis -1, A true |
| Audio mute toggle reaches the proxied media element | PASS | {"muted":false,"volume":1} |
| Panic mode auto-mutes session audio | PASS | decoy active |
| Restoring from panic unmutes session audio | PASS | shell restored |

### Phase 5

| Check | Result | Detail |
| --- | --- | --- |
| Wisp benchmarker ranks relays with a selectable fastest node | PASS | Fastest: 127.0.0.1:57840/wisp/ at 34 ms. |
| HUD viewport scaler constrains the active iframe | PASS | {"width":"1280px","height":"720px"} |
| Per-preset user-agent and platform spoofing reaches the proxied iframe | PASS | {"userAgent":"Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1","platform":"iPhone","touch":5} |
| Stream watchdog banner is present and idle while frames update | PASS | hidden |
| Soft reconnect action clears the stall banner without reloading the HUD | PASS | soft reconnect |

### Phase 6

| Check | Result | Detail |
| --- | --- | --- |
| Playtime is tracked per preset under cloud-gaming-shell:stats | PASS | {"playedMs":2716,"lastPlayed":1796693714048,"launches":1} |
| Preset cards show playtime and Last Played badges | PASS | played 3slast just now |
| All shell storage keys use the cloud-gaming-shell: prefix | PASS | ["cloud-gaming-shell:recent","cloud-gaming-shell:presets","cloud-gaming-shell:stats"] |
| A preset card doubles as quick resume | PASS | http://127.0.0.1:57840/scramjet/rr6aoiax/20i17v14/https%3A%2F%2Fexample.com%2F |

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
[2026/12/08 - 01:34:45] info: new connection on /wisp/ from 127.0.0.1 (origin: http://127.0.0.1:57840)
[2026/12/08 - 01:34:45] info: setting up new wisp v2 connection with id 05c5eb04
[2026/12/08 - 01:34:45] info: (05c5eb04) wisp connection closed
[2026/12/08 - 01:34:47] info: (c96db87c) wisp connection closed
[2026/12/08 - 01:34:47] info: (ea534e23) wisp connection closed
[2026/12/08 - 01:34:47] info: new connection on /wisp/ from 127.0.0.1 (origin: http://127.0.0.1:57840)
[2026/12/08 - 01:34:47] info: setting up new wisp v2 connection with id 5b252df7
[2026/12/08 - 01:34:47] info: (5b252df7) wisp connection closed
[2026/12/08 - 01:34:47] info: new connection on /wisp/ from 127.0.0.1 (origin: http://127.0.0.1:57840)
[2026/12/08 - 01:34:47] info: setting up new wisp v2 connection with id c7d11a60
[2026/12/08 - 01:34:47] info: (c7d11a60) wisp connection closed
[2026/12/08 - 01:34:48] info: new connection on /wisp/ from 127.0.0.1 (origin: http://127.0.0.1:57840)
[2026/12/08 - 01:34:48] info: setting up new wisp v2 connection with id f29c24fb
[2026/12/08 - 01:34:48] info: (f29c24fb) wisp connection closed
[2026/12/08 - 01:34:49] info: new connection on /wisp/ from 127.0.0.1 (origin: http://127.0.0.1:57840)
[2026/12/08 - 01:34:49] info: setting up new wisp v2 connection with id 16644aad
[2026/12/08 - 01:34:49] info: (16644aad) opening new TCP stream to example.com:443
[2026/12/08 - 01:34:50] info: new connection on /wisp/ from 127.0.0.1 (origin: http://127.0.0.1:57840)
[2026/12/08 - 01:34:50] info: setting up new wisp v2 connection with id 6056801d
[2026/12/08 - 01:34:50] info: (6056801d) wisp connection closed
[2026/12/08 - 01:34:52] info: new connection on /wisp/ from 127.0.0.1 (origin: http://127.0.0.1:57840)
[2026/12/08 - 01:34:52] info: setting up new wisp v2 connection with id 264244be
[2026/12/08 - 01:34:52] info: (264244be) wisp connection closed
[2026/12/08 - 01:34:54] info: (16644aad) wisp connection closed
[2026/12/08 - 01:34:54] info: new connection on /wisp/ from 127.0.0.1 (origin: http://127.0.0.1:57840)
[2026/12/08 - 01:34:54] info: setting up new wisp v2 connection with id ddbb9a24
[2026/12/08 - 01:34:54] info: (ddbb9a24) wisp connection closed
[2026/12/08 - 01:34:55] info: new connection on /wisp/ from 127.0.0.1 (origin: http://127.0.0.1:57840)
[2026/12/08 - 01:34:55] info: setting up new wisp v2 connection with id dc50be8a
[2026/12/08 - 01:34:55] info: (dc50be8a) wisp connection closed
[2026/12/08 - 01:34:56] info: new connection on /wisp/ from 127.0.0.1 (origin: http://127.0.0.1:57840)
[2026/12/08 - 01:34:56] info: setting up new wisp v2 connection with id 037e5c8b
[2026/12/08 - 01:34:56] info: (037e5c8b) opening new TCP stream to example.com:443
[2026/12/08 - 01:34:59] info: new connection on /wisp/ from 127.0.0.1 (origin: http://127.0.0.1:57840)
[2026/12/08 - 01:34:59] info: setting up new wisp v2 connection with id cb580da3
[2026/12/08 - 01:34:59] info: (cb580da3) wisp connection closed
[2026/12/08 - 01:35:00] info: new connection on /wisp/ from 127.0.0.1 (origin: http://127.0.0.1:57840)
[2026/12/08 - 01:35:00] info: setting up new wisp v2 connection with id 9bba741e
[2026/12/08 - 01:35:00] info: (9bba741e) wisp connection closed
[2026/12/08 - 01:35:04] info: new connection on /wisp/ from 127.0.0.1 (origin: http://127.0.0.1:57840)
[2026/12/08 - 01:35:04] info: setting up new wisp v2 connection with id b8e8d6c4
[2026/12/08 - 01:35:04] info: (b8e8d6c4) wisp connection closed
[2026/12/08 - 01:35:05] info: (037e5c8b) wisp connection closed
[2026/12/08 - 01:35:05] info: new connection on /wisp/ from 127.0.0.1 (origin: http://127.0.0.1:57840)
[2026/12/08 - 01:35:05] info: setting up new wisp v2 connection with id 0035157f
[2026/12/08 - 01:35:05] info: (0035157f) wisp connection closed
[2026/12/08 - 01:35:05] info: new connection on /wisp/ from 127.0.0.1 (origin: http://127.0.0.1:57840)
[2026/12/08 - 01:35:05] info: setting up new wisp v2 connection with id 0291e704
[2026/12/08 - 01:35:05] info: (0291e704) wisp connection closed
[2026/12/08 - 01:35:06] info: new connection on /wisp/ from 127.0.0.1 (origin: http://127.0.0.1:57840)
[2026/12/08 - 01:35:06] info: setting up new wisp v2 connection with id df80fef9
[2026/12/08 - 01:35:06] info: (df80fef9) wisp connection closed
[2026/12/08 - 01:35:06] info: new connection on /wisp/ from 127.0.0.1 (origin: http://127.0.0.1:57840)
[2026/12/08 - 01:35:06] info: setting up new wisp v2 connection with id 3aff6650
[2026/12/08 - 01:35:06] info: (3aff6650) wisp connection closed
[2026/12/08 - 01:35:06] info: new connection on /wisp/ from 127.0.0.1 (origin: http://127.0.0.1:57840)
[2026/12/08 - 01:35:06] info: setting up new wisp v2 connection with id 53644a1c
[2026/12/08 - 01:35:06] info: (53644a1c) wisp connection closed
[2026/12/08 - 01:35:07] info: new connection on /wisp/ from 127.0.0.1 (origin: http://127.0.0.1:57840)
[2026/12/08 - 01:35:07] info: setting up new wisp v2 connection with id 7e7006d6
[2026/12/08 - 01:35:07] info: (7e7006d6) opening new TCP stream to example.com:443
[2026/12/08 - 01:35:09] info: (7e7006d6) wisp connection closed
[2026/12/08 - 01:35:10] info: new connection on /wisp/ from 127.0.0.1 (origin: http://127.0.0.1:57840)
[2026/12/08 - 01:35:10] info: setting up new wisp v2 connection with id f9d05771
[2026/12/08 - 01:35:10] info: (f9d05771) wisp connection closed
[2026/12/08 - 01:35:10] info: new connection on /wisp/ from 127.0.0.1 (origin: http://127.0.0.1:57840)
[2026/12/08 - 01:35:10] info: setting up new wisp v2 connection with id cf799cf3
[2026/12/08 - 01:35:10] info: (cf799cf3) wisp connection closed
[2026/12/08 - 01:35:11] info: new connection on /wisp/ from 127.0.0.1 (origin: http://127.0.0.1:57840)
[2026/12/08 - 01:35:11] info: setting up new wisp v2 connection with id 1381f83f
[2026/12/08 - 01:35:11] info: (1381f83f) opening new TCP stream to example.com:443
[2026/12/08 - 01:35:14] info: (1381f83f) wisp connection closed
[2026/12/08 - 01:35:15] info: (d75dfb92) wisp connection closed

```
