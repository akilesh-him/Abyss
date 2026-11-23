/* Client-side Linux desktop powered by v86 (WebAssembly x86 emulator). */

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
  } catch (error) {}
}

function desktopVisible(host) {
  const canvas = host.querySelector("canvas");
  if (!canvas) return false;
  if (canvas.width < 800 || canvas.height < 600) return false;
  return getComputedStyle(canvas).display !== "none";
}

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

function isAsset(response) {
  const type = (response.headers.get("content-type") || "").toLowerCase();
  return (
    response.ok &&
    !type.includes("text/html") &&
    !type.includes("application/json")
  );
}

async function loadCdrom(report) {
  // Try loading single local iso first
  try {
    const single = await fetch(BASE + "dsl.iso");
    if (isAsset(single)) {
      const image = await single.arrayBuffer();
      if (image.byteLength) return image;
    }
  } catch (e) {}

  // Try loading parts
  const chunks = [];
  let loaded = 0;
  const MiB = 1048576;
  for (let part = 1; part <= 100; part++) {
    try {
      const response = await fetch(BASE + "dsl.iso.part" + part);
      if (!isAsset(response)) break;
      const chunk = new Uint8Array(await response.arrayBuffer());
      chunks.push(chunk);
      loaded += chunk.byteLength;
      const text = `Loading the Linux desktop… ${Math.floor(loaded / MiB)} MiB`;
      report(text, "loading");
      setStatus(text, "loading");
    } catch (error) {
      break;
    }
  }
  if (chunks.length) {
    const image = new ArrayBuffer(loaded);
    let offset = 0;
    for (const chunk of chunks) {
      new Uint8Array(image).set(chunk, offset);
      offset += chunk.byteLength;
    }
    return image;
  }

  // Fallback to external reliable Linux ISO mirror if local parts are missing
  try {
    report("Downloading Linux disk image from mirror...", "loading");
    const fallback = await fetch("https://cdn.jsdelivr.net/gh/copy/v86@master/images/linux3.iso");
    if (fallback.ok) {
      return await fallback.arrayBuffer();
    }
  } catch (e) {}

  return null;
}

async function boot(host, onStatus) {
  const report = typeof onStatus === "function" ? onStatus : function () {};
  const token = ++bootToken;

  container = host || document.getElementById("screen_container");
  if (!container) return;

  destroyMachine();
  container.innerHTML =
    '<div style="white-space: pre; font: 14px monospace; line-height: 14px"></div>' +
    "<canvas></canvas>";

  report("Loading the Linux desktop…", "loading");
  setStatus("Loading the Linux desktop…", "loading");

  try {
    const [V86, image] = await Promise.all([loadRuntime(), loadCdrom(report)]);
    if (token !== bootToken) return;
    if (!image) {
      throw new Error("Could not load the Linux disc image.");
    }

    report("Starting the virtual machine…", "loading");
    setStatus("Starting the virtual machine…", "loading");

    const bios = await fetch(BASE + "seabios.bin").then(r => r.arrayBuffer());
    const vgabios = await fetch(BASE + "vgabios.bin").then(r => r.arrayBuffer());

    if (token !== bootToken) return;

    emulator = new V86({
      wasm_path: BASE + "v86.wasm",
      memory_size: 128 * 1024 * 1024,
      vga_memory_size: 8 * 1024 * 1024,
      screen_container: container,
      bios: { buffer: bios },
      vga_bios: { buffer: vgabios },
      cdrom: { buffer: image },
      autostart: true,
    });

    const start = Date.now();
    await new Promise(function (resolve, reject) {
      const timer = setInterval(function () {
        if (token !== bootToken) {
          clearInterval(timer);
          reject(new Error("VM boot cancelled."));
          return;
        }
        if (desktopVisible(container) && desktopPainted(container)) {
          clearInterval(timer);
          resolve();
        } else if (Date.now() - start > 45000) {
          clearInterval(timer);
          if (desktopVisible(container)) resolve();
          else reject(new Error("VM boot timed out."));
        }
      }, 500);
    });

    if (token !== bootToken) return;
    report("Linux desktop ready.", "ready");
    setStatus("Linux desktop ready.", "ready");
  } catch (error) {
    if (token !== bootToken) return;
    report(error.message || "VM failed to boot.", "error");
    setStatus(error.message || "VM failed to boot.", "error");
  }
}

window.SlipstreamInBrowserVM = { boot: boot, stop: destroyMachine };
