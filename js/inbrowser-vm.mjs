/* Client-side Linux VM powered by v86 (WebAssembly x86 emulator).
   The runtime is loaded lazily from /vm/libv86.js and the machine is torn
   down whenever the page is left, so it never runs in the background. */

const BASE = "/vm/";
const VIEW_ID = "v-vm";
const SCRIPT_ID = "v86-runtime-script";

let runtimePromise = null;
let emulator = null;
let bootToken = 0;

function setStatus(text, state) {
  const element = document.getElementById("vm-status");
  if (!element) return;
  element.textContent = text;
  element.dataset.state = state || "";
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
  try {
    machine.destroy();
  } catch (error) {
    /* The machine may already be stopped. */
  }
}

async function boot() {
  const token = ++bootToken;
  const container = document.getElementById("screen_container");
  if (!container) return;
  destroyMachine();
  setStatus("Loading the Linux emulator…", "loading");
  try {
    const V86 = await loadRuntime();
    if (token !== bootToken) return;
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
      if (emulator) watchBoot(container, token);
    });
  } catch (error) {
    if (token !== bootToken) return;
    destroyMachine();
    setStatus(error.message || "The Linux VM could not start.", "error");
  }
}

/* emulator-loaded only means the runtime is ready; wait for the guest to draw
   its first characters before telling the user the machine is up. */
function watchBoot(container, token) {
  let ticks = 0;
  const timer = setInterval(function () {
    if (!emulator || token !== bootToken) {
      clearInterval(timer);
      return;
    }
    const screen = container.firstElementChild;
    const text = (screen && screen.textContent) || "";
    if (/(?:~ #|login:|\/root%|# )/.test(text)) {
      clearInterval(timer);
      setStatus("Linux is running — click the terminal, then type.", "ready");
      return;
    }
    // Fall back to a ready hint if the guest never prints a recognisable prompt.
    if (++ticks > 75) {
      clearInterval(timer);
      if (/\S/.test(text)) setStatus("Linux is running — click the terminal, then type.", "ready");
    }
  }, 1000);
}

function viewActive() {
  const view = document.getElementById(VIEW_ID);
  return Boolean(view && !view.hidden);
}

function sync() {
  if (viewActive()) {
    if (!emulator) boot();
    return;
  }
  bootToken++;
  destroyMachine();
}

function bindControls() {
  const restart = document.getElementById("vm-restart");
  const stop = document.getElementById("vm-stop");
  if (restart) restart.addEventListener("click", boot);
  if (stop) stop.addEventListener("click", function () {
    bootToken++;
    destroyMachine();
    setStatus("Linux is stopped. Press Restart to boot it again.", "stopped");
  });
}

bindControls();
window.addEventListener("tardigrade-cc:navigate", sync);
window.addEventListener("pagehide", function () {
  bootToken++;
  destroyMachine();
});
sync();
