# Local WebRTC media host (no cloud account)

A self-hosted media host that implements the **`generic`** provider contract from
[`docs/STREAMING.md`](../../docs/STREAMING.md), so you can watch real video and
audio in [`/direct.html`](../../public/direct.html) and exercise input forwarding
without an AWS account or any third-party sign-up.

```
direct.html ──offer──▶ /api/stream/session ──offer──▶ this host: POST /offer
           ◀─answer──                      ◀─answer──             │
           ◀════════════ WebRTC media + generic-input channel ════▶ host page
```

The browser page is the media host because `RTCPeerConnection` and
`getDisplayMedia` only exist in a browser. `server.mjs` is a thin bridge: it
accepts the broker's offer, pushes it to the page over Server-Sent Events, and
returns whatever SDP answer the page hands back.

Nothing here touches the `gamelift` adapter. That path stays receive-only until
AWS's Web SDK bundle is integrated on purpose.

## Run it

Two terminals, from `cloud-gaming/`.

**1 — start the host** (plain `node`, no dependencies):

```sh
node examples/local-webrtc-host/server.mjs
```

It prints the URL to use and listens on `127.0.0.1:8787` by default:

```
host page   http://127.0.0.1:8787/
offer URL   http://127.0.0.1:8787/offer
```

Open the host page, choose a source, and press **Start capture**:

- **Test pattern** — synthetic 640×360 canvas plus a 440 Hz tone. No permission
  prompt, works headless, and the picture changes every frame so you can tell a
  live stream from a frozen one.
- **Screen or window** — real `getDisplayMedia` capture (the browser asks you to
  pick a surface; audio is included if the surface offers it).

**2 — point the shell at it** and start the shell:

```sh
STREAM_OFFER_URL=http://127.0.0.1:8787/offer npm start
```

(on Windows `cmd`, set `set STREAM_OFFER_URL=...` first; in PowerShell,
`$env:STREAM_OFFER_URL="http://127.0.0.1:8787/offer"`)

Then open the shell's `/direct.html`, pick **WebRTC endpoint (generic)**, and
press **Start stream**. The status pill goes `Negotiating` → `Connecting` →
`Live`, and the stats panel shows resolution, fps, bitrate, RTT and jitter.

`http` is accepted by the broker on loopback only — this example cannot be
reused as a plaintext endpoint on a remote host.

## Use it behind a deployed broker (Render, a VPS)

When the viewer is served from a deployed shell, that server cannot POST to this
machine: it is behind NAT, and the broker only accepts an `http` offer URL on
loopback. Point the bridge at the broker instead and it polls outward, which
needs no open port, no static IP, and no tunnel:

```sh
RELAY_URL=https://<your-service>.onrender.com \
RELAY_TOKEN=<the broker's STREAM_HOST_TOKEN> \
node examples/local-webrtc-host/server.mjs
```

The broker must have `STREAM_HOST_TOKEN` (the same value as `RELAY_TOKEN`) and
`STREAM_ACCESS_CODE` (what the viewer types) set, both 16+ characters. The
bridge logs `[relay] polling …`, and every relayed session prints a `[relay]`
line with the broker's status. Keep the host page at `http://127.0.0.1:8787/`:
`getDisplayMedia` needs a secure context, and loopback counts as one.

Local `POST /offer` keeps working at the same time, so both modes can run side
by side. Full deployment notes: [`docs/DEPLOY_RENDER.md`](../../docs/DEPLOY_RENDER.md).

## Test input forwarding

The viewer's offer carries an `RTCDataChannel` labelled `generic-input`, **only
for the `generic` provider** (only the offerer can add an `m=application`
section, so the answerer cannot create one). The host binds it with
`ondatachannel`:

- click the video stage once (it has `tabindex="0"`) so it holds focus,
- press keys, move the mouse, click, scroll.

Each event is logged in the host page's **Input from the viewer** panel, echoed
in the `server.mjs` terminal as `[input] {...}`, and kept in `window.__host.inputs`
for scripted checks. Payloads are the small JSON objects documented at the top of
`public/direct-input.js`; coordinates are fractions of the stage (`0..1`), so the
host does not care about resolution.

The channel carries JSON only. It is not a game-input protocol — it exists so
you can prove end-to-end forwarding works before wiring a real host.

## Automated check

With Playwright already installed for the repo:

```sh
node examples/local-webrtc-host/verify.mjs
```

It runs two scenarios. First it starts this host, starts the shell against it
(`STREAM_OFFER_URL`), drives a capture in the host tab, negotiates from a second
tab, and asserts that decoded frames arrive, that the `generic-input` channel
opens, and that a keypress and a pointer move reach the host. Then it starts a
second shell with **no** offer URL but with `STREAM_HOST_TOKEN` and
`STREAM_ACCESS_CODE`, restarts the bridge in `RELAY_URL` mode, and repeats the
media and input assertions through the relay — including that a viewer without
the access code is refused. 32 checks; all must pass.

## Configuration

| Variable | Default | Purpose |
| --- | --- | --- |
| `HOST_PORT` | `8787` | Port to listen on. |
| `HOST_BIND` | `127.0.0.1` | Interface. Keep it loopback unless you mean to expose it. |
| `HOST_TOKEN` | *(none)* | If set, `/offer` requires `Authorization: Bearer <token>`. Put the same value in `STREAM_OFFER_TOKEN`. |
| `HOST_ANSWER_TIMEOUT_MS` | `20000` | How long `POST /offer` waits for the page's answer. |
| `RELAY_URL` | *(none)* | Base URL of a deployed broker. Set it to poll `<RELAY_URL>/api/stream/host/offers`; must be `https`, or `http` on loopback. |
| `RELAY_TOKEN` | *(none)* | The broker's `STREAM_HOST_TOKEN`. Required with `RELAY_URL`. |
| `RELAY_POLL_MS` | `20000` | Long-poll window, clamped to 5–25 s (the broker caps at 25 s). |
| `HOST_ICE_SERVERS` | *(none)* | JSON `RTCIceServer` array for the local `/offer` path only; relay mode uses the broker's `STREAM_ICE_SERVERS`. |

## Routes

| Route | Purpose |
| --- | --- |
| `GET /` | The host/capture page. |
| `GET /events` | SSE stream of `{ id, offer, iceServers }` events to the page. |
| `POST /offer` | The `STREAM_OFFER_URL` target. Answers `{ sdp, sessionId }`. |
| `POST /answer` | Page → server: the SDP answer for an offer id. |
| `POST /input-log` | Page → server: received input, printed in the terminal. |
| `GET /healthz` | `{ ok, hostPages, busy }`. |

One offer at a time: a second concurrent offer gets `409`, a host that is not
connected gets `503`, and a page that does not answer in time gets `504`. Bodies
are capped at 256 KiB.

## Troubleshooting

| Symptom | Cause |
| --- | --- |
| `No host page is connected` | The host tab is not open, its SSE connection dropped, or you opened `direct.html` before the host page. |
| `The host page is still answering` | An earlier offer has not been answered yet; wait or press **Stop capture**. |
| `no capture is running` | You pressed **Start stream** before **Start capture** on the host page. |
| Video connects but is black | The capture was stopped, or a synthetic canvas is not being redrawn. |
| No input panel entries | The stage lost focus (click it), or the provider picker is on `gamelift`, which never gets the channel. |
| `[relay] the broker rejected RELAY_TOKEN` | `RELAY_TOKEN` differs from the broker's `STREAM_HOST_TOKEN`. |
| `[relay] the broker is not ready` | The broker is missing `STREAM_HOST_TOKEN` or `STREAM_ACCESS_CODE`, or is still cold-starting. |
| Viewer says `no direct-stream provider is configured` | Neither provider is set on the broker; for this mode both secrets must be present and 16+ characters. |

## Scope

This is a development example, not a product: it binds to loopback, holds one
session at a time, sends no authentication unless `HOST_TOKEN` is set, and its
input channel has no validation beyond JSON parsing. A real host (Wolf, neko,
Selkies, your own) needs its own signaling translation and its own input protocol
— this example only shows where that seam is and what the broker expects.
