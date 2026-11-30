# Desktop apps: Studio, Dev Workspace and Windows apps

## Where desktop files are saved

`os/os-fs.mjs` decides storage from the account session:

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

## Studio (`os/os-apps.mjs`, app id `studio`)

Opens files from the desktop filesystem (IndexedDB, `os/os-fs.mjs`) in Monaco,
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

## Dev Workspace (`ide.html`, `ide/ide-webcontainer.mjs`)

Runs real `npm` and Node inside the tab using
[WebContainers](https://webcontainers.io). The API package is vendored at
`ide/vendor/webcontainer-api/` (from `@webcontainer/api@1.6.4`); update it with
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

## Windows apps (`win32.html`, `vm/win32-runner.mjs`, `win32/`)

A browser cannot execute a Windows `.exe`, so the desktop ships
[BoxedWine](https://github.com/danoon2/Boxedwine) (GPLv2, license text in
`win32/LICENSE-boxedwine.txt`), which emulates a 32-bit x86 PC and Wine in
WebAssembly.

Layout of the vendored build:

- `win32/index.html` — the runtime page. It loads the engine, waits for the
  Wine filesystem, takes a dropped/picked `.exe` (or a `.zip` holding one) and
  launches it.
- `win32/boxedwine.{js,wasm}`, `boxedwine-shell.js`, `browserfs.boxedwine.js`,
  `jszip.min.js`, `boxedwine.css` — the BoxedWine web build (~2.6 MB).
- `boxedwine/fs/fullWine1.7.55-v8.zip` — the Wine 1.7.55 filesystem (~48 MB).
  It is read with HTTP range requests, so a session only downloads the parts it
  touches; the on-demand reader in this build asks for exactly
  `/boxedwine/fs/<name>.zip`, which is why the zip lives there and not under
  `win32/`.
- `win32/apps/wine1.7.55-v8-min-online.zip` — the pre-built `~/.wine` overlay
  (~9 MB), which saves Wine from bootstrapping its prefix.

Both hosts that serve this app must answer `Range` requests (the Node server in
`server.mjs` does; Firebase Hosting does too). `win32.html` is only a doorway:
it checks that the runtime exists and forwards `?file=` / `?handoff=` to
`win32/index.html`.

One host quirk is handled in `win32/index.html`: Firebase Hosting gzips the Wine
zip, so its `HEAD` advertises the compressed size while ranges still slice the
raw file. The page measures the real size from a range response's
`Content-Range` and answers the engine's `HEAD` with it, which keeps streaming
working; `?stream=0` forces the plain 48 MB download instead.

The desktop's **Windows apps** app hands a picked file over through IndexedDB
(`abyss-win32` / `handoff`) because a `File` cannot travel in a URL, then opens
the runtime, which launches the first executable it finds — including inside a
zip.

Limits: 16/32-bit programs only, no 64-bit binaries, no Direct3D, and far
slower than native.

To refresh the vendored build, copy a new BoxedWine `emscripten` output into
`win32/` and keep the Wine zips at the paths above.
