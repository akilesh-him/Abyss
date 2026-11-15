# Wisp endpoint check + fix plan

## Goal
Make the browser proxy connect to a working Wisp backend deterministically after the merge, and verify it end to end.

## Findings (static inspection)
- Proxy stack is intact after fast-forwarding `main` to `origin/main`: all `/healthz`-required assets exist (scramjet v1/v2, controller-v2, sherpa, baremux, epoxy, ultraviolet, `proxy-v2/sw.js`, `proxy-sherpa/sw.js`, `js/transport.mjs`), and every `server.mjs` import resolves (`vm-service.mjs`, `vm-ws-proxy.mjs`, `xcloud-provider.mjs`, `ai-*.mjs`, `provider-catalog.json`).
- Wisp is integrated in `server.mjs` upgrade handler: `/wisp` and `/wisp/` are routed to `wisp.routeRequest` (wisp-js 0.4.1), gated by `allowedOrigin`. `handleVMWebSocketUpgrade` runs first for the VM console.
- Browser endpoint selection is `ensureWisp()` in `js/proxy-runtime.js` over `wispCandidates()`:
  1. `window.SlipstreamProxyConfig.wispURL` from `js/proxy-config.js` = `wss://new_base-of-work.onrender.com/`
  2. same-origin `wss://<host>/wisp` (served by this app)
  3. hardcoded onrender fallbacks in `proxy-runtime.js`
- Problem: the primary onrender host returns HTTP 404 for `/`, `/wisp/`, `/healthz`; `base-of-work.onrender.com` returns 503 (Render asleep). The app still works via the same-origin `/wisp` fallback, but only after the dead candidates time out (~4s each), causing a slow/first-load stall.
- `dist/js/proxy-config.js` already uses `wispURL: ""` (same-origin). The root `js/proxy-config.js` used by the Render/Docker image was reverted by the merge to the dead onrender URL. Inconsistent.
- `.env` `WISP_URL=wss://wisp.mercurywork.shop/` is only consumed by `tools/build.mjs` to rewrite `dist/js/proxy-config.js`; it does not affect the root runtime config.
- `wisp-server/` (standalone, wisp-js ^0.5.1, port 8080) is not wired into `server.mjs` and is not used by the Render deployment.

## Decisions
- Default the runtime to same-origin `/wisp` (served by `server.mjs`) — no external dependency, works behind Caddy/Render.
- Keep `WISP_URL` as the build-time override for static/Vercel deployments that cannot run Wisp.

## Tasks (implementation-capable agent)
1. `js/proxy-config.js`: set `wispURL: ""` (empty ⇒ same-origin `/wisp`), matching `dist/js/proxy-config.js`.
2. `js/proxy-runtime.js` `wispCandidates()`: remove the three `new_base-of-work.onrender.com` / `base-of-work.onrender.com` fallbacks; keep optional configured URL + same-origin.
3. Leave `wisp-server/` and `server.mjs` Wisp routing unchanged.
4. (Optional) For static/Vercel: set build-time `WISP_URL` and run `npm run build` so `dist/js/proxy-config.js` points at a real Wisp backend.

## Validation
- `npm start` (PORT=5186), then `GET /healthz` ⇒ 200 `{"status":"ok","service":"slipstream"}`.
- `node --test tests/slipstream.test.mjs` (covers proxy runtime serving + private path/traversal denial).
- Browser: open Browser, load `https://example.com`; DevTools Network shows `/wisp` 101 Switching Protocols and the page renders, with no multi-second stall.
- Optional probe: connect a WebSocket client to `ws://127.0.0.1:5186/wisp` and confirm a binary handshake.

## Risks
- A fronting CDN/proxy that strips `Upgrade` headers will break `/wisp`; Caddy/Render/Azion preserve upgrades.
- Behind oauth2-proxy, `/wisp` requires an authenticated session (expected per docs).

## Out of scope
- VM console fix (separate task).
- Rebuilding `dist/` for Vercel.