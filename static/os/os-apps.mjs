
import fs from "./os-fs.mjs";
import { VM_CONFIG } from "../vm/vm-hub.mjs";

const h = (tag, props, ...children) => {
  const node = document.createElement(tag);
  if (props) {
    for (const [key, value] of Object.entries(props)) {
      if (value == null || value === false) continue;
      if (key === "class") node.className = value;
      else if (key === "text") node.textContent = value;
      else if (key === "html") node.innerHTML = value;
      else if (key.startsWith("on") && typeof value === "function") node.addEventListener(key.slice(2).toLowerCase(), value);
      else if (key === "dataset") Object.assign(node.dataset, value);
      else node.setAttribute(key, value === true ? "" : value);
    }
  }
  for (const child of children.flat()) {
    if (child == null || child === false) continue;
    node.append(child.nodeType ? child : document.createTextNode(String(child)));
  }
  return node;
};

export { WIN32_EXT };

const ICONS = {
  files:
    '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/></svg>',
  notepad:
    '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M6 3h9l4 4v14H6z"/><path d="M14 3v5h5M9 12h6M9 16h6"/></svg>',
  calculator:
    '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><rect x="5" y="3" width="14" height="18" rx="2.5"/><path d="M8 7h8M8 11h2m3 0h2M8 15h2m3 0h2M8 18h2m3 0h2"/></svg>',
  terminal:
    '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="4" width="18" height="16" rx="2.5"/><path d="m7 9 3 3-3 3m5 0h5"/></svg>',
  photos:
    '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="4" width="18" height="16" rx="2.5"/><circle cx="9" cy="9.5" r="1.6"/><path d="m4 17 5-5 4 4 3-3 4 4"/></svg>',
  settings:
    '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.9l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.9-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.9.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.9 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.9l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.9.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.9-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.9V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/></svg>',
  studio:
    '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="m8 7-5 5 5 5M16 7l5 5-5 5M14 4l-4 16"/></svg>',
  win32:
    '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="4" width="18" height="16" rx="2"/><path d="M3 9h18M9 9v11M3 15h18"/></svg>',
  nimbus:
    '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M6.5 17a4 4 0 0 1-.3-8 5.4 5.4 0 0 1 10.3-1.1A3.6 3.6 0 0 1 18 17z"/><path d="m10.4 10.6 4.4 2.4-4.4 2.4z"/></svg>',
};

function iconFor(name) {
  if (name === "dir") return '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7"><path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z" fill="rgba(255,196,92,.22)"/></svg>';
  if (name === "image") return ICONS.photos;
  return ICONS.notepad;
}

function kindOf(node) {
  if (node.kind === "dir") return "dir";
  if ((node.mime || "").startsWith("image/")) return "image";
  return "text";
}

function formatSize(bytes) {
  if (!bytes && bytes !== 0) return "";
  if (bytes < 1024) return bytes + " B";
  if (bytes < 1024 * 1024) return (bytes / 1024).toFixed(1) + " KB";
  return (bytes / 1048576).toFixed(1) + " MB";
}

let openMenu = null;
function closeMenu() {
  if (openMenu) openMenu.remove();
  openMenu = null;
}
export function showMenu(x, y, items) {
  closeMenu();
  const menu = h("div", { class: "os-menu", role: "menu" });
  for (const item of items) {
    if (item === "-") {
      menu.append(h("hr"));
      continue;
    }
    menu.append(
      h("button", {
        type: "button",
        role: "menuitem",
        class: item.danger ? "danger" : "",
        onclick: () => {
          closeMenu();
          item.run();
        },
      }, item.label),
    );
  }
  document.body.append(menu);
  const rect = menu.getBoundingClientRect();
  menu.style.left = Math.min(x, window.innerWidth - rect.width - 8) + "px";
  menu.style.top = Math.min(y, window.innerHeight - rect.height - 8) + "px";
  openMenu = menu;
  setTimeout(() => {
    document.addEventListener("pointerdown", onPointer, { once: true });
  }, 0);
  function onPointer(event) {
    if (!menu.contains(event.target)) closeMenu();
    else setTimeout(() => document.addEventListener("pointerdown", onPointer, { once: true }), 0);
  }
  return menu;
}
document.addEventListener("keydown", (e) => {
  if (e.key === "Escape") closeMenu();
});

function buildFiles(body, api, options) {
  let cwd = fs.normalize(options.path || "/");
  let history = [cwd];
  let index = 0;
  let selected = null;

  body.classList.add("os-app", "os-app-files");
  const crumb = h("nav", { class: "os-files-crumb", "aria-label": "Path" });
  const list = h("div", { class: "os-files-list", role: "listbox", "aria-label": "Files", tabindex: "0" });
  const status = h("div", { class: "os-files-status" });

  const upload = h("input", { type: "file", multiple: true, hidden: true });
  upload.addEventListener("change", async () => {
    for (const file of upload.files) await fs.writeFile(fs.join(cwd, file.name), file);
    upload.value = "";
    render();
  });

  const toolbar = h("div", { class: "os-files-toolbar" },
    h("button", { type: "button", title: "Back", onclick: () => navigate(history[--index] || cwd, false) }, "←"),
    h("button", { type: "button", title: "Forward", onclick: () => navigate(history[++index] || cwd, false) }, "→"),
    h("button", { type: "button", title: "Up one level", onclick: () => navigate(fs.parentOf(cwd)) }, "↑"),
    crumb,
    h("button", { type: "button", title: "New folder", onclick: newFolder }, "New folder"),
    h("button", { type: "button", title: "New text file", onclick: newFile }, "New file"),
    h("button", { type: "button", title: "Upload files", onclick: () => upload.click() }, "Upload"),
    upload,
  );

  body.append(toolbar, list, status);

  async function navigate(next, record = true) {
    const target = fs.normalize(next);
    const node = await fs.stat(target);
    if (!node || node.kind !== "dir") return;
    cwd = target;
    selected = null;
    if (record) {
      history = history.slice(0, index + 1);
      history.push(cwd);
      index = history.length - 1;
    }
    render();
  }

  async function newFolder() {
    const name = prompt("Folder name", "New folder");
    if (!name) return;
    try {
      await fs.mkdir(fs.join(cwd, name));
      render();
    } catch (error) {
      alert(error.message);
    }
  }

  async function newFile() {
    const name = prompt("File name", "New document.txt");
    if (!name) return;
    const path = fs.join(cwd, name);
    if (await fs.stat(path)) return alert("A file with that name already exists.");
    await fs.writeText(path, "");
    render();
    openApp("notepad", { path });
  }

  function paintCrumb() {
    crumb.textContent = "";
    const parts = cwd.split("/").filter(Boolean);
    crumb.append(h("button", { type: "button", onclick: () => navigate("/") }, "This PC"));
    let acc = "";
    for (const part of parts) {
      acc += "/" + part;
      const targetPath = acc;
      crumb.append(h("span", { class: "os-crumb-sep" }, "›"));
      crumb.append(h("button", { type: "button", onclick: () => navigate(targetPath) }, part));
    }
  }

  async function render() {
    paintCrumb();
    const nodes = await fs.list(cwd);
    list.textContent = "";
    if (!nodes.length) list.append(h("div", { class: "os-files-empty" }, "This folder is empty."));
    let count = 0;
    for (const node of nodes) {
      const row = h("button", { type: "button", class: "os-file-row", role: "option", "aria-selected": "false", dataset: { path: node.path } },
        h("span", { class: "os-file-icon", html: iconFor(kindOf(node)) }),
        h("span", { class: "os-file-name" }, node.name),
        h("span", { class: "os-file-meta" }, node.kind === "dir" ? "Folder" : formatSize(node.size)),
      );
      row.addEventListener("click", () => {
        list.querySelectorAll(".os-file-row").forEach((item) => item.setAttribute("aria-selected", "false"));
        row.setAttribute("aria-selected", "true");
        selected = node;
        status.textContent = node.name + (node.kind === "file" ? " · " + formatSize(node.size) : "");
      });
      row.addEventListener("dblclick", () => openNode(node));
      row.addEventListener("contextmenu", (event) => {
        event.preventDefault();
        selected = node;
        showMenu(event.clientX, event.clientY, [
          { label: "Open", run: () => openNode(node) },
          node.kind === "file" && WIN32_EXT.test(node.name) ? { label: "Run in Windows runtime", run: () => openApp("win32", { path: node.path }) } : null,
          node.kind === "file" ? { label: "Open in Studio", run: () => openApp("studio", { path: node.path }) } : null,
          node.kind === "file" ? { label: "Open in Notepad", run: () => openApp("notepad", { path: node.path }) } : null,
          node.kind === "file" ? { label: "Download", run: () => fs.downloadFile(node.path) } : null,
          "-",
          { label: "Rename", run: () => renameNode(node) },
          { label: "Delete", danger: true, run: () => deleteNode(node) },
        ].filter(Boolean));
      });
      list.append(row);
      count++;
    }
    status.textContent = count + (count === 1 ? " item" : " items");
  }

  async function openNode(node) {
    if (node.kind === "dir") return navigate(node.path);
    if (kindOf(node) === "image") return openApp("photos", { path: node.path });
    if (WIN32_EXT.test(node.name)) return openApp("win32", { path: node.path });
    if (STUDIO_EXT.test(node.name)) return openApp("studio", { path: node.path });
    openApp("notepad", { path: node.path });
    render();
  }

  async function renameNode(node) {
    const name = prompt("Rename to", node.name);
    if (!name) return;
    try {
      await fs.rename(node.path, name);
      render();
    } catch (error) {
      alert(error.message);
    }
  }

  async function deleteNode(node) {
    if (!confirm("Delete " + node.name + "?")) return;
    await fs.remove(node.path);
    render();
  }

  body.addEventListener("contextmenu", (event) => {
    if (event.target.closest(".os-file-row")) return;
    event.preventDefault();
    showMenu(event.clientX, event.clientY, [
      { label: "New folder", run: newFolder },
      { label: "New text file", run: newFile },
      { label: "Upload files…", run: () => upload.click() },
      "-",
      { label: "Refresh", run: render },
    ]);
  });

  const onFs = () => render();
  window.addEventListener("osfschange", onFs);
  api.window.addEventListener("oswindowclosed", () => window.removeEventListener("osfschange", onFs));

  render();
}

function buildNotepad(body, api, options) {
  let path = options.path || "";
  body.classList.add("os-app", "os-app-notepad");
  const textarea = h("textarea", { class: "os-notepad-text", spellcheck: "false", "aria-label": "Document" });
  const status = h("span", { class: "os-notepad-status" });
  const nameInput = h("input", { class: "os-notepad-path", value: path, placeholder: "/Documents/notes.txt", "aria-label": "File path" });

  const toolbar = h("div", { class: "os-notepad-toolbar" },
    nameInput,
    h("button", { type: "button", onclick: () => openFile() }, "Open"),
    h("button", { type: "button", onclick: () => saveFile() }, "Save"),
    h("button", { type: "button", onclick: () => saveFile(true) }, "Save as"),
    status,
  );

  body.append(toolbar, textarea);

  async function openFile() {
    const target = nameInput.value.trim();
    if (!target) return;
    try {
      textarea.value = await fs.readText(target);
      path = fs.normalize(target);
      nameInput.value = path;
      status.textContent = "Opened " + path;
      api.setTitle("Notepad — " + fs.baseName(path));
    } catch (error) {
      status.textContent = error.message;
    }
  }

  async function saveFile(forceNew) {
    let target = nameInput.value.trim();
    if (forceNew || !target) {
      target = prompt("Save as (full path)", path || "/Documents/untitled.txt");
      if (!target) return;
      nameInput.value = target;
    }
    await fs.writeText(target, textarea.value);
    path = fs.normalize(target);
    status.textContent = "Saved " + new Date().toLocaleTimeString();
    api.setTitle("Notepad — " + fs.baseName(path));
  }

  textarea.addEventListener("keydown", (event) => {
    if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "s") {
      event.preventDefault();
      saveFile();
    }
  });

  if (path) openFile();
  else setTimeout(() => textarea.focus(), 0);
}

function buildCalculator(body) {
  body.classList.add("os-app", "os-app-calc");
  const display = h("output", { class: "os-calc-display", "aria-live": "polite" }, "0");
  let expression = "";
  let justEvaluated = false;

  const grid = h("div", { class: "os-calc-grid" });
  const keys = [
    ["C", "clear"], ["⌫", "back"], ["%", "%"], ["÷", "/"],
    ["7"], ["8"], ["9"], ["×", "*"],
    ["4"], ["5"], ["6"], ["−", "-"],
    ["1"], ["2"], ["3"], ["+"],
    ["0"], ["."], ["±", "neg"], ["=", "equals"],
  ];
  for (const [label, action] of keys) {
    const button = h("button", { type: "button", class: action === "equals" ? "accent" : "", onclick: () => press(label, action) }, label);
    grid.append(button);
  }
  body.append(display, grid);

  function paint() {
    display.textContent = expression || "0";
  }

  function evaluate() {
    const safe = expression.replace(/×/g, "*").replace(/÷/g, "/").replace(/−/g, "-");
    if (!/^[-+*/%.()\d\s]+$/.test(safe)) return "Error";
    try {
      const value = Function('"use strict";return (' + safe.replace(/%/g, "/100") + ")")();
      if (!Number.isFinite(value)) return "Error";
      return String(Math.round(value * 1e12) / 1e12);
    } catch {
      return "Error";
    }
  }

  function press(label, action) {
    if (action === "clear") expression = "";
    else if (action === "back") expression = expression.slice(0, -1);
    else if (action === "equals") {
      expression = evaluate();
      justEvaluated = true;
      paint();
      return;
    } else if (action === "neg") {
      expression = expression.startsWith("-") ? expression.slice(1) : "-" + expression;
    } else {
      const symbol = label === "×" ? "*" : label === "÷" ? "/" : label === "−" ? "-" : label;
      if (justEvaluated && /[\d.]/.test(symbol)) expression = "";
      justEvaluated = false;
      expression += symbol;
    }
    justEvaluated = false;
    paint();
  }

  body.tabIndex = 0;
  body.addEventListener("keydown", (event) => {
    if (/^[0-9.+\-*/%()]$/.test(event.key)) {
      expression += event.key;
      paint();
    } else if (event.key === "Enter") {
      expression = evaluate();
      paint();
    } else if (event.key === "Backspace") {
      expression = expression.slice(0, -1);
      paint();
    } else if (event.key === "Escape") {
      expression = "";
      paint();
    }
  });
  setTimeout(() => display.focus(), 0);
}

const TERM_BANNER = [
  "   ___    __                     ",
  "  /   |  / /_  __  ____________ ",
  " / /| | / __ \\/ / / / ___/ ___/ ",
  "/ ___ |/ /_/ / /_/ (__  |__  )  ",
  "/_/  |_/_.___/\\__, /____/____/   ",
  "             /____/              ",
].join("\n").replace(/\s+$/gm, "");

const TERM_MACHINES = [
  { id: "linux", label: "Linux", note: VM_CONFIG.v86.note },
  { id: "ubuntu", label: "Ubuntu", note: VM_CONFIG.ubuntu.note },
  { id: "jslinux", label: "JSLinux", note: VM_CONFIG.jslinux.note },
  { id: "webvm", label: "WebVM", note: VM_CONFIG.webvm.note },
];

let v86Runtime = null;
let v86Image = null;

function loadV86Runtime() {
  if (window.V86) return Promise.resolve(window.V86);
  if (v86Runtime) return v86Runtime;
  v86Runtime = new Promise((resolve, reject) => {
    const script = document.createElement("script");
    script.src = VM_CONFIG.v86.script;
    script.async = true;
    script.addEventListener("load", () => (window.V86 ? resolve(window.V86) : reject(new Error("libv86.js loaded without exposing V86."))));
    script.addEventListener("error", () => reject(new Error("Could not load " + VM_CONFIG.v86.script)));
    document.head.append(script);
  }).catch((error) => {
    v86Runtime = null;
    throw error;
  });
  return v86Runtime;
}

function loadV86Image() {
  if (v86Image) return v86Image;
  v86Image = (async () => {
    const url = VM_CONFIG.v86.images[0];
    const response = await fetch(url, { cache: "force-cache" });
    if (!response.ok) throw new Error("Could not load " + url);
    return response.arrayBuffer();
  })().catch((error) => {
    v86Image = null;
    throw error;
  });
  return v86Image;
}

function buildTerminal(body, api) {
  body.classList.add("os-app", "os-app-terminal");

  const tabs = h("div", { class: "os-term-tabs", role: "tablist", "aria-label": "Terminal sessions" });
  const stage = h("div", { class: "os-term-stage" });
  const status = h("div", { class: "os-term-status", role: "status" });

  const output = h("pre", { class: "os-term-out", "aria-live": "polite" });
  const input = h("input", { class: "os-term-input", spellcheck: "false", autocomplete: "off", "aria-label": "Command" });
  const line = h("div", { class: "os-term-line" }, h("span", { class: "os-term-prompt" }, "~"), input);
  const shellPanel = h("section", { class: "os-term-panel", role: "tabpanel", id: "os-term-shell" },
    h("pre", { class: "os-term-banner", "aria-hidden": "true" }, TERM_BANNER),
    output,
    line,
  );

  stage.append(shellPanel);
  body.append(tabs, stage, status);

  const panels = new Map([["shell", shellPanel]]);
  let active = "shell";
  let machineFrame = null;
  let machineEmulator = null;
  let bootToken = 0;
  let cwd = "/";
  const history = [];
  let historyIndex = 0;

  function setStatus(text) {
    status.textContent = text || "";
  }

  function prompt() {
    line.firstChild.textContent = cwd + " $";
  }

  function print(text) {
    output.append(document.createTextNode(text + "\n"));
    output.scrollTop = output.scrollHeight;
  }

  print("Abyss terminal · `help` for commands · `vm linux` boots a Linux machine here");

  function ensurePanel(id) {
    let panel = panels.get(id);
    if (panel) return panel;
    panel = h("section", { class: "os-term-panel", role: "tabpanel", id: "os-term-" + id, hidden: true },
      h("div", { class: "os-term-vm" }));
    panels.set(id, panel);
    stage.append(panel);
    return panel;
  }

  function stopMachine() {
    bootToken += 1;
    if (machineFrame) {
      machineFrame.remove();
      machineFrame = null;
    }
    if (machineEmulator) {
      const machine = machineEmulator;
      machineEmulator = null;
      try {
        machine.destroy();
      } catch {}
    }
  }

  function mountFrame(vm, src, label) {
    const overlay = vm.querySelector(".os-term-vm-overlay");
    const frame = h("iframe", {
      class: "os-term-vm-frame",
      title: label + " virtual machine",
      allow: "clipboard-write",
      referrerpolicy: "no-referrer",
      src,
    });
    frame.addEventListener("load", () => {
      if (overlay && overlay.parentNode === vm) overlay.remove();
      setStatus(label + " is running · the console is inside this window");
      try {
        frame.focus({ preventScroll: true });
      } catch {}
    });
    if (overlay) overlay.remove();
    vm.append(frame);
    machineFrame = frame;
    setStatus("Connecting to " + label + "…");
  }

  function launchOverlay(vm, buttonLabel, onClick) {
    const overlay = h("div", { class: "os-term-vm-overlay" },
      h("b", null, VM_CONFIG.webvm.label + " runs Debian in CheerpX"),
      h("p", null, "It downloads a multi-hundred-megabyte disk, so it only starts when you say so."),
      h("button", {
        type: "button",
        class: "os-term-launch",
        onclick: () => {
          overlay.remove();
          mountFrame(vm, onClick(), VM_CONFIG.webvm.label);
        },
      }, buttonLabel),
    );
    vm.append(overlay);
    setStatus("WebVM is idle · launch it to connect");
  }

  async function bootLinux(vm, token) {
    const screen = h("div", { class: "os-term-vm-screen", tabindex: "0" });
    const title = h("b", null, "Booting Linux");
    const detail = h("p", null, "The 5.4 MiB image is served from this site.");
    const overlay = h("div", { class: "os-term-vm-overlay" }, title, detail);
    vm.append(screen, overlay);
    setStatus("Loading the Linux machine…");

    try {
      const [V86, image] = await Promise.all([loadV86Runtime(), loadV86Image()]);
      if (token !== bootToken) return;
      const config = VM_CONFIG.v86;
      const [bios, vgabios] = await Promise.all([
        fetch(config.bios, { cache: "force-cache" }).then((response) => response.arrayBuffer()),
        fetch(config.vgabios, { cache: "force-cache" }).then((response) => response.arrayBuffer()),
      ]);
      if (token !== bootToken) return;

      screen.innerHTML = '<div style="white-space: pre; font: 14px/14px ui-monospace, Menlo, Consolas, monospace; text-align: left"></div><canvas></canvas>';
      machineEmulator = new V86({
        wasm_path: config.wasm,
        memory_size: config.memoryMB * 1024 * 1024,
        vga_memory_size: config.vgaMemoryMB * 1024 * 1024,
        screen_container: screen,
        bios: { buffer: bios },
        vga_bios: { buffer: vgabios },
        cdrom: { buffer: image },
        autostart: true,
      });
      screen.addEventListener("pointerdown", () => screen.focus());

      const started = Date.now();
      await new Promise((resolve, reject) => {
        const timer = setInterval(() => {
          if (token !== bootToken) {
            clearInterval(timer);
            reject(new Error("Boot cancelled."));
            return;
          }
          const guest = screen.querySelector("div");
          const text = guest ? (guest.textContent || "").trim() : "";
          const painted = /[#$%]\s*$/.test(text) || text.length > 4000 || (text.length > 0 && Date.now() - started > 8000);
          if (painted) {
            clearInterval(timer);
            resolve();
          } else if (Date.now() - started > 35000) {
            clearInterval(timer);
            reject(new Error("The machine did not paint its screen within 35s."));
          }
        }, 400);
      });
      if (token !== bootToken) return;

      overlay.remove();
      screen.focus({ preventScroll: true });
      setStatus("Linux is running · click the screen and type");
    } catch (error) {
      if (token !== bootToken) return;
      title.textContent = "Linux could not start";
      detail.textContent = (error && error.message) || "Unknown emulator error.";
      setStatus("");
    }
  }

  function startMachine(id) {
    stopMachine();
    const token = ++bootToken;
    const panel = ensurePanel(id);
    for (const [key, item] of panels) item.hidden = key !== id;
    const vm = panel.querySelector(".os-term-vm");
    vm.replaceChildren();

    if (id === "linux") {
      void bootLinux(vm, token);
      return;
    }
    if (id === "webvm") {
      launchOverlay(vm, "Launch WebVM", () => VM_CONFIG.webvm.src);
      return;
    }
    const src = id === "ubuntu" ? VM_CONFIG.ubuntu.src : VM_CONFIG.jslinux.remote;
    vm.append(h("div", { class: "os-term-vm-overlay" }, h("b", null, "Connecting to " + TERM_MACHINES.find((m) => m.id === id).label), h("p", null, "The console loads inside this window.")));
    setStatus("Connecting to " + id + "…");
    mountFrame(vm, src, TERM_MACHINES.find((m) => m.id === id).label);
  }

  function select(id) {
    if (id !== "shell" && !TERM_MACHINES.some((machine) => machine.id === id)) return false;
    if (id === active) {
      if (id === "shell") input.focus();
      return true;
    }
    active = id;
    for (const tab of tabs.children) tab.setAttribute("aria-selected", String(tab.dataset.session === id));
    if (id === "shell") {
      stopMachine();
      for (const [key, panel] of panels) panel.hidden = key !== "shell";
      setStatus("");
      input.focus();
      return true;
    }
    startMachine(id);
    return true;
  }

  async function run(raw) {
    const command = raw.trim();
    if (!command) return;
    history.push(command);
    historyIndex = history.length;
    print(cwd + " $ " + command);
    const [name, ...args] = command.split(/\s+/);
    const rest = args.join(" ");
    try {
      switch (name) {
        case "help":
          print("help · ls [dir] · cd <dir> · pwd · cat <file> · mkdir <dir> · touch <file>");
          print("echo <text> > <file> · rm <path> · open <app|file> · date · clear");
          print("vm — list machines · vm <linux|ubuntu|jslinux|webvm> — boot one in this window");
          break;
        case "vm": {
          if (!args.length) {
            print("vm <machine> boots a machine without leaving the terminal:");
            for (const machine of TERM_MACHINES) print("  " + machine.id.padEnd(8) + machine.note);
            break;
          }
          const machine = TERM_MACHINES.find((item) => item.id === args[0].toLowerCase());
          if (!machine) {
            print("vm: unknown machine: " + args[0]);
            break;
          }
          select(machine.id);
          print("booting " + machine.label + "…");
          break;
        }
        case "shell":
          select("shell");
          break;
        case "ls": {
          const nodes = await fs.list(rest || cwd);
          print(nodes.length ? nodes.map((n) => (n.kind === "dir" ? n.name + "/" : n.name)).join("   ") : "(empty)");
          break;
        }
        case "pwd":
          print(cwd);
          break;
        case "cd": {
          const target = fs.normalize(rest || "/");
          const node = await fs.stat(target);
          if (node && node.kind === "dir") {
            cwd = target;
            prompt();
          } else print("cd: no such directory: " + rest);
          break;
        }
        case "cat": {
          print(await fs.readText(fs.normalize(rest || "")));
          break;
        }
        case "mkdir":
          await fs.mkdir(fs.normalize(fs.join(cwd, rest)));
          print("created " + rest);
          break;
        case "touch":
          await fs.writeText(fs.normalize(fs.join(cwd, rest)), "");
          break;
        case "echo": {
          const match = rest.match(/^(.*?)\s*>\s*(\S+)$/);
          if (match) {
            await fs.writeText(fs.normalize(fs.join(cwd, match[2])), match[1].replace(/^["']|["']$/g, ""));
            print("wrote " + match[2]);
          } else print(rest);
          break;
        }
        case "rm": {
          await fs.remove(fs.normalize(fs.join(cwd, rest)));
          print("removed " + rest);
          break;
        }
        case "open": {
          const target = fs.normalize(fs.join(cwd, rest));
          const node = await fs.stat(target);
          if (node) openApp(node.kind === "dir" ? "files" : "notepad", { path: target });
          else openApp(rest, {});
          break;
        }
        case "date":
          print(new Date().toString());
          break;
        case "clear":
          output.textContent = "";
          break;
        default:
          print(name + ": command not found");
      }
    } catch (error) {
      print("error: " + (error.message || error));
    }
  }

  input.addEventListener("keydown", (event) => {
    if (event.key === "Enter") {
      const value = input.value;
      input.value = "";
      run(value);
    } else if (event.key === "ArrowUp") {
      event.preventDefault();
      if (historyIndex > 0) input.value = history[--historyIndex];
    } else if (event.key === "ArrowDown") {
      event.preventDefault();
      if (historyIndex < history.length - 1) input.value = history[++historyIndex];
      else input.value = "";
    }
  });
  line.addEventListener("click", () => input.focus());
  // Clicking anywhere in the shell session puts the cursor back on the prompt,
  // the way a real terminal grabs focus on a click.
  shellPanel.addEventListener("click", (event) => {
    if (event.target.closest("a, button, input")) return;
    input.focus();
  });

  for (const session of [{ id: "shell", label: "Shell" }, ...TERM_MACHINES]) {
    const tab = h("button", {
      class: "os-term-tab",
      type: "button",
      role: "tab",
      id: "os-term-tab-" + session.id,
      "aria-selected": String(session.id === "shell"),
      "aria-controls": "os-term-" + session.id,
      dataset: { session: session.id },
      title: session.note || "Local shell",
    }, session.label);
    tab.addEventListener("click", () => select(session.id));
    tabs.append(tab);
  }

  if (api && api.window) api.window.addEventListener("oswindowclosed", stopMachine);
  window.addEventListener("pagehide", stopMachine);

  prompt();
  setTimeout(() => input.focus(), 0);
}

function buildPhotos(body, api, options) {
  body.classList.add("os-app", "os-app-photos");
  const image = h("img", { class: "os-photos-image", alt: fs.baseName(options.path || "") });
  const bar = h("div", { class: "os-photos-bar" }, h("span", { text: options.path || "" }),
    h("button", { type: "button", onclick: () => fs.downloadFile(options.path) }, "Download"));
  body.append(bar, image);
  fs.objectUrl(options.path).then((url) => {
    if (!url) {
      body.append(h("p", { class: "os-empty" }, "Image not found."));
      return;
    }
    image.src = url;
  });
}

const NIMBUS_START_URL_KEY = "os_nimbus_url";

function nimbusSavedUrl() {
  try {
    return localStorage.getItem(NIMBUS_START_URL_KEY) || "";
  } catch {
    return "";
  }
}

function saveNimbusUrl(value) {
  try {
    if (value) localStorage.setItem(NIMBUS_START_URL_KEY, value);
  } catch {}
}

const NIMBUS_STREAM_SERVICES = [
  {
    name: "Fortnite",
    hint: "Xbox Cloud Gaming — free with a Microsoft account, 1 hour sessions",
    url: "https://www.xbox.com/play/games/fortnite/BT5P2X999VH2",
  },
  {
    name: "Xbox Cloud Gaming",
    hint: "Full cloud library on the same free account",
    url: "https://www.xbox.com/play",
  },
  {
    name: "GeForce NOW",
    hint: "Free tier with queues, Fortnite and more",
    url: "https://play.geforcenow.com/",
  },
];

function buildNimbus(body, api) {
  body.classList.add("os-app", "os-app-nimbus");

  const input = h("input", {
    class: "os-nimbus-url",
    type: "text",
    spellcheck: "false",
    autocomplete: "off",
    "aria-label": "Game address",
    placeholder: "https://poki.com/",
    value: nimbusSavedUrl(),
  });
  const startButton = h("button", { type: "submit", class: "os-btn" }, "Start");
  const endButton = h("button", { type: "button", class: "os-btn", hidden: true }, "End session");
  const fullButton = h("button", { type: "button", class: "os-btn", hidden: true }, "Full screen");
  const status = h("p", { class: "os-nimbus-status" }, "Checking the cloud…");
  const empty = h(
    "div",
    { class: "os-nimbus-empty" },
    h("b", null, "Nimbus"),
    h("span", null, "Play any web game in a cloud computer. The game runs remotely, so nothing is installed on this device."),
  );
  const frame = h("iframe", {
    class: "os-nimbus-frame",
    title: "Nimbus cloud computer",
    allow: "clipboard-read; clipboard-write; fullscreen; gamepad; autoplay; encrypted-media",
    allowfullscreen: true,
    referrerpolicy: "no-referrer",
    hidden: true,
  });
  const stage = h("div", { class: "os-nimbus-stage" }, empty, frame);
  const bar = h("form", { class: "os-nimbus-bar" }, input, startButton, endButton, fullButton);
  const services = h(
    "div",
    { class: "os-nimbus-services" },
    h("span", { class: "os-nimbus-services-label" }, "Fortnite and other big titles stream from the service that hosts them:"),
    NIMBUS_STREAM_SERVICES.map((service) =>
      h(
        "a",
        {
          class: "os-nimbus-service",
          href: service.url,
          target: "_blank",
          rel: "noopener noreferrer",
          onclick: () => setStatus(service.name + " opened in its own window — sign in there and it plays."),
        },
        h("b", null, service.name),
        h("span", null, service.hint),
      ),
    ),
  );

  body.append(bar, status, stage, services);

  let session = null;
  let busy = false;
  let ended = false;

  function setStatus(text, tone) {
    status.textContent = text;
    if (tone) status.dataset.tone = tone;
    else delete status.dataset.tone;
  }

  function showStage(open) {
    frame.hidden = !open;
    empty.hidden = open;
    endButton.hidden = !open;
    fullButton.hidden = !open;
  }

  fetch("/api/nimbus", { headers: { Accept: "application/json" }, cache: "no-store" })
    .then((response) => (response.ok ? response.json() : null))
    .then((data) => {
      if (!data) return setStatus("The cloud computer service is not available in this build.", "warn");
      if (!data.configured)
        return setStatus(
          "Cloud computers are not configured on this server (" +
            (data.mode === "test" ? "HYPERBEAM_API_KEY_TEST" : "HYPERBEAM_API_KEY_LIVE") +
            " is empty).",
          "warn",
        );
      setStatus(
        data.mode === "test"
          ? "Ready — local development uses the Hyperbeam test key."
          : "Ready — this site uses the Hyperbeam live key.",
      );
    })
    .catch(() => setStatus("The cloud computer service could not be reached. Start the site with npm run dev.", "warn"));

  async function start(event) {
    event.preventDefault();
    if (busy) return;
    busy = true;
    startButton.disabled = true;
    setStatus("Starting a cloud computer…");
    try {
      const response = await fetch("/api/nimbus/session", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ startUrl: input.value.trim() }),
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data.error || "The cloud computer could not be started.");
      saveNimbusUrl(input.value.trim());
      session = data;
      frame.src = data.embedUrl;
      showStage(true);
      setStatus(
        "Connected" + (data.mode === "test" ? " (test key)" : "") + " — click the screen to send keyboard and mouse.",
      );
    } catch (error) {
      showStage(false);
      setStatus(String((error && error.message) || error), "warn");
    } finally {
      busy = false;
      startButton.disabled = false;
    }
  }

  function end(reason) {
    const current = session;
    session = null;
    frame.removeAttribute("src");
    showStage(false);
    if (!current) {
      if (reason) setStatus(reason);
      return;
    }
    setStatus("Session ended. Start another when you want.");
    fetch("/api/nimbus/session/" + encodeURIComponent(current.sessionId), {
      method: "DELETE",
      keepalive: true,
    }).catch(() => {});
  }

  function endOnce() {
    if (ended) return;
    ended = true;
    if (session) end();
  }

  bar.addEventListener("submit", start);
  endButton.addEventListener("click", () => end());
  fullButton.addEventListener("click", () => {
    if (!stage.requestFullscreen) return setStatus("This browser cannot open the cloud screen full screen.", "warn");
    stage.requestFullscreen().catch(() => setStatus("Full screen was blocked by the browser.", "warn"));
  });
  frame.addEventListener("load", () => {
    if (session) setStatus("Connected — click the screen to send keyboard and mouse.");
  });

  window.addEventListener("pagehide", endOnce);
  if (api && api.window)
    api.window.addEventListener("oswindowclosed", () => {
      window.removeEventListener("pagehide", endOnce);
      endOnce();
    }, { once: true });
}

function accentFromStorage() {
  try {
    return localStorage.getItem("os_accent") || "";
  } catch {
    return "";
  }
}

export function applyAccent(color) {
  if (!color) return;
  document.documentElement.style.setProperty("--accent", color);
  document.body.style.setProperty("--cs-accent", color);
  try {
    localStorage.setItem("os_accent", color);
  } catch {}
}

function buildSettings(body, api) {
  body.classList.add("os-app", "os-app-settings");
  const wallpapers = (window.UBG && window.UBG.wallpapers) || {};
  const current = (window.UBG && window.UBG.settings && window.UBG.settings.wallpaper) || "anime-gojo";
  const lockApi = window.AbyssShell || {};

  const wallGrid = h("div", { class: "os-wallpaper-grid" });
  for (const [key, meta] of Object.entries(wallpapers)) {
    const swatch = h("button", { type: "button", class: "os-wallpaper" + (key === current ? " on" : ""), dataset: { wallpaperKey: key } },
      h("span", { class: "os-wallpaper-preview", dataset: { bgs: key } }),
      h("b", null, meta.name || key));
    swatch.addEventListener("click", () => {
      if (window.UBG && window.UBG.setWallpaper) window.UBG.setWallpaper(key);
      wallGrid.querySelectorAll(".os-wallpaper").forEach((item) => item.classList.toggle("on", item === swatch));
    });
    wallGrid.append(swatch);
  }

  const accents = ["#0a84ff", "#4c8dff", "#5aa9ff", "#2b2b2b", "#767676", "#9a9a9a", "#c8c8ce"];
  const accentRow = h("div", { class: "os-accent-row" });
  const savedAccent = accentFromStorage();
  for (const color of accents) {
    const dot = h("button", { type: "button", class: "os-accent" + (savedAccent === color ? " on" : ""), style: "--swatch:" + color, "aria-label": color, onclick: () => {
      applyAccent(color);
      accentRow.querySelectorAll(".os-accent").forEach((item) => item.classList.toggle("on", item === dot));
    } });
    accentRow.append(dot);
  }

  const reset = h("button", { type: "button", class: "os-btn", onclick: () => {
    try {
      localStorage.removeItem("os_window_geometry");
      localStorage.removeItem("os_window_geometry_v2");
    } catch {}
    location.reload();
  } }, "Reset window positions");

  const storageNote = h("p", { class: "os-settings-note" });
  const storageActions = h("div", { class: "os-settings-actions" });
  function signOut() {
    const auth = window.UBG_SUPABASE && window.UBG_SUPABASE.auth;
    if (!auth || !auth.signOut) return;
    try {
      const result = auth.signOut();
      if (result && typeof result.catch === "function") result.catch(() => {});
    } catch {}
  }

  function paintStorage() {
    const state = fs.storage();
    storageActions.textContent = "";
    if (state.mode === "account") {
      storageNote.textContent = state.error
        ? "Signed in as " + state.user.email + " — " + state.error
        : state.pending
          ? "Signed in as " + state.user.email + " — saving " + state.pending + " change" + (state.pending === 1 ? "" : "s") + "…"
          : "Signed in as " + state.user.email + " — files save to your account and follow you to other devices.";
      storageActions.append(
        h("button", { type: "button", class: "os-btn", onclick: () => fs.flush() }, "Save now"),
        h("button", { type: "button", class: "os-btn", onclick: signOut }, "Sign out"),
      );
    } else if (state.mode === "account-loading") {
      storageNote.textContent = "Signing in — loading the desktop saved to " + (state.user.email || "your account") + "…";
    } else if (state.user && state.error) {
      storageNote.textContent = "Signed in as " + state.user.email + " but the desktop could not be loaded: " + state.error;
      storageActions.append(
        h("button", { type: "button", class: "os-btn", onclick: () => location.reload() }, "Try again"),
        h("button", { type: "button", class: "os-btn", onclick: signOut }, "Sign out"),
      );
    } else {
      storageNote.textContent = "Not signed in — this desktop is temporary. Files stay in this tab and are cleared when you reload.";
      storageActions.append(h("a", { class: "os-btn", href: "#account" }, "Sign in to save your desktop"));
    }
  }

  paintStorage();
  const onStorage = () => paintStorage();
  window.addEventListener("osfsstorage", onStorage);
  if (api && api.window) api.window.addEventListener("oswindowclosed", () => window.removeEventListener("osfsstorage", onStorage));

  const themeSection = window.OSThemes && window.OSThemes.mountPicker
    ? window.OSThemes.mountPicker()
    : null;

  const lockStatus = h("p", { class: "os-settings-note", role: "status" });
  const identity = h("p", { class: "os-settings-user" });
  const nameInput = h("input", { class: "os-settings-input", type: "text", maxlength: "40", "aria-label": "Display name" });
  const passwordInput = h("input", { class: "os-settings-input", type: "password", placeholder: "Password", "aria-label": "Lock screen password", autocomplete: "new-password" });
  const sessionSelect = h("select", { class: "os-settings-select", "aria-label": "Session" },
    h("option", { value: "ubuntu" }, "Ubuntu"),
    h("option", { value: "ubuntu-xorg" }, "Ubuntu on Xorg"),
    h("option", { value: "abyss" }, "Abyss Desktop"));
  const initialUser = lockApi.user ? lockApi.user() : { name: "Abyss User", username: "abyss", uid: "1000" };
  nameInput.value = initialUser.name;
  if (lockApi.session) sessionSelect.value = lockApi.session();

  function paintLockInfo() {
    const currentUser = lockApi.user ? lockApi.user() : initialUser;
    identity.textContent = currentUser.username + " · User ID " + currentUser.uid;
    const hasPassword = lockApi.hasPassword ? lockApi.hasPassword() : false;
    lockStatus.textContent = hasPassword ? "A password is set for the lock screen." : "No password is set. The lock screen opens directly.";
    passwordInput.placeholder = hasPassword ? "New password" : "Set a password";
  }
  paintLockInfo();

  const saveName = h("button", { type: "button", class: "os-btn", onclick: () => {
    if (lockApi.saveName) nameInput.value = lockApi.saveName(nameInput.value);
    paintLockInfo();
    lockStatus.textContent = "Display name saved.";
  } }, "Save name");
  const savePassword = h("button", { type: "button", class: "os-btn primary", onclick: () => {
    if (!passwordInput.value) {
      lockStatus.textContent = "Type a password first.";
      passwordInput.focus();
      return;
    }
    if (!lockApi.setPassword) return;
    lockApi.setPassword(passwordInput.value).then(() => {
      passwordInput.value = "";
      paintLockInfo();
      lockStatus.textContent = "Password saved for the lock screen.";
    });
  } }, "Save password");
  const clearPassword = h("button", { type: "button", class: "os-btn", onclick: () => {
    if (lockApi.clearPassword) lockApi.clearPassword();
    passwordInput.value = "";
    paintLockInfo();
    lockStatus.textContent = "Password removed. The lock screen opens directly.";
  } }, "Remove password");
  sessionSelect.addEventListener("change", () => {
    if (lockApi.setSession) lockApi.setSession(sessionSelect.value);
    lockStatus.textContent = "Session set to " + sessionSelect.options[sessionSelect.selectedIndex].text + ".";
  });
  const lockNow = h("button", { type: "button", class: "os-btn primary", onclick: () => {
    if (lockApi.lock) lockApi.lock();
  } }, "Lock now");

  const lockSection = h("section", { class: "os-settings-section" },
    h("h2", null, "Lock screen"),
    h("div", { class: "os-settings-field" },
      h("label", null, "Display name"),
      h("div", { class: "os-settings-row" }, nameInput, saveName)),
    identity,
    h("div", { class: "os-settings-field" },
      h("label", null, "Password"),
      h("div", { class: "os-settings-row" }, passwordInput, savePassword, clearPassword)),
    h("div", { class: "os-settings-field" },
      h("label", null, "Session"),
      h("div", { class: "os-settings-row" }, sessionSelect, lockNow)),
    lockStatus
  );

  const creditsSection = h("section", { class: "os-settings-section os-settings-credits" },
    h("h2", null, "Credits"),
    h("p", null, "Ubuntu desktop design is inspired by Ubuntu 20.04 by Canonical Ltd. and the web Ubuntu clone by Vivek Patel at vivek9patel.github.io."),
    h("p", { class: "os-settings-note" }, "Abyss is an independent project and is not affiliated with Canonical or the Ubuntu project.")
  );

  body.append(
    h("header", { class: "os-settings-head" },
      h("h1", null, "Settings"),
      h("p", null, "Desktop appearance, session and lock screen")),
    h("section", { class: "os-settings-section" }, h("h2", null, "Background"), wallGrid),
    h("section", { class: "os-settings-section" }, h("h2", null, "Accent colour"), accentRow),
    ...(themeSection ? [themeSection] : []),
    lockSection,
    h("section", { class: "os-settings-section" }, h("h2", null, "Windows"), reset,
      h("a", { class: "os-btn", href: "#settings" }, "Open full site settings")),
    h("section", { class: "os-settings-section" }, h("h2", null, "Files & storage"), storageNote, storageActions),
    creditsSection,
    h("p", { class: "os-settings-note os-settings-tail" }, "Backgrounds, accent and installed themes are remembered on this device.")
  );
}

const STUDIO_EXT = /\.(html?|css|m?js|jsx|tsx?|json|md|txt|svg|xml|ya?ml)$/i;
const WIN32_EXT = /\.(exe|com|zip)$/i;
const MONACO_BASE = "https://cdn.jsdelivr.net/npm/monaco-editor@0.52.2/min/vs";
let monacoPromise = null;

function monacoLanguage(name) {
  const ext = (name.split(".").pop() || "").toLowerCase();
  return ({
    html: "html", htm: "html", css: "css", js: "javascript", mjs: "javascript", cjs: "javascript",
    jsx: "javascript", ts: "typescript", tsx: "typescript", json: "json", md: "markdown",
    svg: "xml", xml: "xml", yml: "yaml", yaml: "yaml", txt: "plaintext",
  })[ext] || "plaintext";
}

function loadMonaco() {
  if (monacoPromise) return monacoPromise;
  monacoPromise = new Promise((resolve) => {
    if (window.monaco) return resolve(window.monaco);
    let settled = false;
    const done = (value) => {
      if (!settled) {
        settled = true;
        resolve(value);
      }
    };
    setTimeout(() => done(null), 8000);
    const start = () => {
      try {
        window.require.config({ paths: { vs: MONACO_BASE } });
        window.require(["vs/editor/editor.main"], () => done(window.monaco), () => done(null));
      } catch {
        done(null);
      }
    };
    if (window.require && window.require.config) return start();
    const script = document.createElement("script");
    script.src = MONACO_BASE + "/loader.js";
    script.onload = start;
    script.onerror = () => done(null);
    document.head.append(script);
  });
  return monacoPromise;
}

const CHROME_ENGINES = [
  { id: "fusion", label: "Fusion" },
  { id: "v2", label: "Scramjet v2" },
  { id: "v1", label: "Scramjet v1" },
  { id: "ultraviolet", label: "Ultraviolet" },
  { id: "dynamic", label: "Dynamic" },
  { id: "aero", label: "Aero" },
  { id: "holywisp", label: "HolyWisp" },
  { id: "sherpa", label: "Sherpa" },
  { id: "direct", label: "Direct" },
];
const CHROME_HOME_URL = "https://www.google.com/";
const VSCODE_EMBED_URL = "https://github1s.com/akilesh-him/Abyss/blob/HEAD";

function buildVSCode(body) {
  body.classList.add("os-app", "os-app-vscode");
  const frame = h("iframe", {
    class: "os-vscode-frame",
    src: VSCODE_EMBED_URL,
    title: "Visual Studio Code",
    frameborder: "0",
  });
  body.append(frame);
}

function buildChrome(body) {
  body.classList.add("os-app", "os-app-chrome");
  const proxy = window.SlipstreamProxy;
  const input = h("input", {
    id: "chrome-url-bar",
    class: "os-chrome-url",
    type: "url",
    value: "https://www.google.com",
    spellcheck: "false",
    autocomplete: "off",
    "aria-label": "Address bar",
  });
  const refresh = h("button", { type: "button", class: "os-chrome-btn", "aria-label": "Reload", title: "Reload" },
    h("img", { src: "os/icons/chrome_refresh.svg", alt: "", draggable: "false" }));
  const home = h("button", { type: "button", class: "os-chrome-btn", "aria-label": "Home", title: "Home" },
    h("img", { src: "os/icons/chrome_home.svg", alt: "", draggable: "false" }));
  const engine = h("select", { class: "os-chrome-engine", "aria-label": "Proxy engine", title: "Proxy engine" },
    ...CHROME_ENGINES.map((item) => h("option", { value: item.id }, item.label)));
  let currentEngine = "fusion";
  try {
    if (proxy && typeof proxy.getEngine === "function") currentEngine = proxy.getEngine() || "fusion";
  } catch {}
  if (!CHROME_ENGINES.some((item) => item.id === currentEngine)) currentEngine = "fusion";
  engine.value = currentEngine;
  const bar = h("div", { class: "os-chrome-bar" }, refresh, home, input, engine);
  const status = h("p", { class: "os-chrome-status", role: "status", hidden: true });
  const frame = h("iframe", {
    id: "chrome-screen",
    class: "os-chrome-screen",
    title: "Ubuntu Chrome Url",
    frameborder: "0",
    allow: "fullscreen; autoplay; clipboard-write; encrypted-media",
  });
  body.append(bar, frame, status);

  let currentUrl = CHROME_HOME_URL;
  let displayUrl = "https://www.google.com";
  let client = null;
  input.value = displayUrl;

  function showError(message) {
    status.hidden = false;
    status.textContent = "This page could not be opened through the proxy. " + (message || "");
  }

  /* Every page and search goes through the Abyss proxy engine. */
  function load(url) {
    if (!proxy || typeof proxy.createFrame !== "function") {
      showError("The proxy is not available.");
      return;
    }
    status.hidden = true;
    if (client) {
      try {
        client.go(url);
        return;
      } catch {
        client = null;
      }
    }
    proxy.createFrame(frame, url)
      .then((created) => {
        client = created;
        if (typeof client.addEventListener === "function") {
          client.addEventListener("urlchange", (event) => {
            if (!event || !event.url) return;
            currentUrl = String(event.url);
          });
        }
        client.go(url);
      })
      .catch((error) => showError(error && error.message ? error.message : String(error)));
  }

  function go(url, shown) {
    currentUrl = url;
    displayUrl = shown;
    input.value = shown;
    load(url);
  }

  refresh.addEventListener("click", () => { load(currentUrl); });
  home.addEventListener("click", () => { go(CHROME_HOME_URL, "https://www.google.com"); });
  engine.addEventListener("change", () => {
    const next = engine.value;
    try {
      proxy.setEngine(next);
    } catch (error) {
      engine.value = currentEngine;
      showError(error && error.message ? error.message : String(error));
      return;
    }
    currentEngine = next;
    client = null;
    load(currentUrl);
  });
  input.addEventListener("input", () => { displayUrl = input.value; });
  input.addEventListener("keydown", (event) => {
    if (event.key !== "Enter") return;
    const typed = input.value.trim();
    if (!typed) return;
    let url = typed;
    if (!/^https?:\/\//i.test(url)) {
      const looksLikeUrl = /^[\w-]+(?:\.[\w-]+)+(?::\d+)?(?:[/?#].*)?$/.test(url);
      url = looksLikeUrl
        ? "https://" + url
        : "https://www.google.com/search?q=" + encodeURIComponent(typed);
    }
    let shown = url;
    if (/^(https?:\/\/)?(www\.)?google\.[a-z.]+\/?$/i.test(typed)) {
      url = CHROME_HOME_URL;
      shown = "https://www.google.com";
    }
    go(url, shown);
    input.blur();
  });

  load(currentUrl);
}

function buildStudio(body, api, options = {}) {
  const starter = "// Studio — in-site code editor\n// Write code here, then press Run.\n\nconsole.log(\"Hello from Abyss\");\n";
  let path = options.path || "/Documents/untitled.js";
  body.classList.add("os-app", "os-app-studio");
  const pathInput = h("input", { class: "os-studio-path", value: path, "aria-label": "File path" });
  const status = h("span", { class: "os-studio-status" }, "loading editor…");
  const editorHost = h("div", { class: "os-studio-editor" });
  const textarea = h("textarea", { class: "os-studio-textarea", spellcheck: "false", "aria-label": "Code" });
  const consoleOut = h("pre", { class: "os-studio-console", "aria-live": "polite" });
  const frame = h("iframe", { class: "os-studio-frame", sandbox: "allow-scripts allow-forms allow-modals allow-popups", title: "Preview" });
  const target = h("select", { class: "os-studio-target", "aria-label": "Run target" },
    h("option", { value: "html" }, "Preview"),
    h("option", { value: "code" }, "Code"));

  editorHost.append(textarea);
  body.append(
    h("div", { class: "os-studio-toolbar" },
      pathInput,
      h("button", { type: "button", onclick: () => openFromPath() }, "Open"),
      h("button", { type: "button", onclick: () => save() }, "Save"),
      target,
      h("button", { type: "button", class: "accent", onclick: () => run() }, "Run"),
      h("a", { class: "os-studio-link", href: "ide.html", target: "_blank", rel: "noopener" }, "Dev workspace"),
      status),
    h("div", { class: "os-studio-split" }, editorHost, h("div", { class: "os-studio-output" }, frame, consoleOut)),
  );

  let editor = null;
  let value = "";

  function setStatus(text) {
    status.textContent = text;
  }

  function getValue() {
    return editor ? editor.getValue() : textarea.value;
  }

  async function openFromPath() {
    const next = pathInput.value.trim();
    if (!next) return;
    try {
      value = await fs.readText(next);
      path = fs.normalize(next);
      pathInput.value = path;
      if (editor) {
        window.monaco.editor.setModelLanguage(editor.getModel(), monacoLanguage(path));
        editor.setValue(value);
      } else {
        textarea.value = value;
      }
      api.setTitle("Studio — " + fs.baseName(path));
      setStatus("Opened " + path);
    } catch (error) {
      setStatus(error.message);
    }
  }

  async function save() {
    const destination = pathInput.value.trim() || path;
    if (!destination) return;
    await fs.writeText(destination, getValue());
    path = fs.normalize(destination);
    pathInput.value = path;
    api.setTitle("Studio — " + fs.baseName(path));
    setStatus("Saved " + new Date().toLocaleTimeString());
  }

  function setPreview(html) {
    frame.hidden = false;
    frame.srcdoc = html;
  }

  function log(line, kind) {
    const entry = document.createElement("div");
    entry.className = "os-studio-log" + (kind ? " " + kind : "");
    entry.textContent = line;
    consoleOut.append(entry);
    consoleOut.scrollTop = consoleOut.scrollHeight;
  }

  const bridge =
    "<script>(function(){var post=function(t,a){try{parent.postMessage({__studio:1,t:t,a:a},\"*\")}catch(e){}};" +
    "[\"log\",\"info\",\"warn\",\"error\"].forEach(function(k){var o=console[k];console[k]=function(){var a=[].slice.call(arguments).map(function(x){try{return typeof x===\"object\"?JSON.stringify(x):String(x)}catch(e){return String(x)}});post(k,a);o.apply(console,arguments)}});" +
    "window.addEventListener(\"error\",function(e){post(\"error\",[e.message+\" (line \"+e.lineno+\")\"])});" +
    "window.addEventListener(\"unhandledrejection\",function(e){post(\"error\",[\"Unhandled: \"+e.reason])});" +
    "})();<\/script>";

  function run() {
    consoleOut.textContent = "";
    const source = getValue();
    const name = (pathInput.value || path).toLowerCase();
    const mode = target.value === "code" ? "code" : "preview";
    if (mode === "code") {
      frame.hidden = true;
      try {
        if (/\.json$/.test(name)) log(JSON.stringify(JSON.parse(source), null, 2));
        else if (/\.m?js$/.test(name)) new Function('"use strict";' + source)();
        else log("Nothing to execute for this file type.");
      } catch (error) {
        log(String(error && error.message ? error.message : error), "error");
      }
      return;
    }
    if (/\.html?$/.test(name) || source.trimStart().startsWith("<")) {
      setPreview(bridge + source);
      log("Rendering HTML in the sandbox.");
    } else if (/\.m?js$/.test(name)) {
      setPreview("<!doctype html><meta charset='utf-8'><body style='font:13px system-ui;color:#cfd8ea;background:#0b0f17;padding:16px'><p>Output appears in the console below.</p>" + bridge + "<script>" + source + "<\/script>");
      log("Running JavaScript in the sandbox.");
    } else if (/\.css$/.test(name)) {
      setPreview("<!doctype html><meta charset='utf-8'><style>body{font-family:system-ui;padding:24px;background:#0b0f17;color:#eef1fa}h1{color:#8b7cff}.card{padding:18px;border-radius:14px;background:#161c28;margin-top:14px}<\/style><h1>CSS preview</h1><div class='card'><p>Sample content.</p><button>Button</button></div><style>" + source + "<\/style>");
      log("CSS applied to a sample page.");
    } else if (/\.md$/.test(name)) {
      const escaped = source.replace(/[&<>]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;" }[c]));
      setPreview("<!doctype html><meta charset='utf-8'><style>body{font:14px/1.7 system-ui;background:#0b0f17;color:#e5ebf7;padding:24px;max-width:760px}h1,h2,h3{color:#fff}code{background:#1b2230;padding:1px 5px;border-radius:5px}<\/style><pre style='white-space:pre-wrap;font:inherit'>" + escaped + "<\/pre>");
      log("Raw Markdown shown (no renderer bundled).");
    } else {
      frame.hidden = true;
      log("This file type cannot run in the browser. Try Preview for HTML/CSS/JS/Markdown.", "warn");
    }
  }

  window.addEventListener("message", (event) => {
    if (event.source !== frame.contentWindow || !event.data || !event.data.__studio) return;
    const args = Array.isArray(event.data.a) ? event.data.a.join(" ") : String(event.data.a);
    log(args, event.data.t === "error" ? "error" : event.data.t === "warn" ? "warn" : "");
  });

  textarea.addEventListener("keydown", (event) => {
    if ((event.ctrlKey || event.metaKey) && event.key === "Enter") {
      event.preventDefault();
      run();
    }
    if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "s") {
      event.preventDefault();
      save();
    }
    if (event.key === "Tab") {
      event.preventDefault();
      const start = textarea.selectionStart;
      textarea.setRangeText("  ", start, textarea.selectionEnd, "end");
    }
  });

  fs.readText(path).then((text) => { value = text; textarea.value = text; }).catch(() => {
    if (options.path) return;
    value = starter;
    textarea.value = starter;
  }).finally(() => {
    loadMonaco().then((monaco) => {
      if (!monaco) {
        setStatus("Plain editor (Monaco unavailable)");
        return;
      }
      monaco.editor.defineTheme("abyss", {
        base: "vs-dark",
        inherit: true,
        rules: [],
        colors: { "editor.background": "#0b0f17", "editor.lineHighlightBackground": "#151b26" },
      });
      editor = monaco.editor.create(editorHost, {
        value,
        language: monacoLanguage(path),
        theme: "abyss",
        automaticLayout: true,
        fontSize: 13,
        minimap: { enabled: false },
        scrollBeyondLastLine: false,
        tabSize: 2,
      });
      textarea.remove();
      setStatus("Ready");
      api.setTitle("Studio — " + fs.baseName(path));
    });
  });
}

function buildWin32(body, api, options) {
  body.classList.add("os-app", "os-app-win32");
  const status = h("p", { class: "os-empty" }, "Choose a Windows .exe (or a .zip holding one) and it opens in the BoxedWine runtime.");
  const input = h("input", { type: "file", accept: ".exe,.zip,.com", hidden: true });
  const list = h("div", { class: "os-win32-list" });
  const open = h("button", { type: "button", class: "os-btn", onclick: () => input.click() }, "Choose executable");
  const runtime = h("a", { class: "os-btn", href: "win32.html", target: "_blank", rel: "noopener" }, "Open runtime");

  function stash(file) {
    return new Promise((resolve, reject) => {
      const request = indexedDB.open("abyss-win32", 1);
      request.onupgradeneeded = () => request.result.createObjectStore("handoff");
      request.onerror = () => reject(request.error);
      request.onsuccess = () => {
        const tx = request.result.transaction("handoff", "readwrite");
        tx.objectStore("handoff").put({ name: file.name, blob: file }, "pending");
        tx.oncomplete = () => {
          request.result.close();
          resolve();
        };
        tx.onerror = () => reject(tx.error);
      };
    });
  }

  input.addEventListener("change", async () => {
    const file = input.files && input.files[0];
    if (!file) return;
    try {
      await stash(file);
    } catch (error) {
      status.textContent = "Could not hand " + file.name + " to the runtime: " + error.message;
      return;
    }
    list.append(h("div", { class: "os-win32-item" },
      h("b", null, file.name),
      h("span", null, formatSize(file.size)),
      h("a", { class: "os-btn", href: "win32.html", target: "_blank", rel: "noopener" }, "Run again")));
    status.textContent = "Opening the Windows runtime for " + file.name + " — Wine takes a few seconds to start, then the program launches by itself.";
    window.open("win32.html", "_blank", "noopener");
  });

  function launch(path, name) {
    const url = "win32.html?file=" + encodeURIComponent(path) + "&name=" + encodeURIComponent(name);
    window.open(url, "_blank", "noopener");
    status.textContent = "Opened the Windows runtime for " + name + ".";
  }

  body.append(
    h("div", { class: "os-win32-head" }, open, runtime, input),
    status,
    list,
    h("p", { class: "os-settings-note" },
      "BoxedWine is a GPLv2 x86/Wine emulator and runs 16/32-bit Windows programs; 64-bit and Direct3D games are not supported. ",
      "The runtime lives at win32.html — see docs/DESKTOP_APPS.md."),
  );

  if (options.path) {
    fs.stat(options.path).then((node) => {
      if (!node || node.kind !== "file") return;
      list.append(h("div", { class: "os-win32-item" },
        h("b", null, node.name),
        h("span", null, formatSize(node.size)),
        h("button", { type: "button", onclick: () => launch(node.path, node.name) }, "Run"),
      ));
      status.textContent = "Ready to run " + node.name + ".";
    });
  } else {
    list.append(h("div", { class: "os-win32-item" },
      h("b", null, "Run web code instead"),
      h("span", null, "HTML · CSS · JS · JSON · Markdown"),
      h("button", { type: "button", onclick: () => openApp("studio") }, "Studio")));
  }
}

const APPS = [
  { id: "files", name: "Files", icon: ICONS.files, aliases: ["explorer", "file explorer", "files"], build: buildFiles, size: [980, 620] },
  { id: "notepad", name: "Notepad", icon: ICONS.notepad, aliases: ["editor", "text", "notepad"], build: buildNotepad, size: [820, 560] },
  { id: "calculator", name: "Calculator", icon: ICONS.calculator, aliases: ["calc", "calculator"], build: buildCalculator, size: [360, 500] },
  { id: "terminal", name: "Terminal", icon: ICONS.terminal, aliases: ["cmd", "shell", "terminal", "vm", "linux"], build: buildTerminal, size: [900, 600] },
  { id: "photos", name: "Photos", icon: ICONS.photos, aliases: ["photos", "image"], build: buildPhotos, size: [820, 580] },
  { id: "chrome", name: "Google Chrome", icon: '<img src="os/icons/chrome.png" alt="">', aliases: ["chrome", "google", "browser", "internet"], build: buildChrome, size: [864, 765] },
  { id: "studio", name: "Visual Studio Code", icon: '<img src="os/icons/vscode.png" alt="">', aliases: ["code", "vscode", "editor", "ide", "studio"], build: (body, api, options = {}) => options.path ? buildStudio(body, api, options) : buildVSCode(body), size: [1080, 680] },
  { id: "win32", name: "Windows apps", icon: ICONS.win32, aliases: ["exe", ".exe", "wine", "windows", "boxedwine"], build: buildWin32, size: [900, 600] },
  { id: "nimbus", name: "Nimbus", icon: ICONS.nimbus, aliases: ["nimbus", "cloud", "cloud gaming", "stream", "games", "hyperbeam"], build: buildNimbus, size: [1180, 760] },
  { id: "personalize", name: "Settings", icon: ICONS.settings, aliases: ["settings", "personalize", "wallpaper"], build: buildSettings, size: [760, 640] },
];

function findApp(id) {
  const needle = String(id || "").toLowerCase();
  return APPS.find((app) => app.id === needle || app.aliases.includes(needle)) || null;
}

function openApp(id, options = {}) {
  const app = findApp(id);
  if (!app) {
    if (window.OSWindows) {
      window.OSWindows.openCustom("missing:" + id, "Not found", null, (body) => {
        body.append(h("div", { class: "os-empty" }, "No app called “" + id + "”."));
      });
    }
    return null;
  }
  if (!window.OSWindows) return null;
  const perFile = ["notepad", "studio", "win32", "photos"].includes(app.id);
  const suffix = perFile && options.path ? ":" + options.path : "";
  const winId = "app:" + app.id + suffix;
  return window.OSWindows.openCustom(winId, app.name, app, (body, api) => app.build(body, api, options));
}

function registerApp(app) {
  if (!app || !app.id) throw new Error("An app needs an id.");
  const index = APPS.findIndex((item) => item.id === app.id);
  if (index >= 0) APPS[index] = app;
  else APPS.push(app);
  window.dispatchEvent(new CustomEvent("osregistrychange", { detail: { app } }));
  return app;
}

function unregisterApp(id) {
  const index = APPS.findIndex((item) => item.id === id);
  if (index < 0) return false;
  APPS.splice(index, 1);
  window.dispatchEvent(new CustomEvent("osregistrychange", { detail: { removed: id } }));
  return true;
}

window.OSApps = {
  apps: APPS,
  list: () => APPS,
  open: openApp,
  find: findApp,
  register: registerApp,
  unregister: unregisterApp,
  showMenu,
  applyAccent,
};

const stored = accentFromStorage();
if (stored) {
  document.documentElement.style.setProperty("--accent", stored);
  document.body.style.setProperty("--cs-accent", stored);
}
