/* Abyss App Store.
 *
 * Installed manifests live in localStorage, dynamically register with the
 * desktop app registry, and sync to the desktop grid and Start menu. Widgets
 * and themes hand off to their own engines; app windows use the sandboxed
 * proxy runtime.
 */
import { showMenu } from "./os-apps.mjs";
import {
  MANIFEST_CATEGORIES,
  MANIFEST_PERMISSIONS,
  MANIFEST_TYPES,
  ensureAppProxyBase,
  mountManifestWindow,
  normalizeManifest,
  proxyBase,
  resolveAppUrl,
} from "./os-app-runtime.mjs";
import { applyTheme, currentTheme, resetTheme } from "./os-themes.mjs";
import { setWidgetActive, syncWidgets, unpinWidget } from "./os-widgets.mjs";

const INSTALLED_KEY = "abyss_store_installed_v1";
const STORE_ICON =
  '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M4 9h16l-1 11H5z"/><path d="M8 9V7a4 4 0 0 1 8 0v2M9 13v3m6-3v3"/></svg>';

function readInstalled() {
  try {
    const raw = JSON.parse(localStorage.getItem(INSTALLED_KEY) || "{}");
    if (!raw || typeof raw !== "object" || Array.isArray(raw)) return {};
    const out = {};
    for (const [id, entry] of Object.entries(raw)) {
      try {
        const manifest = normalizeManifest(entry.manifest || entry, entry.source || "imported");
        out[manifest.id] = {
          manifest,
          installedAt: entry.installedAt || new Date().toISOString(),
          source: entry.source || manifest.source || "local",
        };
      } catch {}
    }
    return out;
  } catch {
    return {};
  }
}

let installed = readInstalled();
let catalog = [];
let catalogError = "";
let activeTab = "All";
let query = "";
let typeFilter = "all";
let selectedId = null;
let panel = null;
let bodyRef = null;
let apiRef = null;
let draftMode = {};
let loading = false;

function saveInstalled() {
  try {
    localStorage.setItem(INSTALLED_KEY, JSON.stringify(installed));
  } catch {}
  window.dispatchEvent(new CustomEvent("osinstallchange", { detail: { installed: Object.values(installed) } }));
}

function toast(message) {
  if (window.UBGUI && window.UBGUI.toast) window.UBGUI.toast(message);
}

function escapeHtml(value) {
  return String(value ?? "").replace(/[&<>"']/g, (character) => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;",
  }[character]));
}

function escAttr(value) {
  return escapeHtml(value).replace(/`/g, "&#96;");
}

function iconMarkup(manifest) {
  const icon = String(manifest.icon || "").trim();
  if (/^https?:\/\//i.test(icon)) return '<img class="os-store-icon-img" src="' + escAttr(icon) + '" alt="" loading="lazy">';
  return '<span class="os-store-icon-text" aria-hidden="true">' + escapeHtml(icon || manifest.name.slice(0, 1).toUpperCase()) + "</span>";
}

function iconNode(manifest) {
  const wrap = document.createElement("span");
  wrap.className = "os-store-icon";
  wrap.innerHTML = iconMarkup(manifest);
  return wrap;
}

function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text != null) node.textContent = text;
  return node;
}

function button(label, className, onClick) {
  const node = el("button", className || "os-store-btn", label);
  node.type = "button";
  if (onClick) node.addEventListener("click", onClick);
  return node;
}

function entryMap() {
  const map = new Map();
  for (const manifest of catalog) map.set(manifest.id, { manifest, source: "catalog" });
  for (const entry of Object.values(installed)) map.set(entry.manifest.id, entry);
  return map;
}

function registryId(id) {
  return "installed:" + id;
}

/* Downloaded installers are files on the user's device, not windows the shell
   can mount, so they never register a desktop icon or Start-menu entry. */
function isDownloadPackage(manifest) {
  return Array.isArray(manifest.downloads) && manifest.downloads.length > 0;
}

function androidPackage(manifest) {
  return (manifest.downloads || []).find((pkg) => pkg.platform === "Android") || null;
}

function isAndroidPackage(manifest) {
  return !!androidPackage(manifest);
}

function platformLabel(manifest) {
  return manifest.downloads.map((pkg) => pkg.platform).join(" · ");
}

function appsAndShortcuts() {
  return Object.values(installed).filter(
    (entry) => ["app", "shortcut"].includes(entry.manifest.type) && !isDownloadPackage(entry.manifest),
  );
}

function registerShellApp(manifest) {
  if (!window.OSApps || !window.OSApps.register) return;
  const id = registryId(manifest.id);
  window.OSApps.register({
    id,
    name: manifest.name,
    icon: iconMarkup(manifest),
    aliases: [manifest.id, manifest.name.toLowerCase(), "store app"],
    size: [manifest.window.width, manifest.window.height],
    build: (body, api) => mountManifestWindow(body, api, manifest),
  });
}

function syncRegistry() {
  const expected = new Set(appsAndShortcuts().map((entry) => registryId(entry.manifest.id)));
  for (const entry of appsAndShortcuts()) registerShellApp(entry.manifest);
  for (const app of window.OSApps ? window.OSApps.list() : []) {
    if (String(app.id).startsWith("installed:") && !expected.has(app.id)) {
      try { window.OSApps.unregister(app.id); } catch {}
      if (window.OSWindows) {
        window.OSWindows.close("app:" + app.id);
        window.OSWindows.close("store:" + app.id.slice(10));
      }
    }
  }
}

function syncStartMenu() {
  const grid = document.querySelector("#os-start-apps .os-start-app-grid");
  if (!grid) return;
  const expected = new Set(appsAndShortcuts().map((entry) => registryId(entry.manifest.id)));
  for (const buttonNode of grid.querySelectorAll("[data-store-installed]"))
    if (!expected.has(buttonNode.dataset.appId)) buttonNode.remove();
  for (const entry of appsAndShortcuts()) {
    const manifest = entry.manifest;
    const id = registryId(manifest.id);
    if (grid.querySelector('[data-app-id="' + CSS.escape(id) + '"]')) continue;
    const node = el("button", "os-start-app");
    node.type = "button";
    node.dataset.appId = id;
    node.dataset.storeInstalled = "1";
    node.dataset.search = (manifest.name + " " + manifest.id + " " + (manifest.tags || []).join(" ")).toLowerCase();
    node.innerHTML = '<span class="os-start-app-icon">' + iconMarkup(manifest) + "</span><span>" + escapeHtml(manifest.name) + "</span>";
    node.addEventListener("click", () => {
      const menu = document.getElementById("os-start-menu");
      if (menu) menu.hidden = true;
      window.OSApps.open(id);
    });
    grid.append(node);
  }
}

function syncDesktopIcons() {
  const grid = document.querySelector(".os-icons");
  if (!grid) return;
  const expected = new Set(appsAndShortcuts().map((entry) => entry.manifest.id));
  for (const icon of grid.querySelectorAll("[data-store-installed]"))
    if (!expected.has(icon.dataset.storeApp)) icon.remove();
  for (const entry of appsAndShortcuts()) {
    const manifest = entry.manifest;
    if (grid.querySelector('[data-store-app="' + CSS.escape(manifest.id) + '"]')) continue;
    const node = el("button", "os-icon os-store-desktop-icon");
    node.type = "button";
    node.dataset.storeInstalled = "1";
    node.dataset.storeApp = manifest.id;
    node.dataset.target = registryId(manifest.id);
    node.style.setProperty("--i", String(grid.children.length));
    node.setAttribute("aria-label", manifest.name + " (installed app)");
    node.innerHTML = '<span class="os-icon-glyph" aria-hidden="true">' + iconMarkup(manifest) + "</span><span>" + escapeHtml(manifest.name) + "</span>";
    node.addEventListener("click", () => window.OSApps.open(registryId(manifest.id)));
    node.addEventListener("contextmenu", (event) => {
      event.preventDefault();
      showMenu(event.clientX, event.clientY, [
        { label: "Open", run: () => window.OSApps.open(registryId(manifest.id)) },
        { label: "App details", run: () => { openStore(); selectedId = manifest.id; } },
        { label: "Uninstall", danger: true, run: () => uninstall(manifest.id) },
      ]);
    });
    grid.append(node);
  }
}

function openStore() {
  if (window.OSApps) window.OSApps.open("store");
}

function syncShell() {
  syncRegistry();
  syncStartMenu();
  syncDesktopIcons();
  syncWidgets(Object.values(installed));
}

function install(input, source = "local") {
  const manifest = normalizeManifest(input, source);
  if (manifest.builtin || manifest.route) return null;
  const existing = installed[manifest.id];
  installed[manifest.id] = {
    manifest,
    installedAt: existing?.installedAt || new Date().toISOString(),
    source,
  };
  saveInstalled();
  syncShell();
  if (manifest.type === "widget") setWidgetActive(manifest, true);
  return installed[manifest.id];
}

function uninstall(id) {
  const entry = installed[id];
  if (!entry) return false;
  const question = isDownloadPackage(entry.manifest)
    ? "Remove " + entry.manifest.name + " from your library?"
    : "Uninstall " + entry.manifest.name + "?";
  if (!confirm(question)) return false;
  delete installed[id];
  saveInstalled();
  if (window.OSWindows) {
    window.OSWindows.close("app:" + registryId(id));
    window.OSWindows.close("store:" + id);
  }
  if (entry.manifest.type === "widget") unpinWidget(id);
  if (entry.manifest.type === "theme" && currentTheme()?.id === id) resetTheme();
  syncShell();
  return true;
}

function openDirect(manifest) {
  if (manifest.builtin) {
    if (window.OSApps) window.OSApps.open(manifest.builtin);
    else toast("That built-in app is not available in this shell.");
    return;
  }
  if (manifest.route) {
    if (window.OSWindows) window.OSWindows.close("app:store");
    location.hash = manifest.route;
  }
}

/* Hands the package to the browser as a real file download: the anchor points
   at the vendor's installer, so the browser's own download manager owns the
   transfer and the bytes never pass through Abyss. */
function downloadPackage(manifest, pkg) {
  const target = pkg || manifest.downloads[0];
  if (!target) return false;
  const alreadyInstalled = !!installed[manifest.id];
  const link = document.createElement("a");
  link.href = target.url;
  link.target = "_blank";
  link.rel = "noopener noreferrer";
  if (target.file) link.download = target.file;
  document.body.append(link);
  link.click();
  link.remove();
  if (!alreadyInstalled) {
    install(manifest, "catalog");
    if (isAndroidPackage(manifest)) showAndroidPrompt(manifest);
  }
  const platform = target.platform && manifest.downloads.length > 1 ? " for " + target.platform : "";
  toast("Downloading " + manifest.name + platform + "…");
  return true;
}

/* Android packages get one extra step: the row that launches them lives on the
   Games page, so offer to take the user there as soon as they install one. */
let androidPrompt = null;

function goToGames() {
  try {
    if (window.OSWindows && typeof window.OSWindows.close === "function")
      window.OSWindows.close("app:store");
    location.hash = "#games";
  } catch {}
  if (typeof window.showView === "function") {
    try { window.showView("v-games"); } catch {}
  }
}

function showAndroidPrompt(manifest) {
  if (!document.body) return;
  if (androidPrompt) androidPrompt.remove();

  const overlay = el("div", "os-store-prompt");
  overlay.setAttribute("role", "dialog");
  overlay.setAttribute("aria-modal", "true");
  overlay.setAttribute("aria-labelledby", "os-store-prompt-title");

  const card = el("div", "os-store-prompt-card");
  card.append(el("span", "os-store-prompt-badge", "ANDROID"));
  const title = el("h2", "", manifest.name + " is installed");
  title.id = "os-store-prompt-title";
  card.append(
    title,
    el("p", "", "Open Games and look for the Android Apps row to run it in the in-page Android runtime."),
  );

  const actions = el("div", "os-store-prompt-actions");
  const close = () => {
    overlay.remove();
    if (androidPrompt === overlay) androidPrompt = null;
    document.removeEventListener("keydown", onKey);
  };
  const onKey = (event) => {
    if (event.key === "Escape") close();
  };
  actions.append(
    button("Stay in the store", "os-store-btn", close),
    button("Go to Games", "os-store-btn is-primary", () => { close(); goToGames(); }),
  );
  card.append(actions);
  overlay.append(card);
  overlay.addEventListener("click", (event) => { if (event.target === overlay) close(); });
  document.addEventListener("keydown", onKey);
  document.body.append(overlay);
  androidPrompt = overlay;
  actions.lastChild.focus();
}

/* The APK runtime is client-side and cannot read cross-origin APKs itself, so
   the same-origin app proxy streams the package (subject to its 15 MiB cap). */
async function openAndroid(id) {
  const entry = installed[id];
  if (!entry) return null;
  const manifest = entry.manifest;
  const pkg = androidPackage(manifest);
  if (!pkg) {
    toast("This package has no Android download.");
    return null;
  }
  const runtime = window.ABYSSApk;
  if (!runtime || typeof runtime.openPackage !== "function") {
    toast("The Android runtime is not available in this shell.");
    return null;
  }
  /* The app proxy may still be probing whether this host serves /api/app-proxy. */
  try { await ensureAppProxyBase(); } catch {}
  let proxiedUrl = "";
  try { proxiedUrl = resolveAppUrl(pkg.url); } catch {}
  try {
    return await runtime.openPackage({
      name: manifest.name,
      url: pkg.url,
      proxiedUrl,
      file: pkg.file,
    });
  } catch {
    return null;
  }
}

function installedAndroid() {
  return Object.values(installed)
    .map((entry) => entry.manifest)
    .filter((manifest) => isAndroidPackage(manifest))
    .map((manifest) => ({
      id: manifest.id,
      name: manifest.name,
      icon: manifest.icon,
      summary: manifest.summary,
      version: manifest.version,
      package: androidPackage(manifest),
    }));
}

async function openEntry(id) {
  let entry = installed[id];
  if (!entry) {
    const candidate = entryMap().get(id);
    if (!candidate) return;
    if (candidate.manifest.builtin || candidate.manifest.route) {
      openDirect(candidate.manifest);
      return;
    }
    if (isAndroidPackage(candidate.manifest)) {
      downloadPackage(candidate.manifest);
      return;
    }
    entry = install(candidate.manifest, candidate.source);
  }
  const manifest = entry.manifest;
  if (isAndroidPackage(manifest)) {
    await openAndroid(manifest.id);
    return;
  }
  if (isDownloadPackage(manifest)) {
    downloadPackage(manifest);
    return;
  }
  if (manifest.builtin || manifest.route) {
    openDirect(manifest);
    return;
  }
  if (manifest.type === "theme") {
    applyTheme(manifest).then(() => {
      toast(manifest.name + " applied");
      paintStore();
    });
    return;
  }
  if (manifest.type === "widget") {
    setWidgetActive(manifest, true);
    toast(manifest.name + " pinned to the desktop");
    paintStore();
    return;
  }
  await ensureAppProxyBase();
  if (manifest.launchMode === "popup") {
    const opened = window.open(resolveAppUrl(manifest.entry, { launchMode: "proxy-iframe" }), "_blank", "noopener,noreferrer");
    if (!opened) toast("Allow pop-ups to open this app in a companion window.");
    return;
  }
  window.OSApps.open(registryId(manifest.id));
}

function entryManifest(id) {
  return installed[id]?.manifest || catalog.find((item) => item.id === id) || null;
}

function actionLabel(manifest) {
  if (isAndroidPackage(manifest)) return installed[manifest.id] ? "Open" : "Install";
  if (isDownloadPackage(manifest)) return installed[manifest.id] ? "Download again" : "Download";
  if (manifest.builtin || manifest.route) return "Open";
  const isInstalled = !!installed[manifest.id];
  if (!isInstalled) return "Install";
  if (manifest.type === "theme") return currentTheme()?.id === manifest.id ? "Applied" : "Apply theme";
  if (manifest.type === "widget") return "Pin widget";
  return "Open";
}

function makeCard(manifest) {
  const card = el("article", "os-store-card");
  card.dataset.appId = manifest.id;
  card.tabIndex = 0;
  card.addEventListener("click", () => { selectedId = manifest.id; paintStore(); });
  card.addEventListener("keydown", (event) => {
    if (event.key === "Enter" || event.key === " ") { event.preventDefault(); selectedId = manifest.id; paintStore(); }
  });
  const head = el("div", "os-store-card-head");
  const title = el("div", "os-store-card-title");
  title.append(el("b", "", manifest.name), el("small", "", manifest.author || "Unknown developer"));
  head.append(
    iconNode(manifest),
    title,
    el("span", "os-store-pill", isDownloadPackage(manifest) ? platformLabel(manifest) : manifest.type),
  );
  const summary = el("p", "os-store-card-summary", manifest.summary || manifest.description || "No description yet.");
  const foot = el("div", "os-store-card-foot");
  foot.append(el("span", "os-store-category", manifest.category));
  const action = button(actionLabel(manifest), "os-store-btn os-store-card-action", (event) => {
    event.stopPropagation();
    if (isAndroidPackage(manifest) && installed[manifest.id]) {
      openAndroid(manifest.id);
      return;
    }
    if (isDownloadPackage(manifest)) {
      downloadPackage(manifest);
      paintStore();
      return;
    }
    if (!manifest.builtin && !manifest.route && !installed[manifest.id]) install(manifest, "catalog");
    openEntry(manifest.id);
  });
  if (installed[manifest.id] && manifest.type === "theme" && currentTheme()?.id === manifest.id)
    action.classList.add("is-active");
  foot.append(action);
  card.append(head, summary, foot);
  return card;
}

function filteredCatalog() {
  const map = entryMap();
  let entries = [...map.values()];
  if (activeTab === "Installed") entries = entries.filter((entry) => installed[entry.manifest.id]);
  else if (activeTab !== "All") entries = entries.filter((entry) => entry.manifest.category === activeTab);
  if (typeFilter !== "all") entries = entries.filter((entry) => entry.manifest.type === typeFilter);
  const needle = query.trim().toLowerCase();
  if (needle) {
    entries = entries.filter((entry) => {
      const manifest = entry.manifest;
      return [manifest.name, manifest.summary, manifest.description, manifest.author, manifest.category, ...(manifest.tags || [])]
        .join(" ").toLowerCase().includes(needle);
    });
  }
  entries.sort((a, b) => {
    const ai = installed[a.manifest.id] ? 1 : 0;
    const bi = installed[b.manifest.id] ? 1 : 0;
    return bi - ai || a.manifest.name.localeCompare(b.manifest.name);
  });
  return entries;
}

function paintTabs(host) {
  const tabs = ["All", ...MANIFEST_CATEGORIES, "Installed"];
  host.textContent = "";
  for (const tab of tabs) {
    const node = button(tab, "os-store-tab" + (activeTab === tab ? " is-active" : ""), () => {
      activeTab = tab;
      selectedId = null;
      paintStore();
    });
    host.append(node);
  }
}

function paintHero(host, entries) {
  host.textContent = "";
  if (activeTab !== "All" || query) return;
  const featured =
    entries.find((entry) => !entry.manifest.builtin && !entry.manifest.route && !installed[entry.manifest.id]) ||
    entries.find((entry) => !entry.manifest.builtin && !entry.manifest.route) ||
    entries[0];
  if (!featured) return;
  const manifest = featured.manifest;
  const card = el("section", "os-store-hero");
  const copy = el("div", "os-store-hero-copy");
  copy.append(el("span", "os-store-eyebrow", "FEATURED IN THE STORE"), el("h2", "", manifest.name));
  copy.append(el("p", "", manifest.description || manifest.summary));
  const actions = el("div", "os-store-hero-actions");
  const heroLabel = isAndroidPackage(manifest)
    ? installed[manifest.id] ? "Open" : "Install featured app"
    : isDownloadPackage(manifest)
      ? "Download featured app"
      : installed[manifest.id] || manifest.builtin || manifest.route
        ? "Open"
        : "Install featured app";
  actions.append(button(heroLabel, "os-store-btn is-primary", () => {
    if (isAndroidPackage(manifest) && installed[manifest.id]) {
      openAndroid(manifest.id);
      return;
    }
    if (isDownloadPackage(manifest)) {
      downloadPackage(manifest);
      paintStore();
      return;
    }
    if (!manifest.builtin && !manifest.route && !installed[manifest.id]) install(manifest, "catalog");
    openEntry(manifest.id);
  }));
  actions.append(button("View details", "os-store-btn", () => { selectedId = manifest.id; paintStore(); }));
  copy.append(actions);
  const art = el("div", "os-store-hero-art");
  art.append(iconNode(manifest));
  art.append(el("span", "", manifest.category + " · " + manifest.version));
  card.append(copy, art);
  host.append(card);
}

function paintGrid(host, entries) {
  host.textContent = "";
  if (loading) {
    host.append(el("div", "os-store-empty", "Loading the catalog…"));
    return;
  }
  if (catalogError) {
    const empty = el("div", "os-store-empty");
    empty.append(el("p", "", catalogError));
    empty.append(button("Retry catalog", "os-store-btn", () => void loadCatalog()));
    host.append(empty);
    return;
  }
  if (!entries.length) {
    host.append(el("div", "os-store-empty", activeTab === "Installed" ? "Nothing installed yet. Browse the catalog and install an app." : "No packages match this filter."));
    return;
  }
  for (const entry of entries) host.append(makeCard(entry.manifest));
}

function paintDetail(host) {
  if (!selectedId) {
    host.hidden = true;
    host.textContent = "";
    return;
  }
  const manifest = entryManifest(selectedId);
  if (!manifest) {
    selectedId = null;
    host.hidden = true;
    return;
  }
  const entry = installed[manifest.id];
  const direct = !!(manifest.builtin || manifest.route);
  host.hidden = false;
  host.textContent = "";
  const close = button("×", "os-store-detail-close", () => { selectedId = null; paintStore(); });
  close.setAttribute("aria-label", "Close details");
  const head = el("div", "os-store-detail-head");
  head.append(iconNode(manifest), el("div", "", ""));
  head.lastChild.append(el("h2", "", manifest.name), el("p", "", manifest.summary || manifest.description || ""));
  host.append(close, head);
  host.append(el("p", "os-store-detail-copy", manifest.description || manifest.summary || "No description provided."));
  const downloadable = isDownloadPackage(manifest);
  const facts = el("dl", "os-store-facts");
  const rows = [
    ["Version", manifest.version],
    ["Author", manifest.author],
    ["Category", manifest.category],
    ["Type", downloadable ? "Downloadable package" : manifest.type],
    ["Source", entry ? entry.source : "catalog"],
  ];
  if (downloadable) rows.push(["Platforms", platformLabel(manifest)]);
  for (const [label, value] of rows) {
    facts.append(el("dt", "", label), el("dd", "", value));
  }
  host.append(facts);
  if (manifest.homepage) {
    const link = el("a", "os-store-link", manifest.homepage);
    link.href = manifest.homepage;
    link.target = "_blank";
    link.rel = "noopener noreferrer";
    host.append(link);
  }
  /* A downloaded installer has no window to launch, so the launch-mode picker
     only shows for packages the shell actually mounts. */
  if (!downloadable) {
    const modeLabel = el("label", "os-store-field");
    modeLabel.append(el("span", "", "Launch mode"));
    const select = document.createElement("select");
    for (const [value, label] of [["proxy-iframe", "Proxy iframe (recommended)"], ["direct-iframe", "Direct iframe"], ["popup", "Companion window"]]) {
      const option = document.createElement("option");
      option.value = value;
      option.textContent = label;
      select.append(option);
    }
    select.value = manifest.launchMode;
    select.disabled = !entry || direct;
    select.addEventListener("change", () => {
      draftMode[manifest.id] = select.value;
      if (installed[manifest.id]) {
        installed[manifest.id].manifest.launchMode = select.value;
        saveInstalled();
        syncShell();
        toast("Launch mode updated. Reopen the app to apply it.");
      }
    });
    modeLabel.append(select);
    host.append(modeLabel);
  }
  const permissions = manifest.permissions.length ? manifest.permissions.join(", ") : "No privileged capabilities";
  host.append(el("p", "os-store-permissions", "Permissions: " + permissions));
  const actions = el("div", "os-store-detail-actions");
  if (downloadable) {
    if (isAndroidPackage(manifest)) {
      if (!entry) {
        actions.append(button("Install", "os-store-btn is-primary", () => { downloadPackage(manifest); paintStore(); }));
      } else {
        actions.append(button("Open", "os-store-btn is-primary", () => openAndroid(manifest.id)));
        actions.append(button("Download APK", "os-store-btn", () => { downloadPackage(manifest, androidPackage(manifest)); paintStore(); }));
        actions.append(button("Remove from library", "os-store-btn is-danger", () => { if (uninstall(manifest.id)) { selectedId = null; paintStore(); } }));
      }
    } else {
      for (const pkg of manifest.downloads) {
        const label = "Download" + (pkg.platform ? " for " + pkg.platform : "") + (pkg.file ? " · " + pkg.file : "");
        actions.append(button(label, "os-store-btn" + (pkg === manifest.downloads[0] ? " is-primary" : ""), () => {
          downloadPackage(manifest, pkg);
          paintStore();
        }));
      }
      if (entry) actions.append(button("Remove from library", "os-store-btn is-danger", () => { if (uninstall(manifest.id)) { selectedId = null; paintStore(); } }));
    }
  } else if (direct) {
    actions.append(button("Open", "os-store-btn is-primary", () => openEntry(manifest.id)));
  } else if (!entry) {
    actions.append(button("Install", "os-store-btn is-primary", () => { install(manifest, "catalog"); openEntry(manifest.id); }));
  } else {
    actions.append(button(actionLabel(manifest), "os-store-btn is-primary", () => openEntry(manifest.id)));
    if (manifest.type === "widget") actions.append(button("Unpin", "os-store-btn", () => { setWidgetActive(manifest, false); paintStore(); }));
    actions.append(button("Uninstall", "os-store-btn is-danger", () => { if (uninstall(manifest.id)) { selectedId = null; paintStore(); } }));
  }
  host.append(actions);
}

function field(label, input) {
  const wrap = el("label", "os-store-field");
  wrap.append(el("span", "", label), input);
  return wrap;
}

function textInput(placeholder, value) {
  const input = document.createElement("input");
  input.type = "text";
  input.placeholder = placeholder;
  input.value = value || "";
  return input;
}

function paintPanel(host) {
  host.textContent = "";
  if (!panel) {
    host.hidden = true;
    return;
  }
  host.hidden = false;
  const close = button("×", "os-store-detail-close", () => { panel = null; paintStore(); });
  close.setAttribute("aria-label", "Close panel");
  host.append(close);
  if (panel === "builder") {
    host.append(el("h2", "", "Add a website as an app"));
    host.append(el("p", "os-store-muted", "Paste any URL. External sites default to a proxy iframe so frame-blocking headers do not stop them."));
    const form = document.createElement("form");
    form.className = "os-store-form";
    const url = textInput("https://example.com", "");
    const name = textInput("My web app", "");
    const icon = textInput("🌐", "🌐");
    const category = document.createElement("select");
    for (const item of ["Apps", "Games", "Media", "Utilities", "Widgets"]) {
      const option = document.createElement("option");
      option.value = item;
      option.textContent = item;
      category.append(option);
    }
    const mode = document.createElement("select");
    for (const [value, label] of [["proxy-iframe", "Proxy iframe"], ["direct-iframe", "Direct iframe"], ["popup", "Companion window"]]) {
      const option = document.createElement("option");
      option.value = value;
      option.textContent = label;
      mode.append(option);
    }
    form.append(field("Website URL", url), field("Name", name), field("Icon (emoji or image URL)", icon), field("Category", category), field("Launch mode", mode));
    const actions = el("div", "os-store-detail-actions");
    actions.append(button("Install and open", "os-store-btn is-primary", () => {
      try {
        const target = new URL(url.value.trim());
        if (!/^https?:$/.test(target.protocol)) throw new Error("Use an http(s) URL.");
        const slug = (name.value.trim() || target.hostname).toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 40) || "web-app";
        const manifest = normalizeManifest({
          id: "user." + slug + "." + Date.now().toString(36),
          name: name.value.trim() || target.hostname,
          version: "1.0.0",
          summary: "Custom web app installed from " + target.hostname,
          description: "A user-created shortcut to " + target.href,
          author: "You",
          tags: ["custom", "shortcut"],
          category: category.value,
          icon: icon.value.trim() || "🌐",
          type: "shortcut",
          entry: target.href,
          launchMode: mode.value,
          window: { width: 1020, height: 700 },
          permissions: ["notifications", "storage"],
        }, "custom-url");
        installed[manifest.id] = { manifest, installedAt: new Date().toISOString(), source: "custom-url" };
        saveInstalled();
        syncShell();
        panel = null;
        activeTab = "Installed";
        selectedId = manifest.id;
        paintStore();
        openEntry(manifest.id);
      } catch (error) {
        toast(error.message || "Enter a valid URL.");
      }
    }));
    actions.append(button("Cancel", "os-store-btn", () => { panel = null; paintStore(); }));
    form.append(actions);
    form.addEventListener("submit", (event) => event.preventDefault());
    host.append(form);
  } else if (panel === "sideload") {
    host.append(el("h2", "", "Load unpacked or a manifest URL"));
    host.append(el("p", "os-store-muted", "Load a remote manifest.json, paste raw manifest JSON, or choose a local JSON file. Manifests are validated before anything is installed."));
    const remote = textInput("https://developer.example/manifest.json", "");
    const remoteRow = el("div", "os-store-inline");
    remoteRow.append(remote, button("Load URL", "os-store-btn", async () => {
      try {
        const target = new URL(remote.value.trim(), location.href);
        const fetchUrl = target.origin === location.origin ? target.href : resolveAppUrl(target.href, { launchMode: "proxy-iframe" });
        const response = await fetch(fetchUrl, { cache: "no-store" });
        if (!response.ok) throw new Error("Manifest request failed with " + response.status + ".");
        const manifest = normalizeManifest(await response.json(), target.href);
        install(manifest, "manifest-url");
        toast(manifest.name + " installed");
        selectedId = manifest.id;
        panel = null;
        paintStore();
      } catch (error) {
        toast(error.message || "Could not load that manifest.");
      }
    }));
    host.append(remoteRow);
    const raw = document.createElement("textarea");
    raw.className = "os-store-textarea";
    raw.rows = 11;
    raw.placeholder = '{"id":"dev.example.app","name":"My app","version":"1.0.0","type":"app","entry":"https://example.com/"}';
    host.append(field("Raw manifest JSON", raw));
    const actions = el("div", "os-store-detail-actions");
    actions.append(button("Validate and install", "os-store-btn is-primary", () => {
      try {
        const manifest = normalizeManifest(JSON.parse(raw.value), "sideload");
        install(manifest, "sideload");
        toast(manifest.name + " installed");
        selectedId = manifest.id;
        panel = null;
        paintStore();
      } catch (error) {
        toast(error.message || "That manifest is not valid.");
      }
    }));
    const file = document.createElement("input");
    file.type = "file";
    file.accept = "application/json,.json";
    file.hidden = true;
    file.addEventListener("change", async () => {
      try {
        const text = await file.files[0].text();
        const manifest = normalizeManifest(JSON.parse(text), "sideload-file");
        install(manifest, "sideload-file");
        toast(manifest.name + " installed");
        selectedId = manifest.id;
        panel = null;
        paintStore();
      } catch (error) {
        toast(error.message || "That file is not a valid manifest.");
      }
    });
    actions.append(button("Choose manifest JSON", "os-store-btn", () => file.click()));
    actions.append(file);
    actions.append(button("Cancel", "os-store-btn", () => { panel = null; paintStore(); }));
    host.append(actions);
  } else if (panel === "proxy") {
    host.append(el("h2", "", "App proxy settings"));
    host.append(el("p", "os-store-muted", "External apps default to this endpoint. The built-in endpoint is /api/app-proxy; use a custom path or ?url= endpoint if you run a separate proxy."));
    const input = textInput("/api/app-proxy", proxyBase());
    host.append(field("Proxy endpoint", input));
    host.append(el("p", "os-store-note", "The endpoint strips frame-blocking headers, rewrites links and CSS, blocks private hosts, and keeps all proxied frames sandboxed."));
    const actions = el("div", "os-store-detail-actions");
    actions.append(button("Save endpoint", "os-store-btn is-primary", () => {
      try {
        localStorage.setItem("abyss_app_proxy_base", input.value.trim() || "/api/app-proxy");
        toast("Proxy endpoint saved");
        panel = null;
        paintStore();
      } catch {
        toast("Could not save the proxy endpoint.");
      }
    }));
    actions.append(button("Reset to built-in", "os-store-btn", () => {
      try { localStorage.removeItem("abyss_app_proxy_base"); } catch {}
      input.value = "/api/app-proxy";
      toast("Using the built-in app proxy");
    }));
    actions.append(button("Close", "os-store-btn", () => { panel = null; paintStore(); }));
    host.append(actions);
  }
}

function exportInstalled() {
  const payload = {
    version: 1,
    exportedAt: new Date().toISOString(),
    installed: Object.values(installed).map((entry) => entry.manifest),
  };
  const blob = new Blob([JSON.stringify(payload, null, 2)], { type: "application/json" });
  const link = document.createElement("a");
  link.href = URL.createObjectURL(blob);
  link.download = "abyss-installed-apps.json";
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 1000);
}

async function importInstalled(file) {
  if (!file) return;
  try {
    const data = JSON.parse(await file.text());
    const list = Array.isArray(data) ? data : Array.isArray(data.installed) ? data.installed : [];
    if (!list.length) throw new Error("No manifests found in that file.");
    let count = 0;
    for (const raw of list) {
      try {
        install(normalizeManifest(raw, "import"), "import");
        count++;
      } catch {}
    }
    toast("Imported " + count + " package" + (count === 1 ? "" : "s"));
    activeTab = "Installed";
    paintStore();
  } catch (error) {
    toast(error.message || "Could not import that file.");
  }
}

function buildStore(body, api) {
  bodyRef = body;
  apiRef = api;
  body.classList.add("os-store-app");
  api.setTitle("App Store");
  body.textContent = "";
  api.window.addEventListener("oswindowclosed", () => {
    if (bodyRef === body) bodyRef = null;
  }, { once: true });

  const shell = el("div", "os-store-shell");
  const header = el("header", "os-store-header");
  const brand = el("div", "os-store-brand");
  const logo = el("span", "os-store-logo");
  logo.innerHTML = STORE_ICON;
  brand.append(logo, el("div", "", "ABYSS STORE"), el("small", "", "Native apps you download"));
  const tools = el("div", "os-store-header-tools");
  const search = document.createElement("input");
  search.type = "search";
  search.placeholder = "Search the store…";
  search.className = "os-store-search";
  search.value = query;
  search.addEventListener("input", () => { query = search.value; paintGrid(grid, filteredCatalog()); });
  const installedCount = el("span", "os-store-count", Object.keys(installed).length + " installed");
  tools.append(search, installedCount);
  tools.append(button("Add URL app", "os-store-btn is-primary", () => { panel = "builder"; paint(); }));
  tools.append(button("Developer", "os-store-btn", () => { panel = "sideload"; paint(); }));
  tools.append(button("Proxy", "os-store-btn", () => { panel = "proxy"; paint(); }));
  const fileImport = document.createElement("input");
  fileImport.type = "file";
  fileImport.accept = "application/json,.json";
  fileImport.hidden = true;
  fileImport.addEventListener("change", () => { importInstalled(fileImport.files[0]); fileImport.value = ""; });
  tools.append(button("Import", "os-store-btn", () => fileImport.click()), fileImport);
  tools.append(button("Export", "os-store-btn", exportInstalled));
  header.append(brand, tools);

  const tabs = el("nav", "os-store-tabs");
  tabs.setAttribute("aria-label", "Store categories");
  const type = document.createElement("select");
  type.className = "os-store-filter";
  type.setAttribute("aria-label", "Package type");
  for (const [value, label] of [["all", "All types"], ...MANIFEST_TYPES.map((item) => [item, item[0].toUpperCase() + item.slice(1)])]) {
    const option = document.createElement("option");
    option.value = value;
    option.textContent = label;
    type.append(option);
  }
  type.addEventListener("change", () => { typeFilter = type.value; paint(); });
  const tabsRow = el("div", "os-store-tabs-row");
  tabsRow.append(tabs, type);

  const hero = el("div", "os-store-hero-slot");
  const grid = el("main", "os-store-grid");
  grid.setAttribute("aria-live", "polite");
  const detail = el("aside", "os-store-detail");
  detail.hidden = true;
  const panelHost = el("aside", "os-store-panel");
  panelHost.hidden = true;
  const footer = el("footer", "os-store-footer", "Proxy-backed windows · sandboxed iframes · scoped SDK storage · themes limited to CSS variables");
  shell.append(header, tabsRow, hero, grid, detail, panelHost, footer);
  body.append(shell);

  function paint() {
    if (!bodyRef) return;
    installedCount.textContent = Object.keys(installed).length + " installed";
    search.value = query;
    type.value = typeFilter;
    paintTabs(tabs);
    const entries = filteredCatalog();
    paintHero(hero, entries);
    paintGrid(grid, entries);
    paintDetail(detail);
    paintPanel(panelHost);
    if (panel === "builder" || panel === "sideload" || panel === "proxy") panelHost.scrollIntoView({ block: "nearest" });
  }
  paint();
}

function catalogUrls() {
  const urls = [];
  try { urls.push(new URL("../store/catalog.json", import.meta.url).href); } catch {}
  try { urls.push(new URL("/store/catalog.json", location.origin).href); } catch {}
  try { urls.push(new URL("store/catalog.json", document.baseURI).href); } catch {}
  return [...new Set(urls)];
}

async function loadCatalog() {
  loading = true;
  catalogError = "";
  if (bodyRef) paintStore();
  // Standalone editions bake the catalog into the page; a null-origin fetch
  // of store/catalog.json cannot succeed without a server.
  const baked = typeof window !== "undefined" ? window.__ABYSS_STORE_CATALOG__ : null;
  if (baked) {
    catalog = (Array.isArray(baked) ? baked : baked.apps || [])
      .map((entry) => {
        try { return normalizeManifest(entry, "catalog"); } catch { return null; }
      })
      .filter(Boolean);
    loading = false;
    if (bodyRef) paintStore();
    return;
  }
  let lastError = null;
  for (const url of catalogUrls()) {
    try {
      const response = await fetch(url, { cache: "no-store" });
      if (!response.ok) {
        lastError = new Error("The store catalog returned " + response.status + " from " + url);
        continue;
      }
      const data = await response.json();
      catalog = (Array.isArray(data) ? data : data.apps || [])
        .map((entry) => {
          try { return normalizeManifest(entry, "catalog"); } catch { return null; }
        })
        .filter(Boolean);
      if (!catalog.length) throw new Error("The store catalog is empty.");
      lastError = null;
      break;
    } catch (error) {
      lastError = error;
    }
  }
  if (lastError) catalogError = lastError.message || "The store catalog could not be loaded.";
  loading = false;
  if (bodyRef) paintStore();
}

function paintStore() {
  if (!bodyRef) return;
  const shell = bodyRef.querySelector(".os-store-shell");
  if (!shell) return;
  const count = shell.querySelector(".os-store-count");
  if (count) count.textContent = Object.keys(installed).length + " installed";
  const grid = shell.querySelector(".os-store-grid");
  const hero = shell.querySelector(".os-store-hero-slot");
  const tabs = shell.querySelector(".os-store-tabs");
  const detail = shell.querySelector(".os-store-detail");
  const panelHost = shell.querySelector(".os-store-panel");
  if (tabs) paintTabs(tabs);
  const entries = filteredCatalog();
  if (hero) paintHero(hero, entries);
  if (grid) paintGrid(grid, entries);
  if (detail) paintDetail(detail);
  if (panelHost) paintPanel(panelHost);
}

window.OSStore = {
  installed: () => Object.values(installed),
  installedOfType: (type) => Object.values(installed).filter((entry) => entry.manifest.type === type),
  installedAndroid,
  openAndroid,
  catalog: () => catalog.slice(),
  install,
  uninstall,
  open: openEntry,
  refresh: syncShell,
};

window.OSApps.register({
  id: "store",
  name: "App Store",
  icon: STORE_ICON,
  aliases: ["store", "app store", "apps", "install", "widgets", "themes"],
  build: buildStore,
  size: [1120, 760],
});

syncRegistry();
void ensureAppProxyBase();
loadCatalog();
if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", () => {
  syncShell();
  window.addEventListener("osinstallchange", syncShell);
});
else {
  syncShell();
  window.addEventListener("osinstallchange", syncShell);
}
