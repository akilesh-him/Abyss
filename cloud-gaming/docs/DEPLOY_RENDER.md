# Deploying to Render with a PC as the capture host

The viewer shell and the screen capture have different requirements, and that
decides the shape of the deployment: Render can serve the page and the signaling
broker, but it cannot capture a screen. The capture stays on the PC, in a
browser tab, and the video never passes through Render at all.

```
  phone / laptop                     Render (one web service)              Windows PC
  ─────────────                      ────────────────────────              ──────────
  /direct.html ──POST /api/stream/session──▶ broker ──┐
               ◀──────────── answer ─────────────────┘ (offer parked)
                                          ▲   │
                     GET /host/offers ◀───┘   └───▶ host bridge ──SSE──▶ host page
                     POST /host/answer             (server.mjs)          (getDisplayMedia)
               ◀═══════════════ WebRTC media, peer to peer ═══════════════▶
```

## Why one service, not two

Everything the viewer needs is in one process and one directory:

- `public/` is static, served by `server.js`.
- `/api/stream/*` is in the same Express app (`src/stream-broker.js`).
- The relay state (`src/stream-relay.js`) is in memory in that same process, and
  the viewer's offer must land on the instance where the host is polling.

A second Render service would add a private-network hop between the viewer and
the broker without removing work from the first, and the viewer could no longer
fetch the broker at a same-origin path. Deploy **one** web service with
**root directory `cloud-gaming`**. The free plan is enough because there is no
database, no disk, and no server-side media.

Do not reuse the repository's root `render.yaml`: it configures the separate
Abyss app (`config/Dockerfile`, `PUBLIC_DOMAIN`, OAuth variables) and would
build the wrong thing for this service.

## Render dashboard settings

Render's docs for a Node web service: it must bind `0.0.0.0`, it receives `PORT`
(default `10000`), and a free instance sleeps after 15 minutes without inbound
traffic — <https://render.com/docs/web-services>,
<https://render.com/docs/environment-variables>, <https://render.com/docs/free>.

| Field | Value |
| --- | --- |
| Language / runtime | Node |
| Root Directory | `cloud-gaming` |
| Build Command | `npm ci` |
| Start Command | `npm start` |
| Health Check Path | `/healthz` |
| Instance type | Free |
| Auto-Deploy | On commit (your choice) |
| Environment variables | see below |

`npm ci` uses the committed `package-lock.json`. Node 20.9+ is required by
`package.json` (`engines`) because `server.js` uses `import.meta.resolve`; if
Render picks an older runtime, set `NODE_VERSION` (for example `22`).

`server.js` already listens on `process.env.PORT` and defaults to `0.0.0.0`, so
no start-command flags are needed. `npm start` runs `node server.js` from
`cloud-gaming/`, which is also exactly how it runs locally.

## Environment variables

Set these in **Environment → Environment Variables**. Generate the two secrets
locally with `node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"`
and paste them in — nothing here needs to be committed, and the app never
returns either value to a browser.

| Variable | Required | Set on | Used by |
| --- | --- | --- | --- |
| `STREAM_ACCESS_CODE` | yes, for this deployment | Render | `src/stream-broker.js` — compared against the `x-stream-access-code` header on every `POST /api/stream/session`. The viewer asks for it once per tab and keeps it in `sessionStorage`; it is not in the bundle. |
| `STREAM_HOST_TOKEN` | yes, for this deployment | Render **and** the PC | `src/stream-broker.js` — bearer token on `GET /api/stream/host/offers` and `POST /api/stream/host/answer`. The PC bridge sends it as `RELAY_TOKEN`. |
| `STREAM_ICE_SERVERS` | no | Render | `src/stream-broker.js` — JSON array of `RTCIceServer` objects, returned to the viewer and forwarded to the host. Defaults to two public Google STUN servers. |
| `STREAM_HOST_ANSWER_TIMEOUT_MS` | no | Render | How long the broker waits for the host's answer (default 25 s). |
| `WISP_DISABLED` | recommended | Render | Set to `1` to turn off the `/wisp/` TCP/UDP tunnel. It is an open proxy for whatever can reach the URL. The direct-stream page does not use it. |
| `WISP_URL` / `WISP_URLS` | no | Render | Relays the shell offers as **Default** via `GET /api/wisp` (`WISP_URL` first, then the comma-separated `WISP_URLS`). Leave the settings field blank to use them; a URL typed into Settings overrides it. |
| `PORT` | no | Render (automatic) | Listen port; default `10000` on Render, `3000` locally. |
| `BIND_HOST` / `HOST` | no | — | Interface to bind. Leave unset: the default `0.0.0.0` is what Render needs. |

Leave `STREAM_OFFER_URL` unset on Render — see "Why the offer URL is not used"
below. `TRUST_PROXY` is optional; on Render it is inferred from `RENDER=true` so
`req.ip` is the viewer's address and the per-IP session limit stays per viewer.

Both secrets must be at least 16 characters. Anything shorter is treated as
unset, reported in the viewer log, and the `host` provider stays disabled —
that is deliberate: an open relay would let anyone who finds the URL watch the
host's screen.

## First run

1. Deploy, then copy the service URL (`https://<name>.onrender.com`). It is also
   in the deploy log, which prints `Direct stream page: …` from
   `RENDER_EXTERNAL_URL`.
2. On the PC, with the capture bridge cloned and `npm install` run once in
   `cloud-gaming/`:

   ```sh
   cd cloud-gaming
   RELAY_URL=https://<name>.onrender.com \
   RELAY_TOKEN=<the STREAM_HOST_TOKEN value> \
   node examples/local-webrtc-host/server.mjs
   ```

   It prints `[relay] polling https://<name>.onrender.com/api/stream/host/offers`.
   Nothing needs an open port, a static IP, or a tunnel.
3. Open `http://127.0.0.1:8787/` on the PC, pick **Screen or window**, press
   **Start capture**, and leave the tab open. (Keep the tab visible or the
   browser may throttle it; screen capture itself keeps running.)
4. On the viewer, open `https://<name>.onrender.com/direct.html`, pick
   **Self-hosted host (relay)**, enter the access code, and press **Start
   stream**. Click the stage once so keyboard and mouse input have focus.

The first request after a sleep takes about a minute while the free instance
starts. While the bridge is running its long-poll keeps the instance awake, so
the delay only appears after the PC stops the bridge.

## Why the offer URL is not used

`STREAM_OFFER_URL` has the broker POST the offer to the host
(`src/stream-broker.js`). That works only when the host has a reachable HTTPS
endpoint, and the broker rejects plain `http` off loopback on purpose. A PC
behind NAT has neither, so the `host` provider reverses the direction: the PC
calls the broker, not the other way round. Both paths still exist and the local
`STREAM_OFFER_URL=http://127.0.0.1:8787/offer` setup is unchanged.

## Checks to run

Locally, before or after changing anything:

```sh
cd cloud-gaming
node --check server.js
node --test tests/stream-broker.test.mjs      # broker + relay + auth + ICE, 29 tests
node examples/local-webrtc-host/verify.mjs    # 32 checks, both signaling shapes, real media
npm test                                      # existing shell smoke suite
```

After deploying (all of these are read-only):

```sh
curl -s https://<name>.onrender.com/healthz
# {"ok":true,"wisp":null,...}   wisp is null only if WISP_DISABLED=1

curl -s https://<name>.onrender.com/api/stream/providers
# providers[host].configured must be true,
# accessCodeRequired true, and no secret in the body

curl -s -o /dev/null -w '%{http_code}\n' \
  -X POST https://<name>.onrender.com/api/stream/session \
  -H 'content-type: application/json' -d '{"type":"offer","sdp":"v=0"}'
# 401 — an unauthenticated viewer is refused
```

Then the manual pass: start the bridge, start a capture, open `/direct.html` on
a phone on mobile data (not the PC's Wi-Fi), and confirm `Live`, moving video,
and working input. If that works on mobile data and on the PC's LAN, both a
srflx and a host-candidate path are proven.

## Limitations

- **STUN is not a relay.** The default STUN servers only help the two browsers
  discover their public addresses. On symmetric NAT, carrier-grade NAT, or a
  network that blocks UDP, no direct path exists and the connection fails after
  ICE. That case needs TURN, which this repo does not include and does not
  invent credentials for: run your own TURN server (coturn) and put it in
  `STREAM_ICE_SERVERS`, e.g.
  `[{"urls":"stun:stun.l.google.com:19302"},{"urls":"turn:turn.example.com:3478","username":"…","credential":"…"}]`.
  TURN credentials are necessarily visible to the viewer — WebRTC requires it —
  so use short-lived credentials if you expose TURN.
- **One viewer at a time.** A single capture host answers one offer at a time;
  a second viewer gets `409` until the first stops. Multiple simultaneous
  viewers need an SFU, not this relay.
- **Relay state is per process.** A redeploy, restart, or free-tier sleep drops
  parked offers and in-flight sessions; the host bridge reconnects on its own
  and the viewer retries. Do not scale this service past one instance.
- **The Wisp relay is public unless disabled.** It is a general TCP/UDP tunnel;
  set `WISP_DISABLED=1` on a public deployment that only needs `/direct.html`.
- **No control of the PC from outside this flow.** The relay only carries SDP.
  It does not expose a shell, files, or a tunnel to the PC.
- **Input forwarding is the example's own protocol.** `generic-input` is defined
  by `examples/local-webrtc-host`. Injecting those events into the Windows
  desktop (rather than logging them) is not implemented here and would need a
  local agent. GameLift's separate input path is untouched.
- **Free-plan cold starts** are visible to the first viewer after idle.
- `getDisplayMedia` needs a secure context, so the capture page must stay on
  `http://127.0.0.1` (or `localhost`). Render should not serve it.
