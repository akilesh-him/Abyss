# APK runtime

Client-side `.apk` support for the Windows desktop layout, living in
`runtimes/apk/`.

## Phase 1 — what this repo actually has

The task brief assumed a working `.exe` launcher, a virtual file system and an
"ALASIS" window manager to copy. None of those exist. What does exist:

| Assumed | Reality |
| --- | --- |
| `.exe` registration/launch | No PE loader, no Wine/box86, no executable handler. Every `.exe` hit in the repo is a game title (`Sonic.EXE`), a thumbnail URL, `process.execPath` inside a bundled dependency, or `powershell.exe` in `local-terminal-server.mjs`. |
| Virtual file system | No file explorer and no VFS. `shared/app-env.js` wraps `localStorage`/`indexedDB` as a fallback-safe key/value store; uploads only exist for AI attachments, chat media and the terminal. |
| ALASIS window manager | The window manager is `os/os-windows.mjs` — `window.OSWindows.open(id, title, viewId)` moves an existing `<section class="view">` into `.os-window-body`. Views are declared in `index.html`; there is no app registry. |
| A Dalvik/JVM option already present | Nothing to reuse. No `jszip`, no CheerpJ, no Dalvik interpreter, no Android framework. Only `@mercuryworkshop/*` proxy packages. `vm/inbrowser-vm.mjs` boots an **x86 Linux** image with v86 (`/vm/libv86.js`); it is not an Android runtime. |

Consequences:

- There is nothing to mirror, so `.apk` support is built from scratch.
- Since there is no file explorer, `.apk` files are registered through a file
  picker plus drag-and-drop onto the desktop (or by installing an Android
  entry in the App Store), after which the APK opens in a normal `OSWindows`
  window.

## Layout

```
runtimes/apk/
  index.mjs       orchestrator: pick/drop/download -> window -> run + inspector
  zip.mjs         zero-dependency ZIP central-directory reader + inflate
  axml.mjs        binary AndroidManifest.xml (AXML) parser
  apk-icon.mjs    launcher icon selection from res/**
  dex.mjs         classes.dex header/class inspection + native-lib detection
  dex-reader.mjs  full DEX reader: tables, class data, code items, try/catch
  dalvik.mjs      Dalvik bytecode interpreter (generator-based scheduler)
  framework.mjs   java.* / android.* binding on top of the DOM + canvas
  apk.css         window styling, injected by index.mjs
tests/apk-runtime.test.mjs
```

## Runtime status

`zip.mjs`, `axml.mjs` and `apk-icon.mjs` fully unpack and identify an APK:
package name, version, launcher activity, permissions, min SDK, icon.

`dex-reader.mjs` decodes the whole DEX: string/type/proto/field/method tables,
class definitions, class data, code items with try/catch tables, static values
and switch/array payloads.

`dalvik.mjs` executes that bytecode. Frames are generators, so `Thread.sleep`,
`Handler.post` and SurfaceView render loops suspend and resume on the browser's
event loop instead of blocking the page. Supported: the full arithmetic,
branch, switch, array, field, invoke, exception and monitor opcode families
(invoke-polymorphic/invoke-custom and native `.so` methods are reported, not
faked). `const-wide` keeps both interpretations so long and double literals
resolve at the use site.

`framework.mjs` supplies the non-app side: `java.lang` (String, StringBuilder,
Integer/Long/Float/Double/Boolean/Number, Enum, Math, System, Thread,
ThreadLocal, exceptions), `java.util` (ArrayList, LinkedList, ArrayDeque,
HashMap/LinkedHashMap, HashSet/LinkedHashSet, Arrays, Random, atomics),
`java.security.AccessController`, `java.io` stream metadata and `File`,
`java.lang.reflect`/`Class`, the `java.util.concurrent` executor interfaces, and
the Android surface the interpreter drives — `Activity` lifecycle,
views/layouts, canvas and paint, SurfaceView/holder, Toast, Log, Handler,
Bundle, Intent, SharedPreferences.

Two Dalvik details the interpreter has to get exactly right, because real
Kotlin code depends on them:

- a reference register holding the `const/4 #0` bit pattern is `null`, not the
  number zero, so it is normalised at `move-object`, invoke arguments, field
  writes and `return-object`;
- `12x` (two-address) instructions write the low-nibble register and read the
  high-nibble one. Writing the source instead corrupts arguments and turns
  finite loops into runaway ones.

What runs: APKs whose logic is Java/Kotlin code plus that framework surface —
programmatic UI, canvas apps and games. What does not run:

- Apps that depend on framework pieces outside the binding (most AndroidX and
  Material components, Compose, RecyclerView, fragments). They stop at the
  first missing class/method, and the window prints the exact signature.
- APKs whose bulk is native code (`lib/<abi>/*.so`): those libraries are never
  loaded, and the presence of `.so` files is logged.
- Compiled XML layouts (`setContentView(R.layout.…)`) are not inflated, because
  the runtime does not read `resources.arsc`; build the view tree in code.
- R8-merged classes (`$r8$classId` packed-switch dispatch) are a known wall. A
  6.8 MB Aegis APK now boots through the AndroidX lifecycle, saved-state and
  activity-result registries, then stops in a merged
  `GeneratorSequence` body where the interpreter exhausts its instruction
  budget instead of returning. Supporting that needs merged-class dispatch,
  which is not implemented.

## Verification

- `node --test tests/apk-runtime.test.mjs` assembles two real DEX files by hand
  — a static method (`const/16`, `const/4`, `mul-int`, `return`) and an
  `Activity` that instantiates a `TextView`, sets text and mounts it — then
  checks the interpreter result and the mounted DOM.
- `node --test tests/apk-interpreter.test.mjs` pins the two `12x`/null rules
  above plus the `Enum`, `HashMap` view, `ArrayDeque`, `ThreadLocal` and
  `Boolean` shims.
- `node --test tests/store-integrity.test.mjs` covers the catalogue and the
  provider contracts the AI routes depend on.
- A real F-Droid APK parses (3,839 + 566 classes) and executes its constructor
  chain until it reaches an unimplemented framework dependency (see the R8
  limitation above).
