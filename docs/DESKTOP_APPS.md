# Desktop apps: Studio, Dev Workspace and Windows apps

## Where desktop files are saved

`js/os-fs.mjs` decides storage from the account session:

- **Signed in** — files and folders are rows in `public.slipstream_desktop_files`
  (one row per path, owner-only RLS). Writes are debounced, flushed on
  `pagehide`, and restored on any device after sign-in. Files over 4 MB are
  kept in memory but skipped with a message instead of breaking the save.
- **Signed out** — the desktop lives in memory for the tab only. Files, folders
  and folders dropped onto the desktop disappear on reload; nothing is written
  to IndexedDB or the network. Older builds saved the desktop in IndexedDB
  (`abyss-os-fs`); that data is adopted into the account the first time the
  browser signs in.

Run `supabase-desktop-files.sql` once in the Supabase SQL editor before
relying on account storage. Personalization → **Files & storage** shows whether
files are being saved, has a **Save now** button, and links to sign-in.

The guest Welcome document and the status messages spell out the difference, so
nobody loses a file without being told it was temporary.

The "Windows desktop" layout (`stash_layout=os`) adds a code editor, a Node
workspace and a Windows-program launcher. Everything here is client-side; no
server code executes files for you.

## Studio (`js/os-apps.mjs`, app id `studio`)

Opens files from the desktop filesystem (IndexedDB, `js/os-fs.mjs`) in Monaco,
with a plain `<textarea>` fallback when the Monaco CDN is unreachable
(`cdn.jsdelivr.net/npm/monaco-editor@0.52.2`). The Files app routes
`.html/.css/.js/.mjs/.ts/.jsx/.tsx/.json/.md/.svg/.xml/.yml` to Studio, and the
context menu has **Open in Studio**.

- **Open / Save** read and write the current path; `Ctrl/Cmd+S` saves.
- **Run**, with target **Preview**, renders HTML, JS and CSS in a sandboxed
  iframe and forwards `console.*` and uncaught errors into the output panel.
- **Run**, with target **Code**, evaluates JSON (pretty-printed) or JavaScript in
  the app window. Markdown is shown as escaped source; there is no Markdown
  renderer bundled.
- **Dev workspace** opens `ide.html` (below).

## Dev Workspace (`ide.html`, `js/ide-webcontainer.mjs`)

Runs real `npm` and Node inside the tab using
[WebContainers](https://webcontainers.io). The API package is vendored at
`js/vendor/webcontainer-api/` (from `@webcontainer/api@1.6.4`); update it with
`npm i @webcontainer/api@latest` and re-copy its `dist/` folder.

WebContainers require a cross-origin isolated page:

```
Cross-Origin-Opener-Policy: same-origin
Cross-Origin-Embedder-Policy: require-corp
```

- `server.mjs` sends them for `/ide.html` only.
- `_headers` does the same on static hosts that support that file (Cloudflare
  Pages, Netlify, Surge).
- If the page is not isolated it explains the missing headers instead of
  booting a broken container.

Commercial use needs a StackBlitz API key. Put it in `ide.html`:

```html
<meta name="webcontainer-api-key" content="...">
```

or set `window.WEBCONTAINER_API_KEY` before the module loads. Keep the key out
of the repo if the deployment is public.

The workspace mounts a dependency-free Node server (`server.js` + `index.html`),
runs `npm install` and `npm start`, and shows the dev server in the preview pane
on port 3000. Its filesystem is in memory and resets on reload.

## Windows apps (`win32.html`, `js/win32-runner.mjs`)

A browser cannot execute a Windows `.exe`. The page embeds
[BoxedWine](https://github.com/danoon2/Boxedwine) (GPLv2), which emulates a
32-bit x86 PC and Wine in WebAssembly. No runtime is bundled here, because the
engine plus a Wine root is roughly 60 MB.

To enable it, place a BoxedWine web build in `win32/` with `win32/index.html` as
the entry point, keeping every file under 25 MiB if you deploy to Cloudflare
Pages. `win32.html` then embeds it and passes `?file=` / `?name=` through, so the
desktop's **Windows apps** app can hand over a dropped executable.

Limits: 16/32-bit programs only, no 64-bit binaries, no Direct3D, and much
slower than native. Until the runtime is present the page shows these setup
steps instead of a broken iframe.
