/* Windows (.exe) runner.
 *
 * Windows binaries need an x86/Wine emulator compiled to WebAssembly. This page
 * hosts none of that itself: drop a BoxedWine web build into /win32/ and it is
 * embedded below. The build is GPLv2, ~60 MB with a Wine root, and only supports
 * 16/32-bit programs without 3D acceleration.
 *
 * Expected layout:
 *   win32/index.html          BoxedWine shell page (entry point)
 *   win32/boxedwine.js        engine glue
 *   win32/boxedwine.wasm      engine
 *   win32/browserfs*.js, jszip.min.js
 *   win32/*.zip               Wine root / overlay / app zips
 *
 * The page passes ?file= and ?name= through to the shell so a launcher can
 * hand over the executable the user picked in the desktop's Windows apps app.
 */
const state = document.getElementById("state");
const main = document.getElementById("main");
const params = new URLSearchParams(location.search);
const file = params.get("file") || "";
const name = params.get("name") || (file ? file.split("/").pop() : "");

function ready() {
  state.textContent = "runtime ready";
  const frame = document.createElement("iframe");
  const query = new URLSearchParams();
  if (file) query.set("file", file);
  if (name) query.set("name", name);
  frame.src = "win32/index.html" + (query.toString() ? "?" + query : "");
  frame.title = "BoxedWine";
  frame.allow = "cross-origin-isolated; fullscreen; gamepad";
  main.append(frame);
}

function explain() {
  state.textContent = "runtime missing";
  state.style.background = "rgba(255,120,120,.16)";
  state.style.color = "#ff9b9b";
  main.innerHTML = `
    <section class="setup">
      <h1>This page needs the BoxedWine web build</h1>
      <p>A browser cannot execute a Windows <code>.exe</code> directly. BoxedWine emulates a 32-bit x86 PC and Wine in WebAssembly; it is GPLv2 and roughly 60&nbsp;MB with the Wine filesystem, so it is not bundled here.</p>
      <h2>Add the runtime</h2>
      <ol>
        <li>Get the web build from <a href="https://github.com/danoon2/Boxedwine" target="_blank" rel="noopener">github.com/danoon2/Boxedwine</a> (Emscripten target, <code>project/emscripten/Build/Release</code>) and a Wine root zip from the <a href="https://www.boxedwine.org/" target="_blank" rel="noopener">BoxedWine filesystem downloads</a>.</li>
        <li>Copy the files into a <code>win32/</code> folder next to this page, with the shell page named <code>win32/index.html</code>.</li>
        <li>Keep every file under 25&nbsp;MiB if you deploy to Cloudflare Pages — split the Wine root zip with <code>tools/build.mjs</code>'s <code>splitForPages</code> or host it on a range-capable server.</li>
        <li>Reload this page.</li>
      </ol>
      <h2>What will work</h2>
      <ul>
        <li>16-bit and 32-bit Windows programs, including many Win32 games and tools.</li>
        <li>No 64-bit executables, no Direct3D, and performance is far below native.</li>
      </ul>
      <p>Until the runtime is present, use <b>Studio</b> for HTML/CSS/JS/Markdown and the <b>Dev Workspace</b> for Node projects.</p>
      <div class="row">
        <a class="btn" href="https://github.com/danoon2/Boxedwine" target="_blank" rel="noopener">Get BoxedWine</a>
        <a class="btn" href="ide.html">Open Dev Workspace</a>
      </div>
    </section>`;
}

fetch("win32/index.html", { method: "HEAD" })
  .then((response) => {
    if (response.ok) ready();
    else explain();
  })
  .catch(explain);
