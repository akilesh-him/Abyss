/* Browser virtual machines, mounted inside the site's Virtual Machines page.
 *
 * Four machines share one stage and only one of them may run at a time:
 * stopping the previous machine before the next starts keeps a single-threaded
 * emulator from competing with an iframe for the same CPU.
 *
 *   v86      bundled Buildroot image in /vm/ (5.4 MiB), boots in the tab
 *   JSLinux  Bellard's hosted console, an iframe that only exists while shown
 *   Ubuntu   Ubuntu 22.04 on TinyEMU (RISC-V), a console machine in /vm/
 *   WebVM    Debian in CheerpX, a multi-hundred-MB download, so it waits for
 *            an explicit Launch click
 *
 * Nothing boots on page open: v86 emulates on the main thread, so it starts
 * when the visitor asks for it.
 */

const MiB = 1024 * 1024;

export const VM_CONFIG = {
  v86: {
    script: "/vm/libv86.js",
    wasm: "/vm/v86.wasm",
    bios: "/vm/seabios.bin",
    vgabios: "/vm/vgabios.bin",
    images: ["/vm/linux.iso"], // tried in order; .partN chunks are supported
    memoryMB: 128,
    vgaMemoryMB: 8,
    bootTimeoutMs: 30000,
    label: "v86",
    note: "Buildroot · 5.4 MiB image from this site",
  },
  jslinux: {
    remote: "https://bellard.org/jslinux/vm.html?url=https://bellard.org/jslinux/buildroot-x86.cfg&mem=128",
    local: "", // set to a self-hosted vm.html to stop depending on bellard.org
    link: "https://bellard.org/jslinux/",
    fallbackAfterMs: 6000,
    label: "JSLinux",
    note: "Buildroot · streamed from bellard.org",
  },
  ubuntu: {
    src: "/vm/ubuntu.html?mem=256",
    link: "/vm/ubuntu.html",
    label: "Ubuntu",
    note: "Ubuntu 22.04 · RISC-V console · 23 MiB image from this site",
  },
  webvm: {
    src: "https://webvm.io/",
    link: "https://webvm.io/",
    label: "WebVM",
    note: "Debian · CheerpX · large download",
  },
};

const MACHINES = ["v86", "jslinux", "ubuntu", "webvm"];
const VIEW_ID = "v-vms";

/* A downloaded edition inlines the emulator, BIOS and disc image as blob URLs
 * under window.__ABYSS_VM_ASSETS__; the hosted site leaves the map empty so
 * these paths stay ordinary same-origin requests. */
function assetUrl(path) {
  try {
    const map = typeof window !== "undefined" ? window.__ABYSS_VM_ASSETS__ : null;
    return (map && typeof map[path] === "string" && map[path]) || path;
  } catch (error) {
    return path;
  }
}


/* ---------------- tiny DOM helper ---------------- */

function el(tag, props, ...children) {
  const node = document.createElement(tag);
  if (props) {
    for (const [key, value] of Object.entries(props)) {
      if (value == null || value === false) continue;
      if (key === "class") node.className = value;
      else if (key === "text") node.textContent = value;
      else if (key.startsWith("on") && typeof value === "function") node.addEventListener(key.slice(2).toLowerCase(), value);
      else node.setAttribute(key, value === true ? "" : value);
    }
  }
  for (const child of children.flat()) {
    if (child == null || child === false) continue;
    node.append(child.nodeType ? child : document.createTextNode(String(child)));
  }
  return node;
}

function mib(bytes) {
  if (!bytes) return "0 MiB";
  return (bytes / MiB).toFixed(bytes < 10 * MiB ? 1 : 0) + " MiB";
}

/* ---------------- markup ---------------- */

function buildShell(root) {
  const chips = el("div", { class: "chips vmhub-chips", role: "tablist", "aria-label": "Virtual machines" });
  for (const name of MACHINES) {
    const first = name === "v86";
    chips.append(
      el(
        "button",
        {
          type: "button",
          class: "chip" + (first ? " on" : ""),
          role: "tab",
          "data-vm": name,
          "aria-selected": first ? "true" : "false",
          tabindex: first ? "0" : "-1",
        },
        VM_CONFIG[name].label,
      ),
    );
  }

  // Fullscreen is always available: the idle card can be watched full screen too.
  const btn = (label, act, primary, enabled) =>
    el("button", { type: "button", class: "btn " + (primary ? "accent" : "outline") + " vmhub-btn", "data-act": act, disabled: !enabled }, label);

  const bar = el(
    "div",
    { class: "vmhub-bar" },
    el(
      "div",
      { class: "vmhub-actions" },
      btn("Fullscreen", "fullscreen", false, true),
      btn("Reset", "reset"),
      btn("Pause", "pause"),
      btn("Unload", "unload"),
    ),
    el(
      "div",
      { class: "vmhub-stats", "aria-live": "polite" },
      el("span", { class: "vmhub-badge", "data-stat": "state", text: "v86 · idle" }),
      el("span", { class: "vmhub-badge", "data-stat": "fps", text: "UI — fps" }),
      el("span", { class: "vmhub-badge", "data-stat": "mem", text: "heap —" }),
      el("span", { class: "vmhub-badge", "data-stat": "boot", text: "boot —" }),
    ),
  );

  const stage = el("div", { class: "vmhub-stage" });

  // Only painted while a machine owns the whole screen, so the visitor always
  // has a way back that does not depend on knowing the Esc key.
  const exitPill = () =>
    el(
      "button",
      { type: "button", class: "vmhub-exit", "data-act": "exit-fs", title: "Exit fullscreen (Esc)", "aria-label": "Exit fullscreen" },
      el("span", { class: "msr", "aria-hidden": "true" }, "close"),
      el("span", null, "Exit"),
    );

  // v86: text-mode guests paint into a <div>, graphics guests into <canvas>.
  const v86screen = el("div", { class: "vmhub-screen", "data-screen": "v86" });
  const v86overlay = el(
    "div",
    { class: "vmhub-overlay", "data-overlay": "v86" },
    el("div", { class: "vmhub-spin", "aria-hidden": "true" }),
    el("b", { class: "vmhub-title", "data-part": "title", text: "Boot a Linux in this tab" }),
    el("p", { class: "vmhub-detail", "data-part": "detail", text: "Nothing is downloaded until you start it. The 5.4 MiB image is served from this site." }),
    el("div", { class: "vmhub-progress", "data-indeterminate": "false" }, el("i")),
    el("p", { class: "vmhub-hint", "data-part": "bytes", text: "\u00a0" }),
    el("button", { type: "button", class: "btn accent vmhub-btn", "data-act": "start" }, "Start v86"),
  );
  stage.append(el("section", { class: "vmhub-panel", "data-panel": "v86", role: "tabpanel" }, exitPill(), v86overlay, v86screen));

  stage.append(
    el(
      "section",
      { class: "vmhub-panel", "data-panel": "jslinux", role: "tabpanel", hidden: true },
      exitPill(),
      el("div", { class: "vmhub-frame-host", "data-frame-host": "jslinux" }),
      // Covers the white flash of the remote page while it loads.
      el(
        "div",
        { class: "vmhub-overlay", "data-overlay": "jslinux" },
        el("div", { class: "vmhub-spin", "aria-hidden": "true" }),
        el("b", { class: "vmhub-title", text: "Connecting to JSLinux" }),
        el("p", { class: "vmhub-detail", text: "Its console is a page on bellard.org; nothing is downloaded here." }),
      ),
      el(
        "p",
        { class: "vmhub-foot-note" },
        "JSLinux is served by bellard.org. If the console stays blank the page refused framing — ",
        el("a", { href: VM_CONFIG.jslinux.link, target: "_blank", rel: "noopener" }, "open it in a new tab"),
        ".",
      ),
    ),
  );

  const ubuntuHost = el("div", { class: "vmhub-frame-host", "data-frame-host": "ubuntu" });
  const ubuntuOverlay = el(
    "div",
    { class: "vmhub-overlay", "data-overlay": "ubuntu" },
    el("b", { class: "vmhub-title", text: "Ubuntu 22.04 in your browser" }),
    el("p", { class: "vmhub-detail", text: "A real Ubuntu console on a RISC-V machine. Its 23 MiB image is served from this site, it boots in a few seconds, and changes are lost when you leave this machine." }),
    el(
      "div",
      { class: "vmhub-actions" },
      el("button", { type: "button", class: "btn accent vmhub-btn", "data-act": "launch-ubuntu" }, "Boot Ubuntu"),
    ),
  );
  stage.append(
    el(
      "section",
      { class: "vmhub-panel", "data-panel": "ubuntu", role: "tabpanel", hidden: true },
      exitPill(),
      ubuntuHost,
      ubuntuOverlay,
    ),
  );

  const webvmHost = el("div", { class: "vmhub-frame-host", "data-frame-host": "webvm" });
  const webvmOverlay = el(
    "div",
    { class: "vmhub-overlay", "data-overlay": "webvm" },
    el("b", { class: "vmhub-title", text: "WebVM runs Debian in CheerpX" }),
    el("p", { class: "vmhub-detail", text: "It fetches a multi-hundred-megabyte disk, so it only starts when you say so — and it is dropped the moment you leave this machine." }),
    el(
      "div",
      { class: "vmhub-actions" },
      el("button", { type: "button", class: "btn accent vmhub-btn", "data-act": "launch-webvm" }, "Launch WebVM"),
      el("a", { class: "btn outline vmhub-btn", href: VM_CONFIG.webvm.link, target: "_blank", rel: "noopener" }, "Open in new tab"),
    ),
  );
  stage.append(el("section", { class: "vmhub-panel", "data-panel": "webvm", role: "tabpanel", hidden: true }, exitPill(), webvmHost, webvmOverlay));

  return el(
    "section",
    { class: "card vmhub", "aria-label": "Browser machines" },
    el(
      "div",
      { class: "vmhub-head" },
      el("h2", null, "Browser machines"),
      el("p", { class: "muted" }, "Four machines that run entirely in this tab. No account, no API key, nothing uploaded. One runs at a time, and leaving this page suspends it."),
    ),
    chips,
    bar,
    stage,
    el("p", { class: "vmhub-note muted" }, "v86 boots /vm/linux.iso with 128 MB of guest RAM; Ubuntu boots the 23 MiB RISC-V image in /vm/ubuntu/. Every self-hosted asset stays under 25 MiB — npm run check:vm prints the table."),
  );
}

/* ---------------- mount ---------------- */

export function mountBrowserVMs(root) {
  const host = root || document.getElementById(VIEW_ID);
  if (!host) return null;
  const existing = host.querySelector(".vmhub");
  if (existing && existing.__vmhubApi) return existing.__vmhubApi;

  const shell = buildShell();
  const $ = (selector) => shell.querySelector(selector);
  const part = (panel, name) => $(`[data-panel="${panel}"] [data-part="${name}"]`);
  const T = (selector) => shell.querySelector(selector);

  const stateEl = T('[data-stat="state"]');
  const fpsEl = T('[data-stat="fps"]');
  const memEl = T('[data-stat="mem"]');
  const bootEl = T('[data-stat="boot"]');
  const btnReset = T('[data-act="reset"]');
  const btnPause = T('[data-act="pause"]');
  const btnUnload = T('[data-act="unload"]');
  const btnStart = T('[data-act="start"]');
  const panels = Array.from(shell.querySelectorAll("[data-panel]"));
  const tabs = Array.from(shell.querySelectorAll("[data-vm]"));

  const hub = { active: "v86", hiddenSuspension: null, fpsLoop: 0, fpsRunning: false, pageVisible: true, fullscreen: false, cardHome: null };

  function badge(node, text, tone) {
    node.textContent = text;
    if (tone) node.dataset.tone = tone;
    else delete node.dataset.tone;
  }

  /* ---------- host meters ---------- */

  let framesSeen = 0;
  let windowStart = performance.now();

  function sampleHost(now) {
    if (!hub.fpsRunning) return;
    framesSeen += 1;
    const elapsed = now - windowStart;
    if (elapsed >= 500) {
      const fps = Math.round((framesSeen * 1000) / elapsed);
      fpsEl.textContent = "UI " + fps + " fps";
      fpsEl.dataset.tone = fps >= 50 ? "ok" : fps >= 30 ? "busy" : "err";
      framesSeen = 0;
      windowStart = now;
      const memory = performance.memory;
      memEl.textContent = memory && memory.usedJSHeapSize ? "heap " + (memory.usedJSHeapSize / MiB).toFixed(0) + " MiB" : "heap n/a";
    }
    hub.fpsLoop = requestAnimationFrame(sampleHost);
  }

  function startMeters() {
    if (hub.fpsRunning) return;
    hub.fpsRunning = true;
    framesSeen = 0;
    windowStart = performance.now();
    hub.fpsLoop = requestAnimationFrame(sampleHost);
  }

  function stopMeters() {
    hub.fpsRunning = false;
    cancelAnimationFrame(hub.fpsLoop);
  }

  /* ---------- v86 ---------- */

  const v86 = {
    emulator: null,
    runtime: null,
    booting: false,
    paused: false,
    userPaused: false,
    started: false,
    bootMs: null,
    token: 0,
    screen: T('[data-screen="v86"]'),
    overlay: T('[data-overlay="v86"]'),
  };

  function progress(title, detail, ratio, extra) {
    part("v86", "title").textContent = title;
    part("v86", "detail").textContent = detail;
    const bar = $('[data-overlay="v86"] .vmhub-progress');
    if (typeof ratio === "number") {
      bar.dataset.indeterminate = "false";
      bar.firstElementChild.style.width = Math.round(ratio * 100) + "%";
    } else {
      bar.dataset.indeterminate = "true";
    }
    part("v86", "bytes").textContent = extra || "\u00a0";
  }

  function v86Error(message) {
    const bar = $('[data-overlay="v86"] .vmhub-progress');
    bar.dataset.indeterminate = "false";
    bar.firstElementChild.style.width = "0%";
    T('[data-overlay="v86"] .vmhub-spin').hidden = true;
    btnStart.hidden = false;
    btnStart.textContent = "Try again";
    part("v86", "title").textContent = "v86 could not start";
    part("v86", "detail").textContent = message;
    part("v86", "bytes").textContent = "";
    v86.overlay.hidden = false;
    badge(stateEl, "v86 · error", "err");
  }

  function loadRuntime() {
    if (window.V86) return Promise.resolve(window.V86);
    if (v86.runtime) return v86.runtime;
    v86.runtime = new Promise((resolve, reject) => {
      const script = document.createElement("script");
      script.src = assetUrl(VM_CONFIG.v86.script);
      script.async = true;
      script.addEventListener("load", () => (window.V86 ? resolve(window.V86) : reject(new Error("libv86.js loaded without exposing V86."))));
      script.addEventListener("error", () => reject(new Error("Could not load " + VM_CONFIG.v86.script)));
      document.head.appendChild(script);
    }).catch((error) => {
      v86.runtime = null;
      throw error;
    });
    return v86.runtime;
  }

  function isBinary(response) {
    const type = (response.headers.get("content-type") || "").toLowerCase();
    return response.ok && !type.includes("text/html") && !type.includes("application/json");
  }

  /* Reads a URL (or its .partN chunks) with real byte progress. */
  async function readImage(url, report) {
    const direct = await fetch(url, { cache: "force-cache" }).catch(() => null);
    if (direct && isBinary(direct)) {
      const total = Number(direct.headers.get("content-length")) || 0;
      if (!direct.body) return direct.arrayBuffer();
      const reader = direct.body.getReader();
      const chunks = [];
      let got = 0;
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        chunks.push(value);
        got += value.length;
        report(got, total || got);
      }
      const merged = new Uint8Array(got);
      let offset = 0;
      for (const chunk of chunks) {
        merged.set(chunk, offset);
        offset += chunk.length;
      }
      return merged.buffer;
    }
    if (direct) {
      try {
        if (direct.body) direct.body.cancel();
      } catch (error) {}
    }

    // Hosts that cap asset size ship big images as .partN chunks.
    const chunks = [];
    let got = 0;
    for (let index = 1; index <= 64; index += 1) {
      const response = await fetch(url + ".part" + index, { cache: "force-cache" }).catch(() => null);
      if (!response || !isBinary(response)) break;
      const buffer = await response.arrayBuffer();
      chunks.push(new Uint8Array(buffer));
      got += buffer.byteLength;
      report(got, got);
    }
    if (!chunks.length) return null;
    const merged = new Uint8Array(got);
    let offset = 0;
    for (const chunk of chunks) {
      merged.set(chunk, offset);
      offset += chunk.byteLength;
    }
    return merged.buffer;
  }

  async function loadDisk(report) {
    for (const url of VM_CONFIG.v86.images) {
      try {
        const image = await readImage(assetUrl(url), report);
        if (image && image.byteLength) return image;
      } catch (error) {
        /* try the next candidate */
      }
    }
    throw new Error("No disc image could be loaded from " + VM_CONFIG.v86.images.join(", ") + ". Run npm run check:vm.");
  }

  /* Text-mode guests paint into a <div>, graphics guests into the canvas. */
  function guestPainted(container) {
    const text = container.querySelector("div");
    if (text) {
      const value = text.textContent || "";
      if (/[#$%]\s*$/.test(value)) return true;
      if (value.trim().length > 4000) return true;
    }
    const canvas = container.querySelector("canvas");
    if (!canvas || canvas.width <= 320 || canvas.height <= 200) return false;
    if (getComputedStyle(canvas).display === "none") return false;
    let context = null;
    try {
      context = canvas.getContext("2d");
    } catch (error) {
      return true;
    }
    if (!context) return true;
    let lit = 0;
    let total = 0;
    for (let row = 0; row < 10; row += 1) {
      for (let column = 0; column < 14; column += 1) {
        const x = Math.floor(((column + 0.5) * canvas.width) / 14);
        const y = Math.floor(((row + 0.5) * canvas.height) / 10);
        let pixel = null;
        try {
          pixel = context.getImageData(x, y, 1, 1).data;
        } catch (error) {
          return true;
        }
        total += 1;
        if (pixel[0] + pixel[1] + pixel[2] > 45) lit += 1;
      }
    }
    return lit / total >= 0.4;
  }

  function destroyV86() {
    const machine = v86.emulator;
    v86.emulator = null;
    v86.paused = false;
    v86.started = false;
    v86.token += 1;
    if (machine) {
      try {
        machine.destroy();
      } catch (error) {}
    }
    v86.screen.replaceChildren();
  }

  async function bootV86() {
    if (v86.emulator || v86.booting) return;
    const token = ++v86.token;
    const config = VM_CONFIG.v86;
    v86.booting = true;
    v86.paused = false;
    btnStart.hidden = true;
    T('[data-overlay="v86"] .vmhub-spin').hidden = false;
    v86.overlay.hidden = false;
    progress("Preparing v86…", "Loading the emulator and the Linux image in parallel.", null);
    badge(stateEl, "v86 · loading", "busy");
    btnReset.disabled = true;
    btnPause.disabled = true;
    btnUnload.disabled = true;

    try {
      const [V86, image] = await Promise.all([
        loadRuntime(),
        loadDisk((got, total) => {
          if (token !== v86.token) return;
          const ratio = total ? Math.min(1, got / total) : null;
          progress(
            "Downloading the Linux image",
            ratio === 1 ? "Image ready, handing it to the emulator." : "Streaming " + mib(total || got) + " from this site.",
            ratio,
            mib(got) + " / " + mib(total || got),
          );
        }),
      ]);
      if (token !== v86.token) return;

      progress("Starting the virtual machine", "Reading the BIOS and booting the guest kernel.", null);
      const [bios, vgabios] = await Promise.all([
        fetch(assetUrl(config.bios), { cache: "force-cache" }).then((response) => response.arrayBuffer()),
        fetch(assetUrl(config.vgabios), { cache: "force-cache" }).then((response) => response.arrayBuffer()),
      ]);
      if (token !== v86.token) return;

      v86.screen.innerHTML =
        '<div style="white-space: pre; font: 14px/14px ui-monospace, Menlo, Consolas, monospace; text-align: left"></div>' + "<canvas></canvas>";
      const started = performance.now();
      v86.emulator = new V86({
        wasm_path: assetUrl(config.wasm),
        memory_size: config.memoryMB * MiB,
        vga_memory_size: config.vgaMemoryMB * MiB,
        screen_container: v86.screen,
        bios: { buffer: bios },
        vga_bios: { buffer: vgabios },
        cdrom: { buffer: image },
        autostart: true,
      });

      await new Promise((resolve, reject) => {
        const deadline = started + config.bootTimeoutMs;
        const timer = setInterval(() => {
          if (token !== v86.token) {
            clearInterval(timer);
            reject(new Error("Boot cancelled."));
            return;
          }
          if (guestPainted(v86.screen)) {
            clearInterval(timer);
            resolve();
          } else if (performance.now() > deadline) {
            clearInterval(timer);
            reject(new Error("The guest did not paint its screen within " + config.bootTimeoutMs / 1000 + "s."));
          }
        }, 250);
      });
      if (token !== v86.token) return;

      v86.bootMs = Math.round(performance.now() - started);
      v86.userPaused = false;
      v86.started = true;
      bootEl.textContent = "boot " + (v86.bootMs / 1000).toFixed(1) + "s";
      v86.overlay.hidden = true;
      focusGuest();
      paintV86Toolbar();
    } catch (error) {
      if (token !== v86.token) return;
      v86Error(error && error.message ? error.message : "Unknown emulator error.");
      btnUnload.disabled = !v86.emulator;
    } finally {
      if (token === v86.token) v86.booting = false;
    }
  }

  function focusGuest() {
    v86.screen.tabIndex = 0;
    if (!v86.screen.dataset.focusable) {
      v86.screen.dataset.focusable = "1";
      v86.screen.addEventListener("pointerdown", () => v86.screen.focus());
    }
    v86.screen.focus({ preventScroll: true });
  }

  /* byUser separates the Pause button (stay paused when the visitor returns)
     from a suspension caused by leaving the page. */
  function setV86Paused(paused, byUser) {
    if (!v86.emulator) return;
    v86.paused = paused;
    if (byUser) v86.userPaused = paused;
    try {
      if (paused) v86.emulator.stop();
      else v86.emulator.run();
    } catch (error) {}
    paintV86Toolbar();
  }

  function paintV86Toolbar() {
    const paused = !!v86.paused;
    btnPause.textContent = paused ? "Resume" : "Pause";
    badge(stateEl, paused ? "v86 · paused" : "v86 · running", paused ? "busy" : "ok");
    btnReset.disabled = false;
    btnPause.disabled = false;
    btnUnload.disabled = false;
  }

  /* ---------- iframes ---------- */

  const frames = { jslinux: null, ubuntu: null, webvm: null };

  function frameSrc(name) {
    if (name === "jslinux") return VM_CONFIG.jslinux.local || VM_CONFIG.jslinux.remote;
    return VM_CONFIG[name].src;
  }

  function mountFrame(name) {
    const frameHost = T('[data-frame-host="' + name + '"]');
    let frame = frames[name];
    if (!frame) {
      frame = document.createElement("iframe");
      frame.className = "vmhub-frame";
      frame.title = VM_CONFIG[name].label + " virtual machine";
      frame.setAttribute("allow", "clipboard-write");
      frame.referrerPolicy = "no-referrer";
      frameHost.append(frame);
      frames[name] = frame;
    }

    if (name === "jslinux") {
      frames.jslinuxLoaded = false;
      clearTimeout(frames.jslinuxFallback);
      T('[data-overlay="jslinux"]').hidden = false;
      frame.onload = () => {
        frames.jslinuxLoaded = true;
        clearTimeout(frames.jslinuxFallback);
        T('[data-overlay="jslinux"]').hidden = true;
        badge(stateEl, "JSLinux · running", "ok");
      };
      // A refusal still fires load, so this only catches "no navigation at all".
      frames.jslinuxFallback = setTimeout(() => {
        if (frames.jslinuxLoaded) return;
        T('[data-overlay="jslinux"]').hidden = true;
        badge(stateEl, "JSLinux · no response", "busy");
      }, VM_CONFIG.jslinux.fallbackAfterMs);
    }

    if (name === "ubuntu") {
      // Same-origin frame: watch its own terminal instead of guessing from
      // onload, which fires long before the guest finishes booting.
      clearInterval(frames.ubuntuPoll);
      frames.ubuntuDeadline = Date.now() + 90000;
      frame.onload = () => {
        T('[data-overlay="ubuntu"]').hidden = true;
        badge(stateEl, "Ubuntu · booting", "busy");
        frames.ubuntuPoll = setInterval(() => {
          const doc = frames.ubuntu && frames.ubuntu.contentDocument;
          if (!doc) return;
          const error = doc.getElementById("error");
          if (error && error.hidden === false) {
            clearInterval(frames.ubuntuPoll);
            badge(stateEl, "Ubuntu · error", "err");
            return;
          }
          const terminal = doc.getElementById("terminal");
          if (terminal && terminal.classList.contains("ready")) {
            clearInterval(frames.ubuntuPoll);
            badge(stateEl, "Ubuntu · running", "ok");
            return;
          }
          if (Date.now() > frames.ubuntuDeadline) {
            clearInterval(frames.ubuntuPoll);
            badge(stateEl, "Ubuntu · no response", "busy");
          }
        }, 500);
      };
    }

    if (name === "webvm") frame.onload = () => badge(stateEl, "WebVM · running", "ok");

    frame.src = frameSrc(name);
    badge(stateEl, VM_CONFIG[name].label + " · loading", "busy");
    btnReset.disabled = false;
    btnPause.disabled = true;
    btnUnload.disabled = false;
  }

  function unmountFrame(name) {
    const frame = frames[name];
    if (!frame) return;
    clearTimeout(frames.jslinuxFallback);
    clearInterval(frames.ubuntuPoll);
    frame.removeAttribute("src"); // about:blank: the remote emulator stops
    frame.remove();
    delete frames[name];
    if (name === "jslinux") T('[data-overlay="jslinux"]').hidden = false;
    badge(stateEl, VM_CONFIG[name].label + " · unloaded");
  }

  /* ---------- switching ---------- */

  function suspend(name) {
    if (!name) return;
    if (name === "v86") {
      if (v86.emulator) {
        try {
          v86.emulator.stop();
        } catch (error) {}
        v86.paused = true;
        btnPause.textContent = "Resume";
      }
      if (v86.booting) {
        v86.token += 1;
        v86.booting = false;
      }
    } else {
      unmountFrame(name);
    }
  }

  function showPanel(name) {
    for (const panel of panels) panel.hidden = panel.dataset.panel !== name;
    for (const tab of tabs) {
      const selected = tab.dataset.vm === name;
      tab.setAttribute("aria-selected", String(selected));
      tab.tabIndex = selected ? 0 : -1;
      tab.classList.toggle("on", selected);
    }
  }

  function activate(name) {
    if (hub.active === name && (v86.emulator || frames[name] || v86.booting || name === "webvm")) {
      showPanel(name);
      return;
    }
    const previous = hub.active;
    if (previous !== name) leaveFullscreen();
    hub.active = name;
    showPanel(name);

    if (previous && previous !== name) suspend(previous);

    btnReset.disabled = true;
    btnPause.disabled = true;
    btnUnload.disabled = true;

    if (name === "v86") {
      if (v86.emulator) {
        if (v86.paused && !v86.userPaused) setV86Paused(false, false);
        else paintV86Toolbar();
      } else if (!v86.booting) {
        // Re-entering the idle tab leaves the start card in place.
        badge(stateEl, "v86 · idle");
      }
    } else if (name === "jslinux") {
      mountFrame("jslinux");
    } else if (name === "ubuntu") {
      T('[data-overlay="ubuntu"]').hidden = false;
      badge(stateEl, "Ubuntu · idle");
    } else {
      T('[data-overlay="webvm"]').hidden = false;
      badge(stateEl, "WebVM · idle");
    }
  }

  for (const tab of tabs) {
    tab.addEventListener("click", () => activate(tab.dataset.vm));
    tab.addEventListener("keydown", (event) => {
      if (event.key !== "ArrowRight" && event.key !== "ArrowLeft") return;
      event.preventDefault();
      const index = tabs.indexOf(tab);
      const next = tabs[(index + (event.key === "ArrowRight" ? 1 : tabs.length - 1)) % tabs.length];
      next.focus();
      activate(next.dataset.vm);
    });
  }

  /* ---------- toolbar ---------- */

  btnStart.addEventListener("click", () => bootV86());

  /* ---------- fullscreen ---------- */

  const btnFullscreen = T('[data-act="fullscreen"]');

  function paintFullscreen() {
    const on = hub.fullscreen;
    shell.classList.toggle("vmhub-fs", on);
    document.body.classList.toggle("vmhub-fs-lock", on);
    btnFullscreen.textContent = on ? "Exit fullscreen" : "Fullscreen";
    btnFullscreen.setAttribute("aria-pressed", String(on));
  }

  /* The card sits inside a window that is its own stacking context, so a
     fixed child cannot rise above the page's floating chrome. Lifting the card
     to <body> while it fills the viewport keeps every query and handler valid
     and puts the guest above the rest of the page. */
  function liftCard() {
    if (hub.cardHome) return;
    hub.cardHome = { parent: shell.parentNode, next: shell.nextSibling };
    document.body.append(shell);
  }

  function dropCard() {
    const home = hub.cardHome;
    hub.cardHome = null;
    if (!home || !home.parent || !home.parent.isConnected) return;
    home.parent.insertBefore(shell, home.next);
  }

  /* Leaving native fullscreen first, then the layout class, so Esc and the
     pill end in the same state. */
  function leaveFullscreen() {
    if (!hub.fullscreen) return;
    hub.fullscreen = false;
    paintFullscreen();
    if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
    dropCard();
  }

  async function enterFullscreen() {
    const panel = T('[data-panel="' + hub.active + '"]');
    if (!panel) return;
    hub.fullscreen = true;
    paintFullscreen();
    let native = false;
    if (panel.requestFullscreen) {
      try {
        await panel.requestFullscreen({ navigationUI: "hide" });
        native = !!document.fullscreenElement;
      } catch (error) {
        // Refused (permissions, embedded frame): fall through to the overlay.
      }
    }
    if (!native && hub.fullscreen) liftCard();
  }

  btnFullscreen.addEventListener("click", () => {
    if (hub.fullscreen) leaveFullscreen();
    else enterFullscreen();
  });

  for (const pill of shell.querySelectorAll('[data-act="exit-fs"]')) pill.addEventListener("click", leaveFullscreen);

  // Esc leaves the browser's fullscreen without touching our button.
  document.addEventListener("fullscreenchange", () => {
    if (!document.fullscreenElement && hub.fullscreen) {
      hub.fullscreen = false;
      paintFullscreen();
    }
  });

  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape" && hub.fullscreen) leaveFullscreen();
  });

  btnReset.addEventListener("click", () => {
    if (hub.active === "v86") {
      destroyV86();
      v86.overlay.hidden = false;
      btnStart.hidden = true;
      bootV86();
    } else if (frames[hub.active]) {
      const name = hub.active;
      unmountFrame(name);
      mountFrame(name);
    }
  });

  btnPause.addEventListener("click", () => {
    if (hub.active !== "v86" || !v86.emulator) return;
    setV86Paused(!v86.paused, true);
  });

  btnUnload.addEventListener("click", () => {
    if (hub.active === "v86") {
      destroyV86();
      T('[data-overlay="v86"] .vmhub-spin').hidden = true;
      btnStart.hidden = false;
      btnStart.textContent = "Start v86";
      progress("v86 is unloaded", "Press Start v86 to boot it again.", 0);
      part("v86", "bytes").textContent = "\u00a0";
      v86.overlay.hidden = false;
      btnReset.disabled = false;
    } else if (frames[hub.active]) {
      unmountFrame(hub.active);
      if (hub.active === "webvm" || hub.active === "ubuntu") T('[data-overlay="' + hub.active + '"]').hidden = false;
      btnReset.disabled = false;
    }
    btnPause.disabled = true;
    btnUnload.disabled = true;
    badge(stateEl, VM_CONFIG[hub.active].label + " · unloaded");
  });

  T('[data-act="launch-webvm"]').addEventListener("click", () => {
    T('[data-overlay="webvm"]').hidden = true;
    mountFrame("webvm");
  });

  T('[data-act="launch-ubuntu"]').addEventListener("click", () => {
    T('[data-overlay="ubuntu"]').hidden = true;
    mountFrame("ubuntu");
  });

  /* ---------- leaving the page or the tab ---------- */


  function suspendAll(reason) {
    hub.hiddenSuspension = {
      tab: hub.active,
      running: hub.active === "v86" ? !!v86.emulator && !v86.paused : !!frames[hub.active],
    };
    if (hub.active === "v86") {
      if (v86.emulator && !v86.paused) {
        try {
          v86.emulator.stop();
        } catch (error) {}
        v86.paused = true;
        btnPause.textContent = "Resume";
      }
      if (v86.booting) {
        v86.token += 1;
        v86.booting = false;
      }
    } else if (hub.active) {
      unmountFrame(hub.active);
    }
    stopMeters();
    if (hub.active) badge(stateEl, VM_CONFIG[hub.active].label + " · " + (reason || "suspended"));
  }

  function resumeAll() {
    startMeters();
    const previous = hub.hiddenSuspension;
    hub.hiddenSuspension = null;
    if (!previous || previous.tab !== hub.active) return;

    if (previous.tab === "v86") {
      if (previous.running && !v86.userPaused) setV86Paused(false, false);
      else if (v86.emulator) paintV86Toolbar();
      else badge(stateEl, "v86 · idle");
      return;
    }
    if (previous.tab === "jslinux" && previous.running) {
      mountFrame("jslinux");
      return;
    }
    if (previous.tab === "ubuntu") {
      // The frame was removed with the page, so the boot card comes back.
      T('[data-overlay="ubuntu"]').hidden = false;
      badge(stateEl, "Ubuntu · idle");
      return;
    }
    // WebVM costs a full disk download to start, so it waits for the button again.
    T('[data-overlay="webvm"]').hidden = false;
    badge(stateEl, "WebVM · idle");
  }

  document.addEventListener("visibilitychange", () => {
    if (document.hidden) {
      hub.pageVisible = false;
      suspendAll("suspended");
      return;
    }
    hub.pageVisible = true;
    if (hub.mounted) resumeAll();
  });

  const onNavigate = (event) => {
    const view = event && event.detail ? event.detail.view : "";
    if (view === VIEW_ID) {
      if (!hub.mounted) return;
      resumeAll();
      return;
    }
    if (!hub.mounted) return;
    // A full-screen guest would otherwise keep covering the page it left.
    leaveFullscreen();
    // Another page is on screen: nothing should keep emulating behind it.
    if (hub.active === "v86" ? !!v86.emulator : !!frames[hub.active]) suspendAll("suspended");
    else stopMeters();
  };
  window.addEventListener("slipstreamnavigate", onNavigate);

  window.addEventListener("pagehide", () => {
    destroyV86();
    unmountFrame("jslinux");
    unmountFrame("ubuntu");
    unmountFrame("webvm");
  });

  /* ---------- start ---------- */

  shell.__vmhubApi = {
    suspend: () => suspendAll("suspended"),
    resume: resumeAll,
    exitFullscreen: leaveFullscreen,
    config: VM_CONFIG,
    get active() { return hub.active; },
    get fullscreen() { return hub.fullscreen; },
  };
  // Ahead of the fleet manager: the machines that run here need no backend,
  // so they are the first thing on the page.
  host.prepend(shell);
  hub.mounted = true;
  startMeters();
  showPanel("v86");
  badge(stateEl, "v86 · idle");
  return shell.__vmhubApi;
}
