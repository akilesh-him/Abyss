/* Custom SVG cursor styles.
 * Cursor art lives in img/cursors/. tools/build-cursor-manifest.mjs scans that
 * folder and writes img/cursors/manifest.json, so dropping a cursor SVG in is
 * enough to make it appear in Settings. The selection is stored on the device
 * and applied through the --cursor-image / --cursor-hotspot CSS variables. */
const KEY = "tardigrade-cc-cursor";
const MANIFEST = "img/cursors/manifest.json";
const DEFAULT_CURSOR = "school-circle";

/* Used only if the manifest cannot be fetched. */
export const CURSOR_STYLES = [
  { id: "school-circle", name: "Circle", hotspot: "6 2" },
  { id: "crosshair", name: "Crosshair", hotspot: "12 12" },
  { id: "grabbing", name: "Grabbing", hotspot: "10 6" },
  { id: "hand2", name: "Hand", hotspot: "10 4" },
  { id: "move", name: "Move", hotspot: "12 12" },
];

let stylesPromise = null;

function normalise(styles) {
  if (!Array.isArray(styles)) return null;
  const valid = styles.filter(
    (style) =>
      style &&
      typeof style.id === "string" &&
      /^[a-z0-9-]+$/.test(style.id) &&
      typeof style.hotspot === "string",
  );
  return valid.length ? valid : null;
}

export function loadCursorStyles() {
  stylesPromise ||= fetch(MANIFEST, { cache: "no-cache" })
    .then((response) => (response.ok ? response.json() : null))
    .then((data) => normalise(data?.cursors) || CURSOR_STYLES)
    .catch(() => CURSOR_STYLES);
  return stylesPromise;
}

function readCursor(styles) {
  try {
    const saved = localStorage.getItem(KEY);
    if (saved && styles.some((style) => style.id === saved)) return saved;
  } catch {}
  return styles[0]?.id || DEFAULT_CURSOR;
}

export function applyCursor(id, styles = CURSOR_STYLES) {
  const style = styles.find((entry) => entry.id === id) || styles[0];
  const root = document.documentElement;
  root.style.setProperty("--cursor-image", `url("img/cursors/${style.id}.svg")`);
  root.style.setProperty("--cursor-hotspot", style.hotspot);
  root.dataset.cursor = style.id;
  try {
    localStorage.setItem(KEY, style.id);
  } catch {}
  return style.id;
}

export function currentCursor() {
  try {
    return localStorage.getItem(KEY) || DEFAULT_CURSOR;
  } catch {
    return DEFAULT_CURSOR;
  }
}

export async function mountCursorSetting(container) {
  if (!container) return;
  const styles = await loadCursorStyles();
  const selected = readCursor(styles);
  container.innerHTML = styles
    .map(
      (style) =>
        '<button type="button" class="cursor-card' +
        (style.id === selected ? " on" : "") +
        '" data-cursor-id="' +
        style.id +
        '" aria-pressed="' +
        (style.id === selected) +
        '"><span class="cursor-preview" style="cursor:url("img/cursors/' +
        style.id +
        '.svg") ' +
        style.hotspot +
        ', pointer"><img src="img/cursors/' +
        style.id +
        '.svg" alt=""></span><b>' +
        style.name +
        "</b></button>",
    )
    .join("");
  container.addEventListener("click", (event) => {
    const button = event.target.closest("[data-cursor-id]");
    if (!button) return;
    const id = applyCursor(button.dataset.cursorId, styles);
    container.querySelectorAll("[data-cursor-id]").forEach((card) => {
      const on = card.dataset.cursorId === id;
      card.classList.toggle("on", on);
      card.setAttribute("aria-pressed", String(on));
    });
  });
}

export async function initCursor() {
  const styles = await loadCursorStyles();
  return applyCursor(readCursor(styles), styles);
}
