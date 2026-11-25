/* Windows (.exe) runner entry page.
 *
 * The runtime itself is a BoxedWine build vendored under win32/ (engine plus a
 * Wine 1.7.55 filesystem in boxedwine/fs). This page checks that the runtime is
 * present and hands the browser over to it, keeping the query string so
 * ?file= / ?handoff= survive. If the runtime is missing (a partial deploy, or a
 * checkout without the vendored build) it explains how to add it instead of
 * showing a broken iframe.
 */
const state = document.getElementById("state");
const main = document.getElementById("main");
const RUNTIME = "win32/index.html";

function openRuntime() {
  state.textContent = "runtime ready";
  location.replace(RUNTIME + location.search);
}

function explain() {
  state.textContent = "runtime missing";
  state.style.background = "rgba(255,120,120,.16)";
  state.style.color = "#ff9b9b";
  main.innerHTML = `
    <section class="setup">
      <h1>This page needs the BoxedWine web build</h1>
      <p>A browser cannot execute a Windows <code>.exe</code> directly. BoxedWine emulates a 32-bit x86 PC and Wine in WebAssembly; this repository normally ships it under <code>win32/</code>, but it is missing here.</p>
      <h2>Add the runtime</h2>
      <ol>
        <li>Get the web build from <a href="https://github.com/danoon2/Boxedwine" target="_blank" rel="noopener">github.com/danoon2/Boxedwine</a> (<code>project/emscripten</code>) and a Wine root zip from the <a href="https://www.boxedwine.org/" target="_blank" rel="noopener">BoxedWine filesystem downloads</a>.</li>
        <li>Put <code>boxedwine.js</code>, <code>boxedwine.wasm</code>, <code>boxedwine-shell.js</code>, <code>browserfs.boxedwine.js</code>, <code>jszip.min.js</code> and <code>boxedwine.css</code> in <code>win32/</code>.</li>
        <li>Put the Wine root zip at <code>boxedwine/fs/fullWine1.7.55-v8.zip</code> (the on-demand reader in this build asks for that exact path) and the Wine overlay at <code>win32/apps/wine1.7.55-v8-min-online.zip</code>.</li>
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

fetch(RUNTIME, { method: "HEAD" })
  .then((response) => {
    if (response.ok) openRuntime();
    else explain();
  })
  .catch(explain);
