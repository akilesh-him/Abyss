# Tardigrade Full-Screen Cloud Desktop — Architecture & Operations

## 1. What visitors get

`https://tardigrade-fr3.surge.sh/#vm` (also on all 45 surge mirrors) opens a
**full-viewport machine** — no site chrome, no scrollbars, no panels:

| Layer | What it is |
|-------|-----------|
| **Primary** | The real xCloud VM desktop (XFCE "Xcloud OS 8"), streamed from the platform's own TLS console over `wss://xcloud.inknetworks.site/vm/<code>/api/websockets`. |
| **Fallback** | The bundled v86 emulator boots Damn Small Linux entirely in the visitor's tab (`vm/dsl.iso`, ~51 MB — the Pages build ships it as `dsl.iso.partN` parts under the 25 MiB asset limit) — a Fluxbox desktop with windows, a mouse pointer and apps, scaled to fill the viewport. |

The fallback engages automatically when the remote machine is unreachable, so
the view is **never empty**.

### Full-screen rules applied
```css
#v-vm { position: fixed; inset: 0; width: 100vw; height: 100vh;
        margin: 0; padding: 0; overflow: hidden; }
body.vm-desktop-active { overflow: hidden !important; }   /* topbar + taskbar hidden */
```
Verified at 1440×900 and 390×844: view box == viewport, `documentElement.scrollHeight == innerHeight` (no scrolling).

## 2. Server-resource audit (xCloud VM)

Audited through the xCloud API (`XCLOUD_API_BASE=https://xcloud.inknetworks.site`):

| Item | Value |
|------|-------|
| VM | `vm-free-53cbea54` (id `3fe03c1c…577a49`) |
| Console | `https://xcloud.inknetworks.site/vm/dJ8j3El6zdY/` |
| Tier | Free, GPU enabled |
| IPv6 | `2001:19f0:5c00:3d52:d0c:894:32e0:d4d5` |
| Limits | 60-min sessions, auto-stop after 5 min idle, VM limit 2 |
| **Host load** | **CPU 98%, Memory 75.2%**, 7 VMs running |

### Architecture decision: single desktop, NOT per-user containers
The host is critically loaded, so disposable `lscr.io/linuxserver/webtop`
containers per visitor were rejected — they would collapse the host. The chosen
design is one shared XFCE desktop, reached through the platform's existing
TLS-terminated console.

## 3. Security posture (verified)

| Check | Result |
|-------|--------|
| VM port 5901 (VNC) from the internet | **Refused** — not exposed |
| VM port 6901 (websockify) from the internet | **Refused** — not exposed |
| SSH | publickey-only, no password auth (good) |
| Desktop transport | `wss://` via the platform console, valid TLS cert |

The raw VNC port never reaches the browser. `nginx-vm-desktop.conf` and
`vm-desktop.service` in this repo are the *optional* direct-noVNC path — they
are **not** required for the shipped feature and should stay unused unless you
deliberately publish that path.

## 4. Code changes

| File | Change |
|------|--------|
| `index.html` | New `#v-vm` view (stage + iframe + v86 host + overlay + auto-hiding control bar), `Cloud Desktop` nav link, CSS + module script tags. |
| `vm/vm-desktop.mjs` | **New.** View controller: resolves the desktop, boots the VM if idle, drives the iframe, falls back to the in-browser Linux, tears down on navigate away. |
| `vm/vm-desktop.css` | **New.** Full-viewport layout, overlay, control bar, v86 scaling. |
| `vm/inbrowser-vm.mjs` | Refactored into a controlled `window.SlipstreamInBrowserVM` API (no auto-boot); boots the graphical `vm/dsl.iso` desktop (canvas mode, 256 MiB RAM, auto-Enter past the isolinux prompt). |
| `shared/app.js` | Route `#vm` → `v-vm`; nav mapping; `vm` allowed in the games/proxy layouts. |
| `server.mjs` | New `GET /api/vms/desktop`; static allowlist now serves `/vm/*` and `vm-desktop.html`. |
| `vm-service.mjs` | New `ensureDesktopVM()` — picks the VM, starts it when idle, polls until running. |
| `xcloud-provider.mjs` | `normalizeVM()` now exposes `connectCode` + `consoleUrl`. |
| `tools/build.mjs` | Copies `vm/` and `vm-desktop.html` into `dist/`; splits the 51 MB `vm/dsl.iso` into `dsl.iso.partN` parts for the 25 MiB Pages asset limit. |
| `Dockerfile` | Copies `vm/` and `vm-desktop.html` into the image. |

## 5. Deployment status

| Target | Status |
|--------|--------|
| GitHub `main` | Pushed — `40f6d0e` |
| 45 surge mirrors | ✅ all 45 serving `/vm/vm-desktop.css` |
| `tardigrade-fr3.surge.sh` (CNAME) | ✅ published (949 files) |
| Render (`base-of-work.onrender.com`) | ⚠️ **suspended by user** (`x-render-routing: suspend-by-user`) |

### ⚠️ Action required: resume the Render service
Render is returning `503` because the service was **manually suspended**, which
also breaks `https://slipstream-fr.duckdns.org` (TLS handshake fails against
the suspended origin).

Resume it in the Render dashboard → your service → **Resume**. It will pick up
the pushed commit automatically (Dockerfile builds on the Render plan).

**Effect of resuming:** the site gains the `/api/vms/desktop` backend, so
visitors get the **real xCloud VM desktop** (primary path) instead of the
in-browser Linux fallback. Until then, visitors still get a working full-screen
Linux via the fallback — which is why the static deployment is safe to serve now.

## 6. Managing / restarting

```bash
# xCloud VM power (also done automatically by the site when a visitor arrives)
curl -H "X-API-Key: $XCLOUD_API_KEY" \
     -X POST https://xcloud.inknetworks.site/api/vm/start/3fe03c1ca901d0abc96ccf05012b23d6971c4eaa408d00ceea4726e882577a49

# Render service
#   Render dashboard -> service -> Resume / Redeploy

# Static mirrors: push to main triggers .github/workflows/deploy-surge-mirrors.yml
git push origin main
# The CNAME domain is NOT in the CI list — deploy it manually:
npx surge@0.24.6 ./dist tardigrade-fr3.surge.sh
```

## 7. Choosing which VM is shown

An account can hold more than one machine. The site auto-selects in this order:

1. `DESKTOP_VM_ID` / `DESKTOP_CONNECT_CODE` if set (a VM id or connect code),
2. an explicitly **linked** VM (`is_linked`),
3. a running VM.

To pin the machine explicitly, add to the Render service environment:
```
DESKTOP_CONNECT_CODE=dJ8j3El6zdY
```

## 8. Known issues

- `tests/frontend-lifecycle.test.mjs` fails on a pre-existing assertion about
  `account/profile.js` (`id="settings-profile-name"`). **Not caused by this work** —
  `account/profile.js` is untouched. The stale live deployment's
  `renderSettingsProfile is not defined` console error is now gone after the
  rebuild.
- The Render service must be resumed before the primary (real VM) path is used.
