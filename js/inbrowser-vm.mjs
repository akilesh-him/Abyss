/* Client-side Linux desktop powered by v86 (WebAssembly x86 emulator).
   The runtime is loaded lazily from /vm/libv86.js and the machine is torn
   down whenever the page is left, so it never runs in the background.

   This module is the fallback half of the full-screen cloud desktop: when the
   remote xCloud machine is asleep or unreachable, this boots a real Linux
   desktop inside the visitor's own tab so the view is never empty.

   The guest is Damn Small Linux, which starts a Fluxbox desktop with windows,
   a mouse pointer and a small application menu. v86 draws text mode into a
   <div> and graphics mode into a <canvas>; the desktop uses the canvas. */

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
  try {
    machine.destroy();
  } catch (error) {
    /* The machine may already be stopped. */
  }
}

/* The boot splash and the desktop both draw into the canvas, so resolution is
   what separates them: isolinux uses 640x480, while the X desktop runs at
   800x600 or larger. v86 also hides the canvas itself in text mode. */
function desktopVisible(host) {
  const canvas = host.querySelector("canvas");
  if (!canvas) return false;
  if (canvas.width < 800 || canvas.height < 600) return false;
  return getComputedStyle(canvas).display !== "none";
}

/* The boot console is mostly black with a few lines of text, while the desktop
   paints a full-screen wallpaper. Sampling the frame for how much of it is lit
   therefore separates "still booting" from "desktop is up". */
function desktopPainted(host) {
  const canvas = host.querySelector("canvas");
  if (!canvas || !canvas.width) return false;
  let context;
  try {
    context = canvas.getContext("2d");
  } catch (error) {
    return true;
  }
  if (!context) return true;
  let lit = 0;
  let total = 0;
  for (let row = 0; row < 12; row += 1) {
    for (let column = 0; column < 16; column += 1) {
      const x = Math.floor(((column + 0.5) * canvas.width) / 16);
      const y = Math.floor(((row + 0.5) * canvas.height) / 12);
      let pixel;
      try {
        pixel = context.getImageData(x, y, 1, 1).data;
      } catch (error) {
        return true;
      }
      total += 1;
      if (pixel[0] + pixel[1] + pixel[2] > 45) lit += 1;
    }
  }
  return lit / total >= 0.45;
}

/* The Damn Small Linux image is ~51 MiB, above the 25 MiB per-asset limit
   Cloudflare Pages applies to the build output, so the build ships
   dist/vm/dsl.iso.partN parts; other hosts (the Docker/Render path) serve
   the single vm/dsl.iso from the repo. Fetch whichever is present and hand
   v86 the whole image as an in-memory buffer.

   Pages answers a request for an asset it does not have with index.html
   and status 200 (the SPA fallback), so `response.ok` alone would feed
   that HTML to v86 as if it were the disc; only a response whose
   Content-Type is neither HTML nor JSON is the asset. */
function isAsset(response) {
  const type = (response.headers.get("content-type") || "").toLowerCase();
  return (
    response.ok &&
    !type.includes("text/html") &&
    !type.includes("application/json")
  );
}

async function loadCdrom(report) {
  const single = await fetch(BASE + "dsl.iso");
  if (isAsset(single)) {
    const image = await single.arrayBuffer();
    if (image.byteLength) return image;
  }
  const chunks = [];
  let loaded = 0;
  const MiB = 1048576;
  for (let part = 1; part <= 100; part++) {
    const response = await fetch(BASE + "dsl.iso.part" + part);
    if (!isAsset(response)) break;
    const chunk = new Uint8Array(await response.arrayBuffer());
    chunks.push(chunk);
    loaded += chunk.byteLength;
    const text = `Loading the Linux desktop… ${Math.floor(loaded / MiB)} MiB`;
    report(text, "loading");
    setStatus(text, "loading");
  }
  if (!chunks.length) return null;
  const image = new ArrayBuffer(loaded);
  let offset = 0;
  for (const chunk of chunks) {
    new Uint8Array(image).set(chunk, offset);
    offset += chunk.byteLength;
  }
  return image;
}

/** Boots the Linux desktop into the given host element and reports progress. */
async function boot(host, onStatus) {
  const report = typeof onStatus === "function" ? onStatus : function () {};
  const token = ++bootToken;

  container = host || document.getElementById("screen_container");
  if (!container) return;

  destroyMachine();
  // v86 expects a text <div> followed by its <canvas> inside the container.
  container.innerHTML =
    '<div style="white-space: pre; font: 14px monospace; line-height: 14px"></div>' +
    "<canvas></canvas>";

  report("Loading the Linux desktop…", "loading");
  setStatus("Loading the Linux desktop…", "loading");

  try {
    const V86 = await loadRuntime();
    if (token !== bootToken) return;
    const cdromImage = await loadCdrom(report);
    if (token !== bootToken) return;
    if (!cdromImage) {
      report("The Linux desktop image is unavailable.", "error");
      setStatus("The Linux desktop image is unavailable.", "error");
      return;
    }
    report("Booting the Linux desktop…", "loading");
    setStatus("Booting the Linux desktop…", "loading");

    emulator = new V86({
      wasm_path: BASE + "v86.wasm",
      memory_size: 256 * 1024 * 1024,
      vga_memory_size: 8 * 1024 * 1024,
      screen_container: container,
      bios: { url: BASE + "seabios.bin" },
      vga_bios: { url: BASE + "vgabios.bin" },
      cdrom: { buffer: cdromImage },
      // The guest has no relay, so a NIC only makes DSL wait for DHCP.
      net_device: { type: "none" },
      autostart: true,
    });

    // Do not wait for emulator-loaded before polling: if that event lands
    // before the listener is attached the view would sit on the spinner until
    // the late fallback fires minutes later.
    watchBoot(container, token, report);
  } catch (error) {
    if (token !== bootToken) return;
    destroyMachine();
    const message = error.message || "The Linux desktop could not start.";
    report(message, "error");
    setStatus(message, "error");
  }
}

/* emulator-loaded only means the runtime is ready; wait for the guest to put
   its desktop on screen before telling the user the machine is up. */
function watchBoot(host, token, report) {
  let ticks = 0;
  const timer = setInterval(function () {
    if (!emulator || token !== bootToken) {
      clearInterval(timer);
      return;
    }
    ticks += 1;

    // The live CD stops at an isolinux "boot:" prompt. Keep pressing Enter for
    // the first minute so the default entry starts even on a slow machine;
    // an extra Enter before the desktop is harmless.
    if (ticks <= 20 || (ticks <= 60 && ticks % 5 === 0)) {
      try {
        emulator.keyboard_send_text("\n");
      } catch (error) {
        /* The keyboard adapter may not be ready yet. */
      }
    }

    if (desktopVisible(host) && desktopPainted(host)) {
      clearInterval(timer);
      report("Linux desktop is ready — move the mouse and click around.", "ready");
      setStatus("Linux desktop is ready — move the mouse and click around.", "ready");
      return;
    }

    // Fall back to a text prompt or to "anything rendered at all" if the guest
    // never reaches graphic mode (for example if X fails on a slow machine).
    const screen = host.firstElementChild;
    const text = (screen && screen.textContent) || "";
    if (/(?:~ #|login:|\/root%)/.test(text)) {
      clearInterval(timer);
      report("Linux is running — click the terminal, then type.", "ready");
      setStatus("Linux is running — click the terminal, then type.", "ready");
      return;
    }
    // Last resort so the view never stays on a spinner if the guest paints a
    // desktop that does not cover enough of the frame.
    if (ticks > 180 && desktopVisible(host)) {
      clearInterval(timer);
      report("Linux desktop is ready — move the mouse and click around.", "ready");
      setStatus("Linux desktop is ready — move the mouse and click around.", "ready");
      return;
    }
    if (ticks > 300) clearInterval(timer);
  }, 1000);
}

function destroy() {
  bootToken++;
  destroyMachine();
  if (container) container.innerHTML = "";
}

window.SlipstreamInBrowserVM = { boot: boot, destroy: destroy };
