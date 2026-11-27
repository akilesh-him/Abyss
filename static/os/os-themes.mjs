/* Installed App Store themes. Only custom properties are accepted, so a theme
 * cannot inject selectors, URLs or executable CSS into the desktop.
 */
import { resolveAppUrl } from "./os-app-runtime.mjs";

const KEY = "abyss_store_theme";
let applied = null;

function read() {
  try {
    const value = JSON.parse(localStorage.getItem(KEY) || "null");
    return value && typeof value === "object" ? value : null;
  } catch {
    return null;
  }
}

function write(value) {
  try {
    if (value) localStorage.setItem(KEY, JSON.stringify(value));
    else localStorage.removeItem(KEY);
  } catch {}
}

function safeVariables(variables) {
  const out = {};
  for (const [name, value] of Object.entries(variables || {})) {
    if (!/^--[a-z0-9-]{1,60}$/i.test(name)) continue;
    const text = String(value || "").trim();
    if (!text || text.length > 240 || /url\s*\(|expression\s*\(|@import|javascript:/i.test(text)) continue;
    out[name] = text;
  }
  return out;
}

function cssVariablesFromText(text) {
  const variables = {};
  for (const match of String(text).matchAll(/(--[a-z0-9-]{1,60})\s*:\s*([^;}{]+)/gi)) {
    const name = match[1];
    const value = match[2].trim();
    if (!/^--[a-z0-9-]{1,60}$/i.test(name)) continue;
    if (!value || value.length > 240 || /url\s*\(|expression\s*\(|@import|javascript:/i.test(value)) continue;
    variables[name] = value;
  }
  return variables;
}

function varsFor(manifest) {
  return safeVariables(manifest && manifest.theme ? manifest.theme.variables : {});
}

async function themeVariables(manifest) {
  const inline = varsFor(manifest);
  if (Object.keys(inline).length || !manifest?.entry) return inline;
  try {
    const response = await fetch(resolveAppUrl(manifest.entry, { launchMode: "proxy-iframe" }), {
      cache: "no-store",
    });
    if (!response.ok) return {};
    return cssVariablesFromText(await response.text());
  } catch {
    return {};
  }
}

function rememberWallpaper() {
  try {
    return window.UBG?.settings?.wallpaper || null;
  } catch {
    return null;
  }
}

function setWallpaper(key) {
  if (!key || !window.UBG || typeof window.UBG.setWallpaper !== "function") return;
  try { window.UBG.setWallpaper(key); } catch {}
}

export async function applyTheme(manifest, options = {}) {
  if (!manifest) return resetTheme();
  const variables = await themeVariables(manifest);
  const previous = applied?.previousWallpaper || rememberWallpaper();
  if (applied?.variables) {
    for (const name of Object.keys(applied.variables))
      document.documentElement.style.removeProperty(name);
  }
  for (const [name, value] of Object.entries(variables))
    document.documentElement.style.setProperty(name, value);
  document.documentElement.dataset.storeTheme = manifest.id || "";
  document.body.dataset.storeTheme = manifest.id || "";
  if (manifest.theme && manifest.theme.wallpaper) setWallpaper(manifest.theme.wallpaper);
  applied = {
    id: manifest.id,
    name: manifest.name,
    variables,
    wallpaper: manifest.theme?.wallpaper || null,
    previousWallpaper: previous,
  };
  if (options.persist !== false) write(applied);
  window.dispatchEvent(new CustomEvent("osthemechange", { detail: { theme: applied } }));
  return applied;
}

export function resetTheme() {
  if (applied?.variables) {
    for (const name of Object.keys(applied.variables))
      document.documentElement.style.removeProperty(name);
  }
  if (applied?.previousWallpaper) setWallpaper(applied.previousWallpaper);
  delete document.documentElement.dataset.storeTheme;
  delete document.body.dataset.storeTheme;
  applied = null;
  write(null);
  window.dispatchEvent(new CustomEvent("osthemechange", { detail: { theme: null } }));
}

export function currentTheme() {
  return applied;
}

function themeEntries() {
  const store = window.OSStore;
  const installed = store && typeof store.installedOfType === "function"
    ? store.installedOfType("theme")
    : [];
  return installed.filter((item) => item && item.manifest);
}

export function mountPicker() {
  const section = document.createElement("section");
  section.className = "os-settings-section os-store-theme-picker";
  const heading = document.createElement("h2");
  heading.textContent = "App Store themes";
  const note = document.createElement("p");
  note.className = "os-settings-note";
  note.textContent = "Installed themes only set controlled desktop CSS variables. Reset returns to the site default.";
  const grid = document.createElement("div");
  grid.className = "os-theme-grid";

  function paint() {
    grid.textContent = "";
    const defaultButton = document.createElement("button");
    defaultButton.type = "button";
    defaultButton.className = "os-theme-card" + (!currentTheme() ? " on" : "");
    defaultButton.innerHTML = '<span class="os-theme-swatch" style="--swatch-a:#0a84ff;--swatch-b:#202020"></span><b>Default</b><small>Site theme</small>';
    defaultButton.addEventListener("click", () => { resetTheme(); paint(); });
    grid.append(defaultButton);
    for (const item of themeEntries()) {
      const manifest = item.manifest;
      const card = document.createElement("button");
      card.type = "button";
      card.className = "os-theme-card" + (currentTheme()?.id === manifest.id ? " on" : "");
      const variables = manifest.theme?.variables || {};
      const swatch = document.createElement("span");
      swatch.className = "os-theme-swatch";
      swatch.style.setProperty("--swatch-a", variables["--accent"] || "#0a84ff");
      swatch.style.setProperty("--swatch-b", variables["--bg"] || "#202020");
      const name = document.createElement("b");
      name.textContent = manifest.name;
      const author = document.createElement("small");
      author.textContent = manifest.author || "Installed theme";
      card.append(swatch, name, author);
      card.addEventListener("click", async () => {
        await applyTheme(manifest);
        paint();
      });
      grid.append(card);
    }
    if (!themeEntries().length) {
      const empty = document.createElement("p");
      empty.className = "os-settings-note";
      empty.textContent = "Install a theme from the App Store to see it here.";
      grid.append(empty);
    }
  }

  section.append(heading, note, grid);
  paint();
  const onChange = () => paint();
  window.addEventListener("osthemechange", onChange);
  window.addEventListener("osinstallchange", onChange);
  return section;
}

export function restoreTheme() {
  const stored = read();
  if (!stored) return;
  applied = stored;
  for (const [name, value] of Object.entries(stored.variables || {}))
    document.documentElement.style.setProperty(name, value);
  if (stored.id) {
    document.documentElement.dataset.storeTheme = stored.id;
    document.body.dataset.storeTheme = stored.id;
  }
}

if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", restoreTheme);
else restoreTheme();

window.OSThemes = {
  apply: applyTheme,
  reset: resetTheme,
  current: currentTheme,
  mountPicker,
  restore: restoreTheme,
  list: themeEntries,
};
