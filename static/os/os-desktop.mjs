/* Desktop surface for body[data-layout="os"].
 *
 * Adds the pieces the shell was missing next to the existing floating bar:
 * a shortcut grid, a desktop context menu, a Start-menu app list, a Run dialog
 * and Windows-style keyboard shortcuts. All apps come from os-apps.mjs.
 */
import fs from "./os-fs.mjs";
import { showMenu, WIN32_EXT } from "./os-apps.mjs";

const ICONS = {
  files: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/></svg>',
  notepad: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="M6 3h9l4 4v14H6z"/><path d="M14 3v5h5M9 12h6M9 16h6"/></svg>',
  calculator: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><rect x="5" y="3" width="14" height="18" rx="2.5"/><path d="M8 7h8M8 11h2m3 0h2M8 15h2m3 0h2M8 18h2m3 0h2"/></svg>',
  terminal: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="4" width="18" height="16" rx="2.5"/><path d="m7 9 3 3-3 3m5 0h5"/></svg>',
  personalize: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="4" width="18" height="13" rx="2"/><path d="M8 21h8m-4-4v4M7 9h4m-4 3h7"/></svg>',
  games: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><rect x="2" y="6" width="20" height="12" rx="4"/><path d="M6 12h4m-2-2v4M15 11h.01M18 13h.01"/></svg>',
  browser: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6"><circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3c5 5 5 13 0 18-5-5-5-13 0-18Z"/></svg>',
  studio: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="m8 7-5 5 5 5M16 7l5 5-5 5M14 4l-4 16"/></svg>',
  store: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="M4 9h16l-1 11H5z"/><path d="M8 9V7a4 4 0 0 1 8 0v2M9 13v3m6-3v3"/></svg>',
};

/* The shell already renders Games/Browser/Movies/Community/AI/Settings in its
   own .os-icons grid, so only the apps that grid is missing are added here. */
const SHORTCUTS = [
  { id: "files", label: "Files", icon: "files", tone: "amber" },
  { id: "notepad", label: "Notepad", icon: "notepad", tone: "cyan" },
  { id: "terminal", label: "Terminal", icon: "terminal", tone: "slate" },
  { id: "calculator", label: "Calculator", icon: "calculator", tone: "violet" },
  { id: "studio", label: "Studio", icon: "studio", tone: "blue" },
  { id: "personalize", label: "Personalize", icon: "personalize", tone: "pink" },
  { id: "store", label: "App Store", icon: "store", tone: "green" },
];

function isOS() {
  return document.body.getAttribute("data-layout") === "os";
}

function open(target) {
  if (target.startsWith("hash:")) {
    if (window.OSWindows && window.OSWindows.open) return location.hash = target.slice(5);
    return;
  }
  window.OSApps.open(target);
}

/* ---------- shortcut grid ---------- */

function mountIcons() {
  const grid = document.querySelector(".os-icons");
  if (!grid) return setTimeout(mountIcons, 60);
  if (grid.querySelector('[data-target="files"]')) return;
  for (const item of SHORTCUTS) {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "os-icon";
    button.dataset.target = item.id;
    button.dataset.tone = item.tone;
    button.style.setProperty("--i", String(grid.children.length));
    button.setAttribute("aria-label", item.label + " (desktop app)");
    button.innerHTML = '<span class="os-icon-glyph" aria-hidden="true">' + ICONS[item.icon] + "</span><span>" + item.label + "</span>";
    button.addEventListener("click", () => open(item.id));
    button.addEventListener("contextmenu", (event) => {
      event.preventDefault();
      showMenu(event.clientX, event.clientY, [
        { label: "Open", run: () => open(item.id) },
        item.id === "files" ? { label: "Open Documents", run: () => window.OSApps.open("files", { path: "/Documents" }) } : null,
      ].filter(Boolean));
    });
    grid.append(button);
  }
}

/* ---------- desktop context menu ---------- */

async function newFolder() {
  const name = prompt("Folder name", "New folder");
  if (!name) return;
  await fs.mkdir("/Desktop/" + name.replace(/[\\/:*?"<>|]/g, ""));
}

async function newTextFile() {
  const name = prompt("File name", "New document.txt");
  if (!name) return;
  const path = "/Desktop/" + name.replace(/[\\/:*?"<>|]/g, "");
  await fs.writeText(path, "");
  window.OSApps.open("notepad", { path });
}

function mountDesktopMenu() {
  document.addEventListener("contextmenu", (event) => {
    if (!isOS()) return;
    const win = event.target.closest(".os-window, .os-taskbar, .cs-topbar, .os-start-menu, .os-menu");
    if (win) return;
    if (event.target.closest(".os-icons .os-icon")) return;
    event.preventDefault();
    showMenu(event.clientX, event.clientY, [
      { label: "New folder", run: newFolder },
      { label: "New text file", run: newTextFile },
      "-",
      { label: "Open Files", run: () => window.OSApps.open("files") },
      { label: "Open Terminal", run: () => window.OSApps.open("terminal") },
      "-",
      { label: "Personalize", run: () => window.OSApps.open("personalize") },
      { label: "Show desktop", run: showDesktop },
      { label: "Refresh", run: () => location.reload() },
    ]);
  });
}

function showDesktop() {
  if (!window.OSWindows) return;
  for (const entry of window.OSWindows.list()) window.OSWindows.minimize(entry.id);
}

/* ---------- Start menu + Run ---------- */

/* The launcher and Ctrl+K paint from the same index (window.OSSpotlight.items),
   so the application button can never offer a different set of destinations
   than the panel does. Tiles are icon-only; the name is the accessible label
   and the hover title. */
function launcherTiles() {
  const items = window.OSSpotlight && typeof window.OSSpotlight.items === "function"
    ? window.OSSpotlight.items()
    : [];
  return items.filter((item) => item.category === "apps" && (item.href || item.run));
}

function paintPinned(menu) {
  const pinned = menu.querySelector(".os-pinned");
  if (!pinned) return;
  const tiles = launcherTiles();
  // The shell index always carries the page routes; leave the grid as-is only
  // if the spotlight module has not loaded yet.
  if (!tiles.length) return;
  const signature = tiles.map((item) => item.title).join("|");
  if (pinned.dataset.signature === signature) return;
  pinned.dataset.signature = signature;

  const frag = document.createDocumentFragment();
  for (const item of tiles) {
    const tile = document.createElement(item.href ? "a" : "button");
    if (item.href) {
      tile.href = item.href;
    } else {
      tile.type = "button";
      tile.addEventListener("click", () => {
        menu.hidden = true;
        item.run();
      });
    }
    tile.className = "os-pin-tile";
    tile.title = item.title;
    tile.setAttribute("aria-label", item.title);
    tile.dataset.search = (item.title + " " + (item.keywords || "")).toLowerCase();

    const holder = document.createElement("span");
    holder.className = "os-pin-icon";
    if (item.icon) {
      holder.innerHTML = item.icon; // OS apps ship ready-made SVG markup
    } else {
      const glyph = document.createElement("span");
      glyph.className = "msr";
      glyph.setAttribute("aria-hidden", "true");
      glyph.textContent = item.glyph || "apps";
      holder.append(glyph);
    }
    tile.append(holder);
    frag.append(tile);
  }
  pinned.replaceChildren(frag);
}

function mountStartApps() {
  const menu = document.getElementById("os-start-menu");
  if (!menu || menu.dataset.wired) return;
  menu.dataset.wired = "1";

  // Repaint whenever the panel opens: apps and routes register after this
  // module runs, and the index is cached on first use.
  const start = document.getElementById("os-start-button");
  if (start) start.addEventListener("click", () => setTimeout(() => paintPinned(menu), 0));
  setTimeout(() => paintPinned(menu), 0);

  const pinned = menu.querySelector(".os-pinned");
  const search = document.getElementById("os-start-search-input");
  if (search && pinned) {
    search.addEventListener("input", () => {
      const query = search.value.trim().toLowerCase();
      pinned.querySelectorAll("a, button").forEach((tile) => {
        tile.hidden = !!query && !(tile.dataset.search || "").includes(query);
      });
    });
  }
}

function runDialog() {
  if (document.getElementById("os-run-dialog")) return;
  const dialog = document.createElement("form");
  dialog.id = "os-run-dialog";
  dialog.className = "os-run";
  dialog.innerHTML =
    '<label for="os-run-input">Run</label><input id="os-run-input" autocomplete="off" spellcheck="false" placeholder="files, notepad, terminal, calculator, /Documents/Welcome.txt"><div class="os-run-actions"><button type="button" data-cancel>Cancel</button><button type="submit">OK</button></div>';
  document.body.append(dialog);
  const input = dialog.querySelector("input");
  input.focus();
  dialog.querySelector("[data-cancel]").onclick = () => dialog.remove();
  dialog.addEventListener("submit", (event) => {
    event.preventDefault();
    const value = input.value.trim();
    dialog.remove();
    if (!value) return;
    if (value.startsWith("/")) {
      fs.stat(value).then((node) => {
        if (node && node.kind === "file") return openSavedFile(fs.normalize(value), node.name);
        window.OSApps.open("files", { path: fs.normalize(value) });
      });
    } else {
      window.OSApps.open(value);
    }
  });
}

/* ---------- dropped files ---------- */

const STUDIO_FILE = /\.(html?|css|m?js|jsx|tsx?|json|md|txt|svg|xml|ya?ml)$/i;
const IMAGE_FILE = /\.(png|jpe?g|gif|webp|avif|bmp|svg)$/i;

function openSavedFile(path, name) {
  if (IMAGE_FILE.test(name)) return window.OSApps.open("photos", { path });
  if (WIN32_EXT.test(name)) return window.OSApps.open("win32", { path });
  if (STUDIO_FILE.test(name)) return window.OSApps.open("studio", { path });
  return window.OSApps.open("notepad", { path });
}

function mountDropZone() {
  document.addEventListener("dragover", (event) => {
    if (!isOS() || !event.dataTransfer || ![...event.dataTransfer.types].includes("Files")) return;
    event.preventDefault();
  });
  document.addEventListener("drop", async (event) => {
    if (!isOS() || !event.dataTransfer || !event.dataTransfer.files.length) return;
    // Dropping onto the browser would otherwise navigate away from the desktop.
    event.preventDefault();
    for (const file of event.dataTransfer.files) {
      const safe = file.name.replace(/[\\/:*?"<>|]/g, "");
      const node = await fs.writeFile("/Desktop/" + safe, file);
      openSavedFile(node.path, node.name);
    }
  });
}

/* ---------- left rail ---------- */

function toggleStart() {
  const start = document.getElementById("os-start-button");
  if (start) start.click();
}

function mountRail() {
  document.querySelectorAll("[data-rail-open]").forEach((button) => {
    button.addEventListener("click", () => open(button.dataset.railOpen));
  });
  document.querySelectorAll('[data-rail-command="dashboard"]').forEach((button) => {
    button.addEventListener("click", () => {
      const clock = document.getElementById("cs-clock");
      if (clock) clock.click();
    });
  });
  document.querySelectorAll('[data-rail-command="power"]').forEach((button) => {
    button.addEventListener("click", () => {
      const rect = button.getBoundingClientRect();
      showMenu(rect.right + 12, rect.top, [
        { label: "Lock", run: () => window.OSCaelestia && window.OSCaelestia.lock() },
        { label: "Open settings", run: () => { location.hash = "#settings"; } },
        "-",
        { label: "Close all windows", run: showDesktop },
        { label: "Restart shell", run: () => location.reload() },
      ]);
    });
  });
  // Spotlight (os/os-ui.mjs) takes the hint pill and Ctrl+K; the Start menu
  // keeps its own button and Shift+Escape, so neither surface is removed.
  const hint = document.getElementById("os-hint");
  if (hint) {
    hint.addEventListener("click", () => {
      if (window.OSSpotlight) window.OSSpotlight.open();
      else toggleStart();
    });
  }
}

/* ---------- shortcuts ---------- */

function mountShortcuts() {
  // Escape closes the launcher sheet before anything else sees the key (the
  // site binds Escape to the stealth overlay while the sheet is open).
  document.addEventListener("keydown", (event) => {
    if (!isOS() || event.key !== "Escape") return;
    if (event.shiftKey || event.ctrlKey || event.altKey || event.metaKey) return;
    const menu = document.getElementById("os-start-menu");
    if (!menu || menu.hidden) return;
    event.preventDefault();
    event.stopImmediatePropagation();
    toggleStart();
  }, true);
  document.addEventListener("keydown", (event) => {
    if (!isOS()) return;
    const key = event.key;
    if ((event.ctrlKey || event.metaKey) && !event.shiftKey && !event.altKey && key.toLowerCase() === "k") {
      event.preventDefault();
      if (window.OSSpotlight) window.OSSpotlight.toggle();
      else toggleStart();
    } else if (event.shiftKey && key === "Escape") {
      event.preventDefault();
      toggleStart();
    } else if (event.ctrlKey && event.shiftKey && key.toLowerCase() === "e") {
      event.preventDefault();
      window.OSApps.open("files");
    } else if (event.ctrlKey && event.shiftKey && key.toLowerCase() === "r") {
      event.preventDefault();
      runDialog();
    } else if (event.ctrlKey && event.shiftKey && key.toLowerCase() === "d") {
      event.preventDefault();
      showDesktop();
    } else if (event.shiftKey && key === "F10") {
      event.preventDefault();
      window.OSApps.open("terminal");
    } else if (event.ctrlKey && event.shiftKey && (key === "ArrowUp" || key === "ArrowDown")) {
      const active = window.OSWindows && window.OSWindows.active();
      if (!active) return;
      event.preventDefault();
      if (key === "ArrowUp") window.OSWindows.maximize(active);
      else window.OSWindows.minimize(active);
    }
  });
}

function start() {
  mountIcons();
  mountStartApps();
  mountRail();
  mountDesktopMenu();
  mountDropZone();
  mountShortcuts();
  document.body.classList.toggle("os-desktop-ready", isOS());
  window.addEventListener("ubglayout", () => document.body.classList.toggle("os-desktop-ready", isOS()));
}

if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", start);
else start();
