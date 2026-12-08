# Direct streaming (`/direct.html`)

The proxied path and the streaming path are different problems. Scramjet + Wisp
can load and rewrite a cloud title's web page, but they cannot carry its video:
`RTCPeerConnection` is a browser API, its media and data channels are not HTTP
requests, and the Wisp UDP extension only carries UDP for proxied application
traffic. That is why a GeForce NOW or now.gg page can sign in through the proxy
and still show no game.

`/direct.html` is the other path. It negotiates WebRTC from the page itself, so
media flows straight between the browser and the stream host. The server only
acts as a **signaling broker**: it takes the browser's SDP offer, hands it to a
provider it is configured for, and returns the SDP answer. Provider
credentials never leave the server.

```
browser  ──(offer)──▶  /api/stream/session  ──(signed offer)──▶  provider
         ◀─(answer)──                      ◀──(answer)──────────
         ◀════════════ WebRTC media, direct, no proxy ═══════════▶
```

## Configuration

Set these in the environment of `cloud-gaming/server.js`. Nothing is read from
the browser, and `/api/stream/providers` only ever reports which names are
missing (never their values).

| Variable | Provider | Purpose |
| --- | --- | --- |
| `GAMELIFT_STREAMS_STREAM_GROUP` | gamelift | Stream group ID or ARN that runs the session. |
| `GAMELIFT_STREAMS_APPLICATION` | gamelift | Application ID or ARN to stream. |
| `AWS_ACCESS_KEY_ID` | gamelift | Signing credential. |
| `AWS_SECRET_ACCESS_KEY` | gamelift | Signing credential. |
| `AWS_SESSION_TOKEN` | gamelift | Optional, for temporary credentials. |
| `AWS_REGION` | gamelift | Region or `AWS_DEFAULT_REGION`. |
| `GAMELIFT_STREAMS_LOCATION` | gamelift | Optional preferred streaming location (region code). |
| `GAMELIFT_STREAMS_ROLE_ARN` | gamelift | Optional IAM role assumed by the application. |
| `STREAM_OFFER_URL` | generic | HTTPS endpoint that accepts an SDP offer and returns an answer. |
| `STREAM_OFFER_TOKEN` | generic | Optional `Authorization: Bearer` token for that endpoint. |
| `STREAM_HOST_TOKEN` | host | Bearer token the host process presents on `/api/stream/host/offers` and `/api/stream/host/answer`. 16+ characters. |
| `STREAM_ACCESS_CODE` | host | Code every viewer must send as `x-stream-access-code` before a session starts. 16+ characters. |
| `STREAM_HOST_ANSWER_TIMEOUT_MS` | host | Optional; how long a viewer's offer waits for the host (default 25 s). |
| `STREAM_ICE_SERVERS` | all | JSON array of `RTCIceServer` objects. Unset means two public Google STUN servers; `[]` disables ICE servers. |

When several providers are configured the broker defaults to `gamelift`, then
`generic`, then `host`. A page can force one with the provider picker.

## Provider: Amazon GameLift Streams (`gamelift`)

Implemented. The broker signs `StartStreamSession` itself — no AWS SDK is
installed in this project.

- `POST /streamgroups/{Identifier}/streamsessions`, JSON body, response `201`.
  `Protocol` must be `"WebRTC"`. `ApplicationIdentifier` is required.
  `SignalRequest` is the client's WebRTC offer — the API describes it as an ICE
  offer string that is "typically a very long JSON string", so the broker sends
  `{"type":"offer","sdp":"…"}`. The answer comes back in `SignalResponse` as the
  same kind of JSON string; the broker accepts bare SDP too.
  <https://docs.aws.amazon.com/gameliftstreams/latest/apireference/API_StartStreamSession.html>
- Request path and signing data: API version `2018-05-10`, endpoint prefix and
  signing name `gameliftstreams`, protocol `rest-json`.
  <https://github.com/boto/botocore/blob/develop/botocore/data/gameliftstreams/2018-05-10/service-2.json>
- Host: `https://gameliftstreams.<region>.amazonaws.com`.
  <https://docs.aws.amazon.com/gameliftstreams/latest/developerguide/setting-up-web-sdk.html>
- SigV4 itself: <https://docs.aws.amazon.com/IAM/latest/UserGuide/create-signed-request.html>

Known limits of this integration:

- **Viewer only.** GameLift's input path is inside the official **Web SDK**
  (`generateSignalRequest`, `sendApplicationMessage`, 64 KB per data-channel
  message), which AWS ships as a downloadable bundle from the Getting Started
  page rather than an npm package, and whose API reference is versioned
  separately (v1.1.0). Shipping that bundle is a deliberate next step, not
  something to fake with a guessed data-channel protocol.
  <https://docs.aws.amazon.com/gameliftstreams/latest/developerguide/data-channels.html>
  <https://docs.aws.amazon.com/gameliftstreams>
- Sessions bill by duration to the AWS account that owns the stream group. The
  broker limits session creation per IP for that reason (6 per minute).
- `CreateStreamUrl` is an alternative for shareable links that need no SDK and
  no client integration; it is not wired up here.
  <https://docs.aws.amazon.com/gameliftstreams/latest/apireference/API_CreateStreamUrl.html>

## Provider: generic WebRTC endpoint (`generic`)

Implemented. Point `STREAM_OFFER_URL` at a small endpoint of your own that
bridges into whatever media host you run. Contract:

```http
POST /your/offer-endpoint
content-type: application/json
authorization: Bearer <STREAM_OFFER_TOKEN>   # only if set

{ "type": "offer", "sdp": "v=0\r\n…" }
```

Answer with one of:

```json
{ "sdp": "v=0\r\n…", "sessionId": "optional-label" }
{ "answer": { "type": "answer", "sdp": "v=0\r\n…" } }
```

Rules the broker enforces on this path: `https` only (`http` allowed on
loopback), no redirects, 25 s timeout, 128 KiB offer cap, 512 KiB answer cap.

This is the path for a self-hosted stack — Wolf/Moonshine, neko, Selkies, or a
PureWeb deployment you front yourself. Each of those has its **own** signaling
and input protocol; the shim you write decides how an offer maps onto it. The
shell does not guess those protocols.

## Provider: relay host (`host`)

Implemented. For a media host that has **no public address** — a home PC behind
NAT — where the broker cannot POST an offer. The host keeps a long-poll parked on
the broker and posts the answer back, so only outbound HTTPS is needed: no port
forward, no tunnel, no static IP.

```http
GET /api/stream/host/offers?wait=20000
authorization: Bearer <STREAM_HOST_TOKEN>
→ 200 { "id": "…", "sdp": "v=0…", "iceServers": [ … ] }   or 204 when idle

POST /api/stream/host/answer
content-type: application/json
{ "id": "…", "sdp": "v=0…" }        // or { "id": "…", "error": "reason" }
→ 204, or 409 if that offer expired
```

Both routes require the token and answer `401` without it (`503` when the server
has none configured). The viewer side is gated by `STREAM_ACCESS_CODE` on
`POST /api/stream/session`, which is why the provider needs both variables
before it reports itself as configured. One offer is in flight at a time; a
second viewer gets `409`.

`examples/local-webrtc-host/` runs the host half: set `RELAY_URL` to this server
and `RELAY_TOKEN` to `STREAM_HOST_TOKEN`. Deployment notes, including the Render
dashboard fields, are in `docs/DEPLOY_RENDER.md`.

The relay keeps state in memory. Run one instance, or an offer can be parked on
an instance where the host is not polling.

## Provider: PureWeb Reality (`pureweb`)

**Not implemented.** Verified from their docs and kept here so the next step
starts from facts rather than guesses:

- The client is built from `@pureweb/cra-template-pureweb-client`, configured
  with `client.json` containing `projectId` and `modelId` (optional `version`).
  <https://developer.pureweb.io/create-a-web-client/>
- The SDK is `@pureweb/platform-sdk`, and its streaming surface is
  `platform.connect()`, `queueLaunchRequest()`, `platform.getLatencyMeasurements()`,
  `resetLaunchRequest()` and `resetStreamer()`. Their release notes describe
  `getLatencyMeasurements()` shipping in **4.10.2**.
  <https://developer.pureweb.io/reality-platform-sdk-overview>
  <https://developer.pureweb.io/release-notes/>
- There is no documented public REST call for "create a session"; session launch
  goes through the SDK against your project. So the right integration is their
  React client (or their SDK in an unproxied page), not this broker.

## Providers with no public session API

- **NVIDIA GeForce NOW.** NVIDIA publishes a *Runtime SDK* for games running
  inside GFN (cloud detection, data channels back to the client) and a *Client
  SDK* gated behind the developer portal. Neither is a public
  "create a session for me" API, and the shipped desktop client's endpoints are
  reverse-engineered and undocumented.
  <https://developer.nvidia.com/industries/game-development/geforce-now>
  <https://github.com/NVIDIAGameWorks/GeForceNOW-SDK>
- **Boosteroid, now.gg, Xbox Cloud Gaming, Amazon Luna (consumer tiers).** No
  documented session-creation API is published for third-party clients. Treat
  them as unavailable until a partner agreement says otherwise; do not build
  against observed endpoints.

Driving a consumer service with an account you do not own, or with credentials
supplied for a person, is out of scope for this repository regardless of what
the network tab shows. The broker only talks to providers you configure.

## Security posture

- Secrets are server-side only. `/api/stream/providers` returns ids, names,
  `configured`, and missing env **names**. `/api/stream/session` returns the
  answer SDP, the session id, and the location — never a credential, never the
  provider's signing headers.
- Session creation is rate limited per IP (sliding 60 s window), because each
  session can cost money upstream.
- Offers are capped at 128 KiB, answers at 512 KiB, JSON bodies at 256 KiB.
- Upstream calls use `redirect: "error"` and a 25 s `AbortSignal.timeout`, so a
  provider cannot bounce the broker to another host or hang a request.
- Upstream error text is truncated before it reaches the client.
- `STREAM_OFFER_URL` must be `https` except on loopback.
- **The limiter is not authentication.** Anyone who can reach the port can start
  sessions up to 6/min and bill them to you. Put the shell behind auth or a
  network allowlist before exposing it, and remember `req.ip` is the socket
  address unless `trust proxy` is set deliberately.

## Verification

```sh
cd cloud-gaming
node --check src/sigv4.js
node --check src/stream-broker.js
node --check public/direct.js
npm run test:stream     # signer vectors + routes, no browser
npm run test:direct     # two-page WebRTC end-to-end, needs Chromium
npm test                # 67-check headless shell suite (Phase 7 covers this page)
```

Recorded results live in `cloud-gaming/STREAM_AUDIT.md`.

The suite pins the signer to AWS's published SigV4 `get-vanilla` vector
(`AKIDEXAMPLE` / `us-east-1` / service `service`, signature
`5fa00fa31553b73ebf1942676e86291e8372ff2a2260956d9b8aae1d763fbf31`) and
exercises the HTTP routes against a fake upstream.
