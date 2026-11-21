# Web Proxy Ecosystem & Frontends

Tardigrade integrates web proxy capabilities, supporting multiple proxy backends (Scramjet v1/v2, Sherpa, Ultraviolet) alongside Epoxy/BareMux transport layers and Wisp WebSockets. The broader ecosystem includes various frontends, desktop environments, and traditional proxies developed by the TitaniumNetwork community and independent projects.

## Overview of Supported Frontends & Ecosystem

- **Holy Unblocker (InvisiProxy LTS)**: One of the longest-running flagship frontends from the TitaniumNetwork community. Newer versions integrate Scramjet, Ultraviolet, and Rammerhead alongside built-in adblocking and tab stealth features.
- **Interstellar & Nebula**: Two of the most widely forked and hosted web proxy frontends. Both provide clean browser-like interfaces, customizable tab cloaks, and built-in app shortcuts.
- **Doge Unblocker & Shuttle**: Feature-rich frontends built primarily around Ultraviolet and Scramjet backends, frequently bundled with unblocked browser games and theme customization.
- **Alu & Terbium**: Lightweight, minimalist frontends designed for fast loading and clean navigation using TitaniumNetwork's backend stack.
- **WebOS & Desktop Environments**: Projects like AnuraOS and Hypertabs simulate a full desktop operating system or multi-tabbed browser inside a single webpage, allowing you to run proxied apps and Linux-style tools simultaneously.
- **Standalone Traditional Proxies**: Tools like CroxyProxy operate independently of the TitaniumNetwork ecosystem, using traditional server-side rendering to unblock video and social media sites.

## Integration in Tardigrade

Tardigrade provides built-in browser engine options (Scramjet v2, Scramjet v1, Sherpa, and Ultraviolet) switchable from the Browser toolbar. Requests are transported over Wisp WebSockets with Epoxy/BareMux fallbacks, allowing full web browsing capabilities directly within the app.

## Transport security

Every stream the browser proxies is carried inside a Wisp WebSocket, so the transport must be TLS:

- `js/proxy-runtime.js` refuses any `ws://` relay that is not on `localhost`/`127.0.0.1`/`::1`, including same-origin `/wisp` when the page itself is served over plain HTTP. A rejected endpoint is logged as `[Slipstream] Refusing an unencrypted Wisp endpoint`.
- `server-origins.mjs` rejects `ws://` in `WISP_URLS` for remote hosts, and `tools/build.mjs` already requires `wss://`.
- `serveGameProxy` fetches only `https://` game sources and rejects a source that redirects to plain HTTP.

## Why the Wisp handshake is never disguised client-side

Do not wrap `window.WebSocket` to add camouflage subprotocols or heartbeat bytes to a Wisp/Bare/Epoxy transport. Wisp v2 announces itself solely through the exact `wisp-v2` WebSocket subprotocol; offering an extra protocol makes the relay pick a different version than the client, and the Epoxy (Rust/WASM) core then fails on the first `INFO` packet (`0x05`) with `Wisp(InvalidPacketType(5))`. A raw `0x00` byte is not a valid Wisp frame either. Disguise the page instead (`js/tab-cloak.mjs`); leave transport frames untouched.

## Upstream (residential) proxy for selected hosts

The Wisp relay opens TCP streams from its own IP. Sites that score IP reputation (Google sign-in especially) reject datacenter ranges. The Node relay can carry chosen hostnames over a SOCKS5 or HTTP CONNECT upstream while everything else dials directly:

| Variable | Meaning |
| --- | --- |
| `UPSTREAM_PROXY_URL` | `socks5://user:pass@host:port` or `http://user:pass@host:port`. Comma-separate for a fallback list. Alias: `GOOGLE_UPSTREAM_PROXY`. |
| `UPSTREAM_PROXY_HOSTS` | Comma-separated suffixes; `example.com` matches the domain and its subdomains. Default: `google.com, googleapis.com, gstatic.com, googleusercontent.com, googlevideo.com, google-analytics.com, cloudmoonapp.com`. |
| `UPSTREAM_PROXY_ALL` | `1` sends every stream through the upstream. |
| `UPSTREAM_PROXY_TIMEOUT_MS` | Connect timeout, default `15000`. |

The dialer lives in `server/upstream-proxy.mjs` and is wired into `server.mjs`, `wisp-standalone.mjs` and `wisp-server/server.js`. It injects a `TCPSocket` into `wisp.routeRequest`, so non-matching hosts keep the stock socket and its private-IP filtering.

```sh
UPSTREAM_PROXY_URL=socks5://user:pass@residential.example:1080 \
UPSTREAM_PROXY_HOSTS=google.com,googleapis.com,cloudmoonapp.com \
npm start
```

This only affects a relay you run from this repository. The deployed Wasmer relay (`wss://abyss-cc.wasmer.app/`) runs the upstream `wasmer/wisp-server` package and ignores these variables; point `WISP_URL` at your own relay to use them.

## Google sign-in inside a proxied app

Structural limits to plan around:

- **TLS fingerprint.** With Wisp + Epoxy the TLS connection to the destination is made by Node's OpenSSL on the relay, not by Chrome. `Sec-CH-UA` and the real user agent are forwarded, but the ClientHello is Node's, and that is one of the signals Google uses for "This browser or app may not be secure". Matching Chrome requires a uTLS-style ClientHello on the relay, which Wisp-js does not implement.
- **WebRTC.** Epoxy carries HTTP and WebSocket streams; UDP is not tunnelled, so WebRTC media and data channels (voice/video in `web.cloudmoonapp.com`) will not work through the proxy. Ordinary WebSockets do work.
- **OAuth popups.** `js/proxy-popups.js` renders popups as proxied iframes and routes `window.open` through them, so the login page loads inside the proxy. `window.opener` still points at proxy windows, and `MessageEvent.origin` seen by the app is the proxy origin, so an app that checks the exact Google origin in its callback will not accept the message.
- **Cookies.** The engine stores cookies in its own jar and re-attaches them on proxied requests; Chrome's third-party cookie rules do not apply, but Google's own session checks do.

For first-party app auth, the supported route is a redirect flow handled by the app itself (the proxied navigation stays in the same tab). Popup-based `postMessage` callbacks need a dedicated relay bridge before they can work reliably.
