# APK runtime

Client-side `.apk` support for the Windows desktop layout, living in
`js/runtimes/apk/`.

## Phase 1 — what this repo actually has

The task brief assumed a working `.exe` launcher, a virtual file system and an
"ALASIS" window manager to copy. None of those exist. What does exist:

| Assumed | Reality |
| --- | --- |
| `.exe` registration/launch | No PE loader, no Wine/box86, no executable handler. Every `.exe` hit in the repo is a game title (`Sonic.EXE`), a thumbnail URL, `process.execPath` inside a bundled dependency, or `powershell.exe` in `local-terminal-server.mjs`. |
| Virtual file system | No file explorer and no VFS. `js/app-env.js` wraps `localStorage`/`indexedDB` as a fallback-safe key/value store; uploads only exist for wallpapers (`#custom-wallpaper-file-input`), AI attachments, chat media and the terminal. |
| ALASIS window manager | The window manager is `js/os-windows.mjs` — `window.OSWindows.open(id, title, viewId)` moves an existing `<section class="view">` into `.os-window-body`. Views are declared in `index.html`; there is no app registry. |
| A Dalvik/JVM option already present | Nothing. No `jszip`, no CheerpJ, no Dalvik interpreter, no Android framework. Only `@mercuryworkshop/*` proxy packages. `js/inbrowser-vm.mjs` boots an **x86 Linux** image with v86 (`/vm/libv86.js`); it is not an Android runtime. |

Consequences:

- There is nothing to mirror, so `.apk` support is built from scratch.
- Since there is no file explorer, `.apk` files are registered through a file
  picker plus drag-and-drop onto the desktop, after which the APK opens in a
  normal `OSWindows` window.

## Layout

```
js/runtimes/apk/
  index.mjs      orchestrator: pick/drop -> window -> status, registers the UI
  zip.mjs        zero-dependency ZIP central-directory reader + inflate
  axml.mjs       binary AndroidManifest.xml (AXML) parser
  apk-icon.mjs   launcher icon selection from res/**
  dex.mjs        classes.dex header/class inspection + native-lib detection
  ui-shim.mjs    android.app/view/widget shim mapped to DOM + canvas
  apk.css        window styling, injected by index.mjs
tests/apk-runtime.test.mjs
```

## Runtime status

`zip.mjs`, `axml.mjs` and `apk-icon.mjs` fully unpack and identify an APK:
package name, version, launcher activity, permissions, min SDK, icon.

`dex.mjs` reads the `classes.dex` header and class table, and the archive is
scanned for `lib/<abi>/*.so`.

Dalvik execution is **not** included. A browser needs a real runtime for
`.dex`:

- CheerpJ is a Java SE JVM and cannot load Dalvik bytecode or the Android
  framework, so it is not a drop-in.
- A JS Dalvik interpreter is a research project, not a module.
- Real execution paths are a server-side Android container (Waydroid/Anbox
  streamed over WebRTC/noVNC) or an Android-x86 image inside v86.

`ui-shim.mjs` implements the framework surface an engine would drive
(`Activity`, `View`, `TextView`, `Button`, `LinearLayout`, `Canvas`, `Log`,
`Toast`, lifecycle, click listeners, per-package storage). `index.mjs` reports
the missing engine in the window instead of pretending to run the app, and
native libraries are logged as unsupported.
