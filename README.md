# ABYSS

The *abyss* into proxies.

## LAYOUT

The repository is grouped by role so the root stays small:

- `static/` everything the browser loads — `index.html`, `sw.js`, each feature's
  JavaScript, CSS and JSON, plus the heavy asset folders (`games/`,
  `game-pictures/`, `media/`, `boxedwine/`, `win32/`, `img/`) and the proxy
  engine builds. The server and the Pages build both use this as the site root.
- `src/` Node server code: `server.mjs`, AI service, VM service, multiplayer,
  Wisp, the desktop sandbox, and the `desktops/` Tauri picker app.
- `config/` deployment inputs that take a path argument: Dockerfiles, Caddy and
  nginx configs, systemd unit, compose file, SQL setup files and the Rust server
  crate.
- `tests/` Node test suite (`npm test`).
- `tools/` build and maintenance scripts (`npm run build`).
- `docs/` design notes and UI references.

Three kinds of files must stay at the repository root because their tool reads
nothing else: `api/` and `functions/` (Vercel and Cloudflare Pages function
folders), and the deploy manifests `vercel.json`, `firebase.json`,
`wrangler.jsonc`, `render.yaml`, `app.yaml` and `wasmer.toml`. All of them serve
or ship `dist/`, which `npm run build` regenerates from `static/`.

Inside `static/`, each feature keeps its own folder:

- `chat/` community chat
- `ai/` assistant, detector, terminal, codespace
- `games/` catalog, arcade, Roblox and the game library
- `browser/` proxy engines, history and the Zen layout
- `os/` desktop, windows, filesystem and taskbar
- `vm/` cloud desktop, in-browser VM and Windows runtime
- `media/` movies and music
- `account/` profile, billing and account sync
- `ide/` WebContainer editor and its vendored API
- `shared/` startup, storage, preferences and shared styles
- `runtimes/` pluggable language runtimes (APK)
- `img/`, `apps/`, `links/`, `terminal/` and friends remain static assets

## CREDITS

- Void-wrld (owner)
- AI agent (helper)
