import { createHostBridge } from "./os-sdk-host.mjs";

export const MANIFEST_TYPES = ["app", "widget", "theme", "shortcut"];
export const MANIFEST_CATEGORIES = ["Apps", "Games", "Media", "VMs", "Utilities", "Android", "Widgets", "Themes"];
export const MANIFEST_PERMISSIONS = [
  "notifications",
  "storage",
  "clipboard",
  "p2p",
  "chat",
  "media",
  "fullscreen",
];

const CATEGORY_FOR_TYPE = {
  app: "Apps",
  widget: "Widgets",
  theme: "Themes",
  shortcut: "Apps",
};

function asObject(value) {
  return value && typeof value === "object" && !Array.isArray(value) ? value : {};
}

function bool(value, fallback) {
  return typeof value === "boolean" ? value : fallback;
}

function number(value, fallback, min, max) {
  const parsed = Number(value);
  if (!Number.isFinite(parsed)) return fallback;
  return Math.max(min, Math.min(max, Math.round(parsed)));
}

function cleanEntry(entry) {
  const value = String(entry || "").trim();
  if (!value) throw new Error("A manifest needs an entry URL or local asset path.");
  if (/^javascript:/i.test(value)) throw new Error("javascript: entries are not allowed.");
  try {
    const url = new URL(value, location.href);
    if (url.protocol !== "http:" && url.protocol !== "https:")
      throw new Error("Entries must be http(s) URLs or local asset paths.");
    return value;
  } catch (error) {
    throw new Error(error.message || "The entry is not a valid URL.");
  }
}

/* Packages the store can hand to the device rather than open in a window.
   `downloads` is an array so one listing can carry a build per platform, like
   a store listing with several APKs/installers. Only http(s) targets are
   accepted, and the file name is reduced to something a filesystem accepts. */
function cleanDownloads(value) {
  const list = Array.isArray(value) ? value : value ? [value] : [];
  const out = [];
  for (const item of list.slice(0, 8)) {
    const raw = asObject(item);
    const target = String(raw.url || "").trim();
    if (!target) continue;
    let url;
    try {
      url = new URL(target, location.href);
    } catch {
      throw new Error("A package download URL is not valid.");
    }
    if (url.protocol !== "http:" && url.protocol !== "https:")
      throw new Error("Package downloads must be http(s) URLs.");
    out.push({
      platform: String(raw.platform || "Desktop").trim().slice(0, 40) || "Desktop",
      url: url.href.slice(0, 1000),
      file: String(raw.file || "").trim().replace(/[\\/:*?"<>|]+/g, "-").slice(0, 120),
      size: String(raw.size || "").trim().slice(0, 20),
    });
  }
  return out;
}

function cleanTheme(theme) {
  const source = asObject(theme);
  const variables = {};
  for (const [name, value] of Object.entries(asObject(source.variables))) {
    if (!/^--[a-z0-9-]{1,60}$/i.test(name)) continue;
    const text = String(value || "").trim();
    if (!text || text.length > 240 || /url\s*\(|expression\s*\(|@import|javascript:/i.test(text)) continue;
    variables[name] = text;
  }
  return {
    variables,
    wallpaper: typeof source.wallpaper === "string" ? source.wallpaper.slice(0, 500) : null,
    chrome: asObject(source.chrome),
  };
}

export function normalizeManifest(input, source = "local") {
  const raw = asObject(input);
  const id = String(raw.id || "").trim().toLowerCase();
  if (!/^[a-z0-9][a-z0-9._:-]{1,80}$/.test(id))
    throw new Error("Manifest id must be 2–80 lowercase letters, numbers, dots, dashes, underscores or colons.");
  const name = String(raw.name || "").trim().slice(0, 100);
  if (!name) throw new Error("A manifest needs a name.");
  const type = MANIFEST_TYPES.includes(raw.type) ? raw.type : "app";
  const builtin = String(raw.builtin || "").trim().toLowerCase();
  const route = String(raw.route || "").trim();
  if (builtin && !/^[a-z0-9][a-z0-9-]{0,79}$/.test(builtin))
    throw new Error("A built-in app id is not valid.");
  if (route && !/^#[a-z0-9-]{1,40}$/.test(route))
    throw new Error("A route must be a hash route such as #games.");
  /* A package listing has no window entry, only installer builds. */
  const downloads = cleanDownloads(raw.downloads ?? raw.download);
  /* Themes can carry an entry stylesheet, but it goes through the same
     http(s)/local-path check as app entries so a theme cannot smuggle a
     javascript: or non-web URL in. */
  const entry =
    builtin || route || (downloads.length && !raw.entry)
      ? String(raw.entry || "").trim()
      : raw.entry
        ? cleanEntry(raw.entry)
        : "";
  if ((builtin || route) && type !== "app" && type !== "shortcut")
    throw new Error("Only app and shortcut packages can target a built-in app or route.");
  if (!entry && !builtin && !route && !downloads.length && type !== "theme")
    throw new Error("A manifest needs an entry URL, a built-in app id, a route, or a package download.");
  if (type === "theme" && !entry && !raw.theme)
    throw new Error("A theme needs an entry stylesheet or a theme object.");
  const permissions = [...new Set((Array.isArray(raw.permissions) ? raw.permissions : []).filter((permission) => MANIFEST_PERMISSIONS.includes(permission)))];
  const isExternal = entry ? /^https?:/i.test(entry) : false;
  const launchMode = ["proxy-iframe", "direct-iframe", "popup"].includes(raw.launchMode)
    ? raw.launchMode
    : isExternal
      ? "proxy-iframe"
      : "direct-iframe";

  return {
    id,
    name,
    version: String(raw.version || "1.0.0").slice(0, 30),
    summary: String(raw.summary || raw.description || "").slice(0, 240),
    description: String(raw.description || raw.summary || "").slice(0, 4000),
    author: String(raw.author || "Unknown developer").slice(0, 100),
    homepage: (() => {
      if (typeof raw.homepage !== "string" || !raw.homepage.trim()) return "";
      try {
        const url = new URL(raw.homepage, location.href);
        return url.protocol === "http:" || url.protocol === "https:" ? url.href.slice(0, 500) : "";
      } catch {
        return "";
      }
    })(),
    tags: (Array.isArray(raw.tags) ? raw.tags : []).map((tag) => String(tag).slice(0, 30)).slice(0, 12),
    category: MANIFEST_CATEGORIES.includes(raw.category) ? raw.category : CATEGORY_FOR_TYPE[type],
    screenshots: (Array.isArray(raw.screenshots) ? raw.screenshots : []).filter((item) => typeof item === "string").slice(0, 8),
    icon: String(raw.icon || "").slice(0, 1000),
    type,
    entry,
    builtin: builtin || null,
    route: route || null,
    downloads,
    launchMode,
    proxyOptions: {
      rewriteLinks: bool(asObject(raw.proxyOptions).rewriteLinks, true),
      injectSdk: bool(asObject(raw.proxyOptions).injectSdk, true),
      customUserAgent:
        typeof asObject(raw.proxyOptions).customUserAgent === "string"
          ? asObject(raw.proxyOptions).customUserAgent.trim().slice(0, 300) || null
          : null,
    },
    window: {
      width: number(asObject(raw.window).width, 900, 340, 4096),
      height: number(asObject(raw.window).height, 620, 240, 4096),
      minWidth: number(asObject(raw.window).minWidth, 340, 240, 4096),
      minHeight: number(asObject(raw.window).minHeight, 220, 160, 4096),
      resizable: bool(asObject(raw.window).resizable, true),
      maximizable: bool(asObject(raw.window).maximizable, true),
      frameless: bool(asObject(raw.window).frameless, false),
      background: String(asObject(raw.window).background || "#0b0f17").slice(0, 80),
    },
    widget: {
      defaultX: number(asObject(raw.widget).defaultX, 48, 0, 4096),
      defaultY: number(asObject(raw.widget).defaultY, 110, 0, 4096),
      width: number(asObject(raw.widget).width, 320, 180, 1200),
      height: number(asObject(raw.widget).height, 260, 120, 1200),
      transparent: bool(asObject(raw.widget).transparent, false),
      clickThrough: bool(asObject(raw.widget).clickThrough, false),
    },
    permissions,
    theme: cleanTheme(raw.theme),
    source: String(raw.source || source).slice(0, 500),
  };
}

let resolvedProxyBase = null;

/* Static-only hosts (Wasmer Edge, Surge, Firebase) cannot run the Node
   handler, so /api/app-proxy answers 404 there and every external store app
   fails to open. This is the Cloudflare Pages deployment, which ships
   functions/api/app-proxy with the same core. */
export const HOSTED_APP_PROXY = "https://tardigrade-fr.pages.dev/api/app-proxy";

export function proxyBase() {
  try {
    if (resolvedProxyBase) return resolvedProxyBase;
    return localStorage.getItem("abyss_app_proxy_base") || "/api/app-proxy";
  } catch {
    return resolvedProxyBase || "/api/app-proxy";
  }
}

/* Pick the proxy endpoint once per session: an explicitly configured base
   always wins, otherwise probe the same-origin handler and fall back to the
   hosted one when it does not answer like the app proxy. */
export async function ensureAppProxyBase() {
  let configured = "";
  try {
    configured = localStorage.getItem("abyss_app_proxy_base") || "";
  } catch {}
  if (configured && configured !== "/api/app-proxy") return configured;
  if (resolvedProxyBase) return resolvedProxyBase;
  try {
    const response = await fetch(
      "/api/app-proxy?url=" + encodeURIComponent("https://example.com/"),
      {
        cache: "no-store",
        signal: typeof AbortSignal.timeout === "function" ? AbortSignal.timeout(6000) : undefined,
      },
    );
    if (response.ok && (await response.text()).includes("__abyssProxyResolve")) {
      resolvedProxyBase = "/api/app-proxy";
      return resolvedProxyBase;
    }
  } catch {}
  resolvedProxyBase = HOSTED_APP_PROXY;
  return resolvedProxyBase;
}

function base64Url(value) {
  return btoa(value).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
}

export function resolveAppUrl(entry, options = {}) {
  const target = new URL(entry, location.href);
  if (target.protocol !== "http:" && target.protocol !== "https:")
    throw new Error("Only http(s) URLs or local assets can be opened.");
  const mode = options.launchMode || "proxy-iframe";
  if (mode !== "proxy-iframe" || target.origin === location.origin) return target.href;
  const base = String(options.proxyBase || proxyBase()).trim();
  if (!base) return target.href;
  if (base.includes("{url}")) return base.replace("{url}", encodeURIComponent(target.href));
  if (base.includes("?")) return base + encodeURIComponent(target.href);
  return base.replace(/\/+$/, "") + "/" + base64Url(target.origin) + target.pathname + target.search + target.hash;
}

function targetUrl(manifest) {
  return new URL(manifest.entry, location.href).href;
}

function recoveryButton(label, action) {
  const button = document.createElement("button");
  button.type = "button";
  button.className = "os-store-recovery-btn";
  button.textContent = label;
  button.addEventListener("click", action);
  return button;
}

export function mountManifestWindow(body, api, manifest, options = {}) {
  const windowId = api.window.dataset.windowId || "store:" + manifest.id;
  let currentMode = options.launchMode || manifest.launchMode;
  body.classList.add("os-store-app-body");
  body.style.background = manifest.window.background;
  api.window.style.minWidth = manifest.window.minWidth + "px";
  api.window.style.minHeight = manifest.window.minHeight + "px";
  api.window.style.width = Math.min(manifest.window.width, window.innerWidth - 40) + "px";
  api.window.style.height = Math.min(manifest.window.height, window.innerHeight - 90) + "px";
  api.window.dataset.storeApp = manifest.id;
  if (manifest.window.frameless) {
    const titlebar = api.window.querySelector(".os-window-titlebar");
    if (titlebar) titlebar.hidden = true;
  }

  const recovery = document.createElement("div");
  recovery.className = "os-store-recovery";
  recovery.hidden = true;
  const recoveryText = document.createElement("span");
  recoveryText.textContent = "This app is taking too long or the site refused to load.";
  recovery.append(
    recoveryText,
    recoveryButton("Reload via Proxy", () => {
      recovery.hidden = true;
      load("proxy-iframe");
    }),
    recoveryButton("Switch to Direct Iframe", () => {
      recovery.hidden = true;
      load("direct-iframe");
    }),
    recoveryButton("Open in Companion Window", () => {
      const url = resolveAppUrl(manifest.entry, { launchMode: currentMode });
      const opened = window.open(url, "_blank", "noopener,noreferrer");
      if (!opened && window.UBGUI) window.UBGUI.toast("Allow pop-ups to open this app in a companion window.");
    }),
  );

  const frame = document.createElement("iframe");
  frame.className = "os-store-app-frame";
  frame.title = manifest.name;
  frame.referrerPolicy = "no-referrer";
  frame.allow = "clipboard-write; fullscreen; autoplay";
  frame.dataset.launchMode = currentMode;
  body.append(recovery, frame);

  let timer = 0;
  let bridge = null;
  let loaded = false;
  function sandboxFor(nextMode) {
    return nextMode === "direct-iframe"
      ? "allow-same-origin allow-scripts allow-forms allow-popups allow-modals allow-downloads allow-pointer-lock allow-presentation"
      : "allow-scripts allow-forms allow-popups allow-modals allow-downloads allow-pointer-lock allow-presentation";
  }
  function load(nextMode) {
    currentMode = nextMode;
    clearTimeout(timer);
    if (bridge) bridge.destroy();
    loaded = false;
    frame.dataset.launchMode = nextMode;
    frame.sandbox = sandboxFor(nextMode);
    frame.src = resolveAppUrl(manifest.entry, { launchMode: nextMode });
    bridge = createHostBridge({
      manifest,
      instanceId: windowId + ":" + Date.now().toString(36),
      frame,
      windowId,
      api,
    });
    timer = setTimeout(() => {
      if (!loaded) recovery.hidden = false;
    }, 15000);
  }
  frame.addEventListener("load", () => {
    loaded = true;
    recovery.hidden = true;
    clearTimeout(timer);
    try { frame.focus({ preventScroll: true }); } catch {}
  });
  api.window.addEventListener("oswindowclosed", () => {
    clearTimeout(timer);
    if (bridge) bridge.destroy();
  }, { once: true });

  load(currentMode);
}

export function openManifestApp(manifest, options = {}) {
  if (!window.OSWindows) throw new Error("The desktop window manager is not available.");
  const windowId = "store:" + manifest.id;
  const existing = window.OSWindows.windows()[windowId];
  if (existing) {
    window.OSWindows.focus(windowId);
    return existing;
  }
  return window.OSWindows.openCustom(
    windowId,
    manifest.name,
    { name: manifest.author || "App Store" },
    (body, api) => mountManifestWindow(body, api, manifest, options),
  );
}

export function widgetSandbox(manifest) {
  return manifest.launchMode === "direct-iframe"
    ? "allow-same-origin allow-scripts allow-forms allow-popups allow-modals"
    : "allow-scripts allow-forms allow-popups allow-modals";
}

export { targetUrl };
