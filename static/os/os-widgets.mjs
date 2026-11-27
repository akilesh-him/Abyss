/* Desktop widgets installed from the App Store. Each widget is a small
 * sandboxed iframe on a layer below normal windows; it can use the same SDK.
 */
import { resolveAppUrl, widgetSandbox } from "./os-app-runtime.mjs";
import { createHostBridge } from "./os-sdk-host.mjs";

const ACTIVE_KEY = "abyss_store_widgets_active";
const POSITIONS_KEY = "abyss_store_widget_positions";
const LOCKS_KEY = "abyss_store_widget_locks";
const widgets = new Map();
let container = null;
let z = 2;

function read(key, fallback) {
  try {
    const value = JSON.parse(localStorage.getItem(key) || "null");
    return value ?? fallback;
  } catch {
    return fallback;
  }
}
function write(key, value) {
  try { localStorage.setItem(key, JSON.stringify(value)); } catch {}
}

function activeIds() {
  const ids = read(ACTIVE_KEY, null);
  return Array.isArray(ids) ? ids : null;
}
function setActive(ids) {
  write(ACTIVE_KEY, [...new Set(ids)]);
}

function ensureContainer() {
  if (container && document.body.contains(container)) return container;
  container = document.createElement("div");
  container.id = "os-store-widgets";
  container.className = "os-store-widgets";
  container.setAttribute("aria-label", "Desktop widgets");
  document.body.append(container);
  return container;
}

function positionFor(manifest) {
  const saved = read(POSITIONS_KEY, {})[manifest.id];
  return {
    x: Number.isFinite(saved?.x) ? saved.x : manifest.widget.defaultX,
    y: Number.isFinite(saved?.y) ? saved.y : manifest.widget.defaultY,
  };
}
function savePosition(id, x, y) {
  const all = read(POSITIONS_KEY, {});
  all[id] = { x: Math.round(x), y: Math.round(y) };
  write(POSITIONS_KEY, all);
}
function isLocked(id) {
  return !!read(LOCKS_KEY, {})[id];
}
function setLocked(id, locked) {
  const all = read(LOCKS_KEY, {});
  if (locked) all[id] = true;
  else delete all[id];
  write(LOCKS_KEY, all);
}

function drag(card, handle, id) {
  let start = null;
  handle.addEventListener("pointerdown", (event) => {
    if (event.target.closest("button") || isLocked(id)) return;
    const rect = card.getBoundingClientRect();
    start = { x: event.clientX - rect.left, y: event.clientY - rect.top };
    card.classList.add("is-dragging");
    handle.setPointerCapture?.(event.pointerId);
    event.preventDefault();
  });
  handle.addEventListener("pointermove", (event) => {
    if (!start) return;
    const x = Math.max(4, Math.min(window.innerWidth - card.offsetWidth - 4, event.clientX - start.x));
    const y = Math.max(52, Math.min(window.innerHeight - card.offsetHeight - 4, event.clientY - start.y));
    card.style.left = x + "px";
    card.style.top = y + "px";
  });
  handle.addEventListener("pointerup", () => {
    if (!start) return;
    start = null;
    card.classList.remove("is-dragging");
    savePosition(id, card.offsetLeft, card.offsetTop);
  });
  handle.addEventListener("pointercancel", () => {
    start = null;
    card.classList.remove("is-dragging");
  });
}

export function pinWidget(manifest) {
  if (!manifest || manifest.type !== "widget") return null;
  if (widgets.has(manifest.id)) {
    const existing = widgets.get(manifest.id);
    existing.card.hidden = false;
    existing.card.style.zIndex = String(++z);
    return existing;
  }
  const host = ensureContainer();
  const card = document.createElement("section");
  card.className = "os-store-widget";
  card.dataset.widgetId = manifest.id;
  card.style.width = manifest.widget.width + "px";
  card.style.height = manifest.widget.height + "px";
  card.style.background = manifest.widget.transparent ? "transparent" : "";
  const pos = positionFor(manifest);
  card.style.left = pos.x + "px";
  card.style.top = pos.y + "px";

  const header = document.createElement("header");
  header.className = "os-store-widget-head";
  const title = document.createElement("b");
  title.textContent = manifest.name;
  const lock = document.createElement("button");
  lock.type = "button";
  lock.className = "os-store-widget-btn";
  lock.title = isLocked(manifest.id) ? "Unlock widget" : "Lock widget";
  lock.textContent = isLocked(manifest.id) ? "🔒" : "🔓";
  lock.addEventListener("click", () => {
    const next = !isLocked(manifest.id);
    setLocked(manifest.id, next);
    lock.textContent = next ? "🔒" : "🔓";
    lock.title = next ? "Unlock widget" : "Lock widget";
    card.classList.toggle("is-locked", next);
  });
  const close = document.createElement("button");
  close.type = "button";
  close.className = "os-store-widget-btn";
  close.title = "Unpin widget";
  close.textContent = "×";
  close.addEventListener("click", () => unpinWidget(manifest.id));
  header.append(title, lock, close);

  const frame = document.createElement("iframe");
  frame.className = "os-store-widget-frame";
  frame.title = manifest.name;
  frame.referrerPolicy = "no-referrer";
  frame.sandbox = widgetSandbox(manifest);
  frame.src = resolveAppUrl(manifest.entry, { launchMode: manifest.launchMode });

  card.append(header, frame);
  card.classList.toggle("is-locked", isLocked(manifest.id));
  if (manifest.widget.clickThrough) card.classList.add("is-click-through");
  host.append(card);

  const api = {
    window: card,
    setTitle(next) { title.textContent = next; },
    close: () => unpinWidget(manifest.id),
    minimize() { card.classList.toggle("is-collapsed"); },
    maximize() { card.classList.toggle("is-expanded"); },
  };
  const bridge = createHostBridge({
    manifest,
    instanceId: "widget:" + manifest.id,
    frame,
    windowId: "widget:" + manifest.id,
    api,
  });

  const entry = { card, frame, bridge, manifest };
  widgets.set(manifest.id, entry);
  drag(card, header, manifest.id);
  card.addEventListener("pointerdown", () => {
    card.style.zIndex = String(++z);
  });
  return entry;
}

export function unpinWidget(id) {
  const entry = widgets.get(id);
  if (!entry) return false;
  entry.bridge.destroy();
  entry.card.remove();
  widgets.delete(id);
  const ids = activeIds() || [];
  setActive(ids.filter((item) => item !== id));
  window.dispatchEvent(new CustomEvent("oswidgetchange", { detail: { id } }));
  return true;
}

export function syncWidgets(installed) {
  const installedWidgets = (installed || []).filter((item) => item.manifest?.type === "widget");
  const ids = activeIds();
  if (ids === null) {
    setActive(installedWidgets.map((item) => item.manifest.id));
  }
  const active = activeIds() || [];
  for (const id of active) {
    const entry = installedWidgets.find((item) => item.manifest.id === id);
    if (!entry) continue;
    pinWidget(entry.manifest);
  }
  for (const id of [...widgets.keys()])
    if (!active.includes(id) && !installedWidgets.some((item) => item.manifest.id === id))
      unpinWidget(id);
}

export function widgetList() {
  return [...widgets.values()].map((entry) => entry.manifest);
}

export function setWidgetActive(manifest, active = true) {
  const ids = activeIds() || [];
  if (active) {
    setActive(ids.concat(manifest.id));
    pinWidget(manifest);
  } else {
    setActive(ids.filter((id) => id !== manifest.id));
    unpinWidget(manifest.id);
  }
}

window.OSWidgets = { pin: pinWidget, unpin: unpinWidget, sync: syncWidgets, list: widgetList, setActive: setWidgetActive };
