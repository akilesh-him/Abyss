/* Client-side Linux VM powered by v86 (WebAssembly x86 emulator).
   The runtime is loaded lazily from /vm/libv86.js and the machine is torn
   down whenever the page is left, so it never runs in the background.

   This module is the fallback half of the full-screen cloud desktop: when the
   remote xCloud machine is asleep or unreachable, this boots a real Linux
   inside the visitor's own tab so the view is never empty. */

const BASE = "/vm/";
const SCRIPT_ID = "v86-runtime-script";

let runtimePromise = null;
let emulator = null;
let bootToken = 0;
let container = null;

function setStatus(text, state) {
  const element = document.getElementById("vm-status");
  if (element) {
    element.textContent = text;
    element.dataset.state = state || "";
  }
}

function loadRuntime() {
  if (window.V86) return Promise.resolve(window.V86);
  if (runtimePromise) return runtimePromise;
  runtimePromise = new Promise(function (resolve, reject) {
    const script = document.getElementById(SCRIPT_ID) || document.createElement("script");
    script.addEventListener("load", function () {
      if (window.V86) resolve(window.V86);
      else reject(new Error("The v86 runtime loaded without a V86 constructor."));
    });
    script.addEventListener("error", function () {
      reject(new Error("Could not load /vm/libv86.js."));
    });
    if (!document.getElementById(SCRIPT_ID)) {
      script.id = SCRIPT_ID;
      script.src = BASE + "libv86.js";
      script.async = true;
      document.head.appendChild(script);
    }
  }).catch(function (error) {
    runtimePromise = null;
    throw error;
  });
  return runtimePromise;
}

function destroyMachine() {
  if (!emulator) return;
  const machine = emulator;
  emulator = null;
  window.removeEventListener("resize", fitTerminal);
  try {
    machine.destroy();
  } catch (error) {
    /* The machine may already be stopped. */
  }
}

/* The guest renders as an 80x25 text grid. Scale it so the terminal fills the
   visitor's viewport instead of sitting in a small box in the middle. */
function fitTerminal() {
  const screen = container && container.firstElementChild;
  if (!screen) return;
  const rows = 25;
  const cols = 80;
  const width = container.clientWidth;
  const height = container.clientHeight;
  if (!width || !height) return;

  // Measure the glyph advance at the current size so the grid lands exactly.
  const row = screen.firstElementChild;
  const current = parseFloat(getComputedStyle(screen).fontSize) || 14;
  const measured = row ? row.getBoundingClientRect().width : 0;
  const ratio = measured > 0 ? measured / cols / current : 0.55;

  const size = Math.max(7, Math.min(width / (cols * ratio), height / rows));
  screen.style.font = size + "px monospace";
  screen.style.lineHeight = size + "px";
}

/** Boots Linux into the given host element and reports progress. */
async function boot(host, onStatus) {
  const report = typeof onStatus === "function" ? onStatus : function () {};
  const token = ++bootToken;

  container = host || document.getElementById("screen_container");
  if (!container) return;

  destroyMachine();
  container.innerHTML =
    '<div style="white-space: pre; font: 14px monospace; line-height: 14px"></div>' +
    '<canvas style="display: none"></canvas>';

  report("Loading the Linux emulator…", "loading");
  setStatus("Loading the Linux emulator…", "loading");

  try {
    const V86 = await loadRuntime();
    if (token !== bootToken) return;
    report("Booting Linux…", "loading");
    setStatus("Booting Linux…", "loading");

    emulator = new V86({
      wasm_path: BASE + "v86.wasm",
      memory_size: 128 * 1024 * 1024,
      vga_memory_size: 8 * 1024 * 1024,
      screen_container: container,
      bios: { url: BASE + "seabios.bin" },
      vga_bios: { url: BASE + "vgabios.bin" },
      cdrom: { url: BASE + "linux.iso" },
      autostart: true,
    });

    emulator.add_listener("emulator-loaded", function () {
      if (emulator) watchBoot(container, token, report);
    });

    // The guest grid only exists once the machine is loaded, so fit it then
    // and keep it fitted while the visitor resizes the window.
    window.addEventListener("resize", fitTerminal);
    setTimeout(fitTerminal, 600);
  } catch (error) {
    if (token !== bootToken) return;
    destroyMachine();
    const message = error.message || "The Linux VM could not start.";
    report(message, "error");
    setStatus(message, "error");
  }
}

/* emulator-loaded only means the runtime is ready; wait for the guest to draw
   its first characters before telling the user the machine is up. */
function watchBoot(host, token, report) {
  let ticks = 0;
  const timer = setInterval(function () {
    if (!emulator || token !== bootToken) {
      clearInterval(timer);
      return;
    }
    const screen = host.firstElementChild;
    const text = (screen && screen.textContent) || "";
    if (/(?:~ #|login:|\/root%|# )/.test(text)) {
      clearInterval(timer);
      fitTerminal();
      report("Linux is running — click the terminal, then type.", "ready");
      setStatus("Linux is running — click the terminal, then type.", "ready");
      return;
    }
    // Fall back to a ready hint if the guest never prints a recognisable prompt.
    if (++ticks > 75) {
      clearInterval(timer);
      if (/\S/.test(text)) {
        fitTerminal();
        report("Linux is running — click the terminal, then type.", "ready");
        setStatus("Linux is running — click the terminal, then type.", "ready");
      }
    }
  }, 1000);
}

function destroy() {
  bootToken++;
  destroyMachine();
  window.removeEventListener("resize", fitTerminal);
  if (container) container.innerHTML = "";
}

window.SlipstreamInBrowserVM = { boot: boot, destroy: destroy };
