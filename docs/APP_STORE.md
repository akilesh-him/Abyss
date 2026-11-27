# App Store, widgets, themes and proxied apps

The App Store is a normal Abyss desktop app (`OSApps.open("store")`) backed by
`static/os/os-store.mjs`. Installed packages are stored in the browser, register
with the existing `os-apps.mjs` registry, and appear in the desktop icon grid,
Start menu, Start-menu search, widget layer, and Personalization theme picker.

## Package manifest

Catalogs and sideloaded packages use one versioned manifest shape. The starter
catalog lives at `static/store/catalog.json`.

```json
{
  "id": "dev.example.wikipedia",
  "name": "Wikipedia Reader",
  "version": "1.0.0",
  "summary": "The free encyclopedia.",
  "description": "A longer description shown in the store.",
  "author": "Example developer",
  "homepage": "https://example.com/",
  "tags": ["reading", "reference"],
  "category": "Apps",
  "screenshots": ["https://example.com/shot.png"],
  "icon": "🌐",
  "type": "app",
  "entry": "https://en.m.wikipedia.org/wiki/Main_Page",
  "launchMode": "proxy-iframe",
  "proxyOptions": {
    "rewriteLinks": true,
    "injectSdk": true,
    "customUserAgent": null
  },
  "window": {
    "width": 1020,
    "height": 700,
    "minWidth": 340,
    "minHeight": 220,
    "resizable": true,
    "maximizable": true,
    "frameless": false,
    "background": "#f8f8f8"
  },
  "permissions": ["notifications", "storage"]
}
```

- `type`: `app`, `widget`, `theme` or `shortcut`.
- `entry`: HTTP(S) URL or local asset path. Themes may instead use
  `theme.variables` and, optionally, a stylesheet `entry`.
- `launchMode`: `proxy-iframe` (external default), `direct-iframe` (same-origin
  or explicitly embeddable), or `popup`.
- `widget`: `{ defaultX, defaultY, width, height, transparent, clickThrough }`.
- `theme`: `{ variables: { "--accent": "#34d399" }, wallpaper, chrome }`.
  Only validated custom properties are accepted.
- `permissions`: `notifications`, `storage`, `clipboard`, `p2p`, `chat`,
  `media`, `fullscreen`.
- `id` must be a lowercase package id (dots, dashes, underscores and colons are
  allowed). User-created URL apps get an id under `user.`.

## Proxy

External URLs are routed through `/api/app-proxy` by default. The resolver in
`static/os/os-app-runtime.mjs` chooses this automatically and also supports a
custom endpoint saved in `localStorage` under `abyss_app_proxy_base`.

The default path form is:

```text
/api/app-proxy/<base64url(origin)>/<path>?<query>
```

Relative URLs resolve under the encoded-origin path, so multi-page navigation
and relative assets continue through the proxy. The query form
`/api/app-proxy?url=<encoded>` is also accepted for custom/standalone proxies.

Implementation files:

- `src/app-proxy-core.mjs` — runtime-neutral target validation, SSRF checks,
  header stripping, HTML/CSS rewriting, redirect rewriting, and response proxy.
- `src/app-proxy.mjs` — Node handler with DNS validation of every resolved
  address and request-body limits.
- `functions/api/app-proxy/[[path]].js` — Cloudflare Pages function using the
  same core.
- `api/app-proxy.mjs` — Vercel adapter.

Security behavior:

- HTTP(S) only; embedded credentials and non-standard ports are rejected.
- Literal loopback, private, link-local, CGNAT, benchmark and metadata hosts are
  blocked. Node additionally resolves DNS before fetching and rejects any
  private address (including a rebinding answer).
- `X-Frame-Options`, both CSP headers, CORP/COOP/COEP, `Set-Cookie` and
  problematic content headers are removed.
- Redirects are returned with a rewritten `Location`.
- HTML attributes, CSS `url()`/`@import`, inline styles and `<style>` blocks are
  rewritten. A small fetch/XHR/attribute shim covers relative runtime URLs.
- The injected SDK and app iframe are sandboxed without `allow-same-origin` for
  proxied content, so a proxied page cannot read the host document or another
  app's storage. SDK storage is namespaced by manifest id.

## Runtime and SDK

- `static/os/os-app-runtime.mjs` normalizes manifests, resolves proxy URLs, and
  mounts windows with Recovery controls: **Reload via Proxy**, **Switch to
  Direct Iframe**, and **Open in Companion Window**.
- `static/os/os-widgets.mjs` renders the desktop widget layer with drag, lock,
  pin/unpin, persisted positions and teardown.
- `static/os/os-themes.mjs` applies only scoped custom properties, persists the
  active theme, and exposes a Default reset. Personalization includes the theme
  picker.
- `static/os/os-sdk.js` is the app-facing SDK.
- `static/os/os-sdk-host.mjs` is the source/origin-checked host bridge.

Apps can include the SDK themselves or rely on the proxy injection:

```html
<script src="/os/os-sdk.js"></script>
<script>
  await OSSDK.ready();
  await OSSDK.storage.set("draft", "hello");
  await OSSDK.notify({ title: "Saved", body: "Your draft is safe." });
</script>
```

Available APIs: `ready`, `setTitle`, `resize`, `minimize`, `maximize`, `close`,
`notify`, `storage.get/set/remove/keys`, `theme.get/refresh/onChange`,
`p2p.send/room`, `chat.presence/send`, `media.status`, `clipboard.writeText`,
`fullscreen.enter`, and `on`.

## Verification

1. Open the desktop and launch **App Store** from the desktop icon or Start
   menu. Install **World Clock** and confirm the widget appears, drags, locks,
   and survives a reload.
2. Install **Aurora Glass**, open Personalization, apply it, then use **Reset**
   or **Default** and confirm the original accent returns.
3. Open **Add URL app**, use a site that normally blocks framing (for example
   `https://en.m.wikipedia.org/wiki/Main_Page`), install it, and confirm the
   window loads through `/api/app-proxy`. Use **Switch to Direct Iframe** to see
   the recovery fallback when the site refuses.
4. Use **Developer** to load a manifest URL, paste raw JSON, or choose a local
   `manifest.json`. Install an app, widget and theme in turn.
5. Use **Export** and re-import the JSON through **Import**. Confirm installed
   entries and their desktop/Start-menu icons return.
6. Run:

```bash
node --check src/app-proxy-core.mjs
node --check src/app-proxy.mjs
node --check static/os/os-store.mjs
node --test tests/app-store.test.mjs
npm run build
```

## Security limits

The proxy is an anonymous, read-through HTTP proxy with no cookie jar. Pages
that require third-party login, service workers, or strict origin isolation may
not work through it; use direct iframe or the companion window for those.
The Pages proxy cannot perform server-side DNS lookups, so it blocks literal
private hosts and known local names but relies on the platform's fetch egress
for DNS. The Node deployment performs the full DNS check.
