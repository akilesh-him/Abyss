/*
 * Cloud Gaming Browser frontend.
 *
 * Scramjet v2's Controller consumes a ProxyTransport directly; BareMux is a v1
 * API and is not part of this path. Epoxy is initialized eagerly so the shell
 * reports a real Ready/Error state before the first navigation.
 */

const STORAGE_PREFIX = "cloud-gaming-shell:";
const BASE_PATH = new URL("./", location.href).pathname;
const SW_URL = new URL("sw.js", location.href).href;
const SW_SCOPE = BASE_PATH;
const SCRAMJET_PREFIX = `${BASE_PATH}scramjet/`;
const WISP_URL = `${location.protocol === "https:" ? "wss:" : "ws:"}//${location.host}${BASE_PATH}wisp/`;
const PANIC_HOTKEYS = new Set(["escape-tilde", "escape", "tilde", "ctrl-shift-h"]);

/* The controller injects these paths into proxied documents, so they must be
   absolute. They are derived from this page's directory, never from a hardcoded
   root path, so the shell stays inside its own deployment directory. */
const ENGINE = {
  scramjetPath: `${BASE_PATH}vendor/scramjet/scramjet.js`,
  injectPath: `${BASE_PATH}vendor/controller/controller.inject.js`,
  wasmPath: `${BASE_PATH}vendor/scramjet/scramjet.wasm`,
  virtualWasmPath: "scramjet.wasm.js",
};

const frame = document.getElementById("frame");
const empty = document.getElementById("empty");
const form = document.getElementById("url-form");
const input = document.getElementById("url-input");
const recentList = document.getElementById("recent-urls");
const launchButton = document.getElementById("launch");
const backButton = document.getElementById("back");
const forwardButton = document.getElementById("forward");
const reloadButton = document.getElementById("reload");
const fullscreenButton = document.getElementById("fullscreen");
const pointerLockButton = document.getElementById("pointer-lock");
const panicButton = document.getElementById("panic");
const settingsButton = document.getElementById("settings-open");
const hud = document.getElementById("hud");
const hudMore = document.getElementById("hud-more");
const settingsDialog = document.getElementById("settings-dialog");
const settingsForm = document.getElementById("settings-form");
const settingsPrimary = document.getElementById("setting-primary");
const settingsFallbacks = document.getElementById("setting-fallbacks");
const wispDefaultHint = document.getElementById("setting-primary-hint");
const settingsPanic = document.getElementById("setting-panic");
const settingsError = document.getElementById("settings-error");
const settingsCancel = document.getElementById("settings-cancel");
const connPill = document.getElementById("conn-pill");
const connText = document.getElementById("conn-text");
const wispSelect = document.getElementById("wisp-select");
const wispPing = document.getElementById("wisp-ping");
const gamepadIndicator = document.getElementById("gamepad-indicator");
const statusLine = document.getElementById("status");
const quickButtons = [...document.querySelectorAll("[data-url]")];
const decoy = document.getElementById("decoy");
const favicon = document.getElementById("favicon");
const presetGrid = document.getElementById("preset-grid");
const presetAdd = document.getElementById("preset-add");
const cloakedLaunch = document.getElementById("cloaked-launch");
const configExport = document.getElementById("config-export");
const configImport = document.getElementById("config-import");
const configFile = document.getElementById("config-file");
const presetDialog = document.getElementById("preset-dialog");
const presetDialogTitle = document.getElementById("preset-dialog-title");
const presetForm = document.getElementById("preset-form");
const presetIdInput = document.getElementById("preset-id");
const presetName = document.getElementById("preset-name");
const presetUrl = document.getElementById("preset-url");
const presetWisp = document.getElementById("preset-wisp");
const presetViewport = document.getElementById("preset-viewport");
const presetUa = document.getElementById("preset-ua");
const presetError = document.getElementById("preset-error");
const presetDelete = document.getElementById("preset-delete");
const presetCancel = document.getElementById("preset-cancel");
const telemetryToggle = document.getElementById("telemetry-toggle");
const telemetryBadge = document.getElementById("telemetry");
const telemetryFps = document.getElementById("t-fps");
const telemetryPing = document.getElementById("t-ping");
const telemetryJitter = document.getElementById("t-jitter");
const telemetryBuffer = document.getElementById("t-buffer");
const settingsCloak = document.getElementById("setting-cloak");
const settingsCloakTitle = document.getElementById("setting-cloak-title");
const settingsMuteBg = document.getElementById("setting-mute-bg");
const settingsThrottleBg = document.getElementById("setting-throttle-bg");
const settingsTheme = document.getElementById("setting-theme");
const settingsAccent = document.getElementById("setting-accent");
const settingsBlur = document.getElementById("setting-blur");
const settingsBlurValue = document.getElementById("setting-blur-value");
const sessionTabs = document.getElementById("session-tabs");
const newSessionButton = document.getElementById("new-session");
const splitToggle = document.getElementById("split-toggle");
const themeOpen = document.getElementById("theme-open");
const audioGain = document.getElementById("audio-gain");
const audioGainLabel = document.getElementById("audio-gain-label");
const audioMuteButton = document.getElementById("audio-mute");
const settingsDeadzone = document.getElementById("setting-deadzone");
const settingsDeadzoneValue = document.getElementById("setting-deadzone-value");
const settingsInvertY = document.getElementById("setting-invert-y");
const settingsVpadEnabled = document.getElementById("setting-vpad-enabled");
const settingsVpadUp = document.getElementById("setting-vpad-up");
const settingsVpadDown = document.getElementById("setting-vpad-down");
const settingsVpadLeft = document.getElementById("setting-vpad-left");
const settingsVpadRight = document.getElementById("setting-vpad-right");
const settingsVpadA = document.getElementById("setting-vpad-a");
const settingsVpadB = document.getElementById("setting-vpad-b");
const controllerReadout = document.getElementById("controller-readout");
const testLeft = document.getElementById("test-left");
const testRight = document.getElementById("test-right");
const testButtons = document.getElementById("test-buttons");
const presetDeadzone = document.getElementById("preset-deadzone");
const presetDeadzoneValue = document.getElementById("preset-deadzone-value");
const presetInvertY = document.getElementById("preset-invert-y");
const viewportSelect = document.getElementById("viewport-select");
const benchmarkRun = document.getElementById("benchmark-run");
const benchmarkStatus = document.getElementById("benchmark-status");
const benchmarkTable = document.getElementById("benchmark-table");
const stallBanner = document.getElementById("stall-banner");
const recovery = document.getElementById("recovery");
const recoveryTitle = document.getElementById("recovery-title");
const recoveryDetail = document.getElementById("recovery-detail");
const recoveryRetry = document.getElementById("recovery-retry");
const recoveryRelay = document.getElementById("recovery-relay");
const recoveryDirect = document.getElementById("recovery-direct");
const recoveryDismiss = document.getElementById("recovery-dismiss");
const stallMessage = document.getElementById("stall-message");
const stallDismiss = document.getElementById("stall-dismiss");
const softReconnect = document.getElementById("soft-reconnect");

const originalTitle = document.title;
const originalFavicon = favicon.getAttribute("href");
const DECOY_FAVICON = `data:image/svg+xml,${encodeURIComponent(
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 16 16"><rect width="16" height="16" rx="3" fill="#f1f3f4"/><path d="M5 4h4.2a3 3 0 0 1 0 6H7v3H5V4zm2 2v2h2.2a1 1 0 0 0 0-2H7z" fill="#5f6368"/></svg>'
)}`;

const state = {
  controller: null,
  frame: null,
  transport: null,
  serviceWorker: null,
  activeWisp: "",
  currentUrl: "",
  ready: false,
};

let connectPromise = null;
let panicActive = false;
let lastEscapeAt = 0;
let hudTimer = null;

/* ------------------------------------------------------------------ storage */

function loadJSON(key, fallback) {
  try {
    const raw = localStorage.getItem(STORAGE_PREFIX + key);
    return raw ? JSON.parse(raw) : fallback;
  } catch {
    return fallback;
  }
}

function saveJSON(key, value) {
  try {
    localStorage.setItem(STORAGE_PREFIX + key, JSON.stringify(value));
  } catch {
    /* Private mode / quota: settings remain in memory for this session. */
  }
}

function normalizeWispUrl(raw) {
  const value = String(raw || "").trim();
  if (!value) return "";
  try {
    const url = new URL(value);
    if (url.protocol === "wss:") return url.href;
    const local = ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname);
    return url.protocol === "ws:" && local ? url.href : "";
  } catch {
    return "";
  }
}

/* Relays advertised by the server (WISP_URL / WISP_URLS). The shell's default
   is the first of these; the same-origin /wisp/ endpoint is the fallback when
   the deployment configures neither. */
let serverWisps = [];
let defaultWisp = normalizeWispUrl(WISP_URL) || WISP_URL;
const storedSettings = loadJSON("settings", {});
const CLOAK_IDS = new Set(["default", "new-tab", "docs", "classroom", "custom"]);
const settings = {
  /* Empty means "use the server default" rather than a hardcoded relay. */
  primaryWisp: normalizeWispUrl(storedSettings.primaryWisp),
  fallbackWisps: [],
  panicHotkey: PANIC_HOTKEYS.has(storedSettings.panicHotkey)
    ? storedSettings.panicHotkey
    : "escape-tilde",
  cloak: CLOAK_IDS.has(storedSettings.cloak) ? storedSettings.cloak : "default",
  cloakTitle:
    typeof storedSettings.cloakTitle === "string" ? storedSettings.cloakTitle.slice(0, 60) : "",
  telemetry: storedSettings.telemetry === true,
  wakeLock: storedSettings.wakeLock !== false,
  muteBackground: storedSettings.muteBackground !== false,
  throttleBackground: storedSettings.throttleBackground !== false,
  deadzone: clampPercent(storedSettings.deadzone, 8),
  invertY: storedSettings.invertY === true,
  audioGain: Math.min(200, Math.max(0, Number(storedSettings.audioGain ?? 100))),
  audioMuted: storedSettings.audioMuted === true,
  vpad: {
    enabled: storedSettings.vpad?.enabled === true,
    up: keyToken(storedSettings.vpad?.up, "w"),
    down: keyToken(storedSettings.vpad?.down, "s"),
    left: keyToken(storedSettings.vpad?.left, "a"),
    right: keyToken(storedSettings.vpad?.right, "d"),
    a: keyToken(storedSettings.vpad?.a, " "),
    b: keyToken(storedSettings.vpad?.b, "Shift"),
  },
};

function clampPercent(value, fallback) {
  const number = Number(value);
  if (!Number.isFinite(number)) return fallback;
  return Math.min(30, Math.max(0, Math.round(number)));
}

function keyToken(value, fallback) {
  if (typeof value !== "string" || value.length === 0) return fallback;
  return value.slice(0, 12);
}

function normalizeKeyToken(value) {
  return String(value ?? "").toLowerCase();
}

const THEMES = {
  abyssal: {
    bg: "#080a0f",
    panel: "rgba(13, 16, 24, 0.9)",
    line: "rgba(255, 255, 255, 0.1)",
    text: "#edf0f7",
    muted: "#98a1b3",
    accent: "#57e3b2",
    accentInk: "#042117",
    warn: "#f3c969",
    danger: "#ff8a8a",
  },
  neon: {
    bg: "#07040f",
    panel: "rgba(20, 8, 38, 0.9)",
    line: "rgba(255, 92, 246, 0.16)",
    text: "#f7edff",
    muted: "#b39ccb",
    accent: "#ff5cf6",
    accentInk: "#210021",
    warn: "#ffd166",
    danger: "#ff6b8a",
  },
  oled: {
    bg: "#000000",
    panel: "rgba(0, 0, 0, 0.94)",
    line: "rgba(255, 255, 255, 0.13)",
    text: "#ffffff",
    muted: "#a0a0a0",
    accent: "#7dd3fc",
    accentInk: "#00212e",
    warn: "#fde68a",
    danger: "#fca5a5",
  },
  retro: {
    bg: "#14140f",
    panel: "rgba(30, 34, 24, 0.92)",
    line: "rgba(180, 220, 120, 0.2)",
    text: "#e6f2c8",
    muted: "#a3b18a",
    accent: "#b8e986",
    accentInk: "#1a2408",
    warn: "#f2d479",
    danger: "#ff9e9e",
  },
};

const storedTheme = loadJSON("theme", {});
const theme = {
  name: Object.hasOwn(THEMES, storedTheme.name) ? storedTheme.name : "abyssal",
  accent:
    typeof storedTheme.accent === "string" && /^#[0-9a-f]{6}$/i.test(storedTheme.accent)
      ? storedTheme.accent
      : "",
  blur: Number.isFinite(Number(storedTheme.blur))
    ? Math.min(30, Math.max(0, Number(storedTheme.blur)))
    : 16,
};

const sessions = [];
let activeSessionId = null;
let splitView = false;
let pendingNewSession = false;
let sessionCounter = 0;

for (const raw of Array.isArray(storedSettings.fallbackWisps) ? storedSettings.fallbackWisps : []) {
  const url = normalizeWispUrl(raw);
  if (url && url !== effectiveWisp() && !settings.fallbackWisps.includes(url)) {
    settings.fallbackWisps.push(url);
  }
}

let recent = loadJSON("recent", []);
if (!Array.isArray(recent)) recent = [];
recent = recent.filter((url) => typeof url === "string").slice(0, 8);

const PRESET_VIEWPORTS = new Set(["native", "1080p", "720p", "16-9", "21-9"]);
const PRESET_UAS = new Set(["default", "desktop-chrome", "steam-deck", "mobile-touch"]);
const UA_PROFILES = {
  "desktop-chrome": {
    userAgent:
      "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36",
    platform: "Win32",
    maxTouchPoints: 0,
    vendor: "Google Inc.",
  },
  "steam-deck": {
    userAgent:
      "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36",
    platform: "Linux x86_64",
    maxTouchPoints: 0,
    vendor: "Google Inc.",
  },
  "mobile-touch": {
    userAgent:
      "Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1",
    platform: "iPhone",
    maxTouchPoints: 5,
    vendor: "Apple Computer, Inc.",
  },
};
const DEFAULT_PRESETS = [
  {
    id: "geforce-now",
    name: "GeForce NOW",
    url: "https://geforcenow.com/",
    wisp: "",
    viewport: "native",
    ua: "default",
  },
  {
    id: "now-gg",
    name: "now.gg",
    url: "https://now.gg/",
    wisp: "",
    viewport: "native",
    ua: "default",
  },
];

function normalizePreset(raw) {
  if (!raw || typeof raw !== "object") return null;
  const url = normalizeUrl(raw.url);
  if (!url) return null;
  return {
    id: typeof raw.id === "string" && raw.id ? raw.id : `preset-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    name: String(raw.name || new URL(url).hostname).slice(0, 40),
    url,
    wisp: normalizeWispUrl(raw.wisp) || "",
    viewport: PRESET_VIEWPORTS.has(raw.viewport) ? raw.viewport : "native",
    ua: PRESET_UAS.has(raw.ua) ? raw.ua : "default",
    deadzone: clampPercent(raw.deadzone, 8),
    invertY: raw.invertY === true,
  };
}

let presets = loadJSON("presets", DEFAULT_PRESETS);
if (!Array.isArray(presets) || presets.length === 0) presets = DEFAULT_PRESETS;
presets = presets.map(normalizePreset).filter(Boolean);

let stats = loadJSON("stats", {});
if (!stats || typeof stats !== "object" || Array.isArray(stats)) stats = {};

function saveStats() {
  saveJSON("stats", stats);
}

function formatPlaytime(ms) {
  if (ms < 60000) return `${Math.max(1, Math.round(ms / 1000))}s`;
  if (ms < 3600000) return `${Math.round(ms / 60000)}m`;
  return `${Math.floor(ms / 3600000)}h ${Math.round((ms % 3600000) / 60000)}m`;
}

function formatLastPlayed(timestamp) {
  if (!timestamp) return "";
  const seconds = Math.max(0, Math.round((Date.now() - timestamp) / 1000));
  if (seconds < 60) return "just now";
  if (seconds < 3600) return `${Math.round(seconds / 60)}m ago`;
  if (seconds < 86400) return `${Math.round(seconds / 3600)}h ago`;
  return `${Math.round(seconds / 86400)}d ago`;
}

function statsKeyFor(preset, target) {
  return preset?.id ? `preset:${preset.id}` : `url:${hostOf(target)}`;
}

function markSessionStart(session) {
  const record = stats[session.statsKey] || { playedMs: 0, lastPlayed: 0, launches: 0 };
  record.launches += 1;
  record.lastPlayed = Date.now();
  stats[session.statsKey] = record;
  session.lastAccounted = Date.now();
  saveStats();
}

function accountSession(session) {
  const now = Date.now();
  const elapsed = now - (session.lastAccounted || now);
  session.lastAccounted = now;
  if (elapsed < 1000) return;
  const record = stats[session.statsKey] || { playedMs: 0, lastPlayed: 0, launches: 0 };
  record.playedMs += elapsed;
  record.lastPlayed = now;
  stats[session.statsKey] = record;
  saveStats();
}

function accountAllSessions() {
  for (const session of sessions) accountSession(session);
}

setInterval(accountAllSessions, 15000);

function saveSettings() {
  saveJSON("settings", {
    primaryWisp: settings.primaryWisp,
    fallbackWisps: settings.fallbackWisps,
    panicHotkey: settings.panicHotkey,
    cloak: settings.cloak,
    cloakTitle: settings.cloakTitle,
    telemetry: settings.telemetry,
    wakeLock: settings.wakeLock,
    muteBackground: settings.muteBackground,
    throttleBackground: settings.throttleBackground,
    deadzone: settings.deadzone,
    invertY: settings.invertY,
    audioGain: settings.audioGain,
    audioMuted: settings.audioMuted,
    vpad: settings.vpad,
  });
}

function saveTheme() {
  saveJSON("theme", theme);
}

function accentInkFor(hex) {
  const value = hex.replace("#", "");
  const r = parseInt(value.slice(0, 2), 16);
  const g = parseInt(value.slice(2, 4), 16);
  const b = parseInt(value.slice(4, 6), 16);
  const luminance = (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255;
  return luminance > 0.6 ? "#042117" : "#f4fffb";
}

function applyTheme() {
  const palette = THEMES[theme.name] || THEMES.abyssal;
  const accent = theme.accent || palette.accent;
  const root = document.documentElement.style;
  root.setProperty("--bg", palette.bg);
  root.setProperty("--panel", palette.panel);
  root.setProperty("--line", palette.line);
  root.setProperty("--text", palette.text);
  root.setProperty("--muted", palette.muted);
  root.setProperty("--accent", accent);
  root.setProperty("--accent-ink", accentInkFor(accent));
  root.setProperty("--warn", palette.warn);
  root.setProperty("--danger", palette.danger);
  root.setProperty("--blur", `${theme.blur}px`);
}

function savePresets() {
  saveJSON("presets", presets);
}

function effectiveWisp() {
  return settings.primaryWisp || defaultWisp;
}

function wispCandidates() {
  const list = [];
  for (const raw of [effectiveWisp(), ...settings.fallbackWisps, ...serverWisps]) {
    const url = normalizeWispUrl(raw);
    if (url && !list.includes(url)) list.push(url);
  }
  return list;
}

/* Reads the relays the server was configured with, so "blank" in settings
   means "our .env Wisp" instead of a URL baked into the bundle. */
async function loadServerWisps() {
  try {
    const response = await fetch(`${BASE_PATH}api/wisp`, { headers: { accept: "application/json" } });
    if (!response.ok) return;
    const data = await response.json();
    const urls = Array.isArray(data.urls) ? data.urls.map(normalizeWispUrl).filter(Boolean) : [];
    serverWisps = urls;
    if (urls.length) defaultWisp = urls[0];
  } catch {
    /* offline or older server: keep the same-origin relay */
  }
  syncWispHints();
}

function syncWispHints() {
  settingsPrimary.placeholder = "Default";
  settingsFallbacks.placeholder = "Optional extra relays, one per line";
  wispDefaultHint.textContent =
    "Leave the primary blank to use this server's default Wisp relay. A URL typed here overrides it.";
}

/* The deployment's relays are private endpoints, so they are never printed in
   the UI: the server list is named "Default" (or "Default 2", …) and only URLs
   the user typed themselves are shown verbatim. */
function wispLabel(url) {
  const index = serverWisps.indexOf(url);
  if (index === 0) return "Default";
  if (index > 0) return `Default ${index + 1}`;
  return shortWisp(url);
}

/* -------------------------------------------------------------- status / UI */

function setPill(text, stateName) {
  connText.textContent = text;
  connPill.dataset.state = stateName;
}

function setStatus(text, stateName = "info") {
  statusLine.textContent = text;
  statusLine.dataset.state = stateName;
  statusLine.title = text;
}

function setPing(latency) {
  if (latency == null) {
    wispPing.textContent = "Ping —";
    wispPing.dataset.quality = "none";
    return;
  }
  const ms = Math.max(1, Math.round(latency));
  wispPing.textContent = `Ping ${ms} ms`;
  wispPing.dataset.quality = ms < 120 ? "good" : ms < 320 ? "ok" : "bad";
}

function shortWisp(url) {
  try {
    const parsed = new URL(url);
    return `${parsed.host}${parsed.pathname}`;
  } catch {
    return url;
  }
}

function renderBenchmark(results) {
  const body = benchmarkTable.querySelector("tbody");
  body.replaceChildren(
    ...results.map((result, index) => {
      const row = document.createElement("tr");
      if (index === 0 && result.latency != null) row.className = "is-fastest";
      const relay = document.createElement("td");
      relay.textContent = wispLabel(result.url);
      relay.title = wispLabel(result.url);
      const latency = document.createElement("td");
      latency.textContent = result.latency == null ? "unreachable" : `${Math.round(result.latency)} ms`;
      const jitter = document.createElement("td");
      jitter.textContent = result.jitter == null ? "—" : `${Math.round(result.jitter)} ms`;
      const action = document.createElement("td");
      if (result.latency != null) {
        const select = document.createElement("button");
        select.type = "button";
        select.className = "tool mini";
        select.textContent = "Use";
        select.addEventListener("click", async () => {
          try {
            await switchWisp(result.url, { persist: true });
            benchmarkStatus.textContent = `Active relay: ${wispLabel(result.url)}`;
          } catch (error) {
            benchmarkStatus.textContent = error.message || String(error);
          }
        });
        action.append(select);
      }
      row.append(relay, latency, jitter, action);
      return row;
    })
  );
}

async function benchmarkRelays() {
  const endpoints = wispCandidates();
  if (!endpoints.length) {
    benchmarkStatus.textContent = "No Wisp servers are configured.";
    return;
  }

  benchmarkRun.disabled = true;
  benchmarkStatus.textContent = `Testing ${endpoints.length} relay${endpoints.length === 1 ? "" : "s"}…`;
  const results = await Promise.all(
    endpoints.map(async (url) => {
      const samples = [];
      for (let attempt = 0; attempt < 3; attempt += 1) {
        try {
          samples.push(await probeWisp(url));
        } catch {
          /* a relay can fail individual probes */
        }
      }
      if (!samples.length) return { url, latency: null, jitter: null };
      const average = samples.reduce((sum, value) => sum + value, 0) / samples.length;
      const spread = Math.max(...samples) - Math.min(...samples);
      return { url, latency: average, jitter: spread };
    })
  );

  results.sort((a, b) => (a.latency ?? Infinity) - (b.latency ?? Infinity));
  renderBenchmark(results);
  const reachable = results.filter((result) => result.latency != null);
  if (reachable.length && reachable[0].url !== state.activeWisp) {
    try {
      await switchWisp(reachable[0].url, { persist: true });
    } catch {
      /* keep the current relay if the fastest node drops between probes */
    }
  }
  benchmarkStatus.textContent = reachable.length
    ? `Fastest: ${wispLabel(reachable[0].url)} at ${Math.round(reachable[0].latency)} ms.`
    : "No relay answered.";
  benchmarkRun.disabled = false;
}

function renderWispSelect() {
  const urls = wispCandidates();
  if (state.activeWisp && !urls.includes(state.activeWisp)) urls.unshift(state.activeWisp);
  /* Only the default entry and the user's own relays are listed; the rest of
     the server list stays hidden behind "Default" so a private relay is never
     printed in the HUD. */
  const visible = urls.filter(
    (url) => !serverWisps.includes(url) || url === effectiveWisp() || url === state.activeWisp
  );
  wispSelect.replaceChildren(
    ...visible.map((url) => {
      const option = document.createElement("option");
      option.value = url;
      option.textContent = wispLabel(url);
      return option;
    })
  );
  wispSelect.value = state.activeWisp || effectiveWisp();
}

function renderRecent() {
  recentList.replaceChildren(
    ...recent.map((url) => {
      const option = document.createElement("option");
      option.value = url;
      return option;
    })
  );
}

function rememberUrl(url) {
  recent = [url, ...recent.filter((entry) => entry !== url)].slice(0, 8);
  saveJSON("recent", recent);
  renderRecent();
}

function normalizeUrl(value) {
  let candidate = String(value || "").trim();
  if (!candidate) return "";
  if (!/^[a-z][a-z0-9+.-]*:/i.test(candidate)) candidate = `https://${candidate}`;
  try {
    const url = new URL(candidate);
    if (url.protocol !== "http:" && url.protocol !== "https:") return "";
    return url.href;
  } catch {
    return "";
  }
}

function hostOf(url) {
  try {
    return new URL(url).host;
  } catch {
    return url;
  }
}

/* -------------------------------------------------------------- telemetry */

let pingSamples = [];
let frameFps = null;
let lastProbeOk = Date.now();
let lastFrameTick = Date.now();
let stallDismissed = false;
let telemetrySocket = null;
let telemetrySocketWisp = "";
let telemetryInterval = null;
let telemetryReconnect = null;

function recordLatency(latency) {
  pingSamples.push(latency);
  if (pingSamples.length > 10) pingSamples.shift();
  lastProbeOk = Date.now();
  setPing(latency);
  updateTelemetry();
}

function jitterValue() {
  if (pingSamples.length < 2) return null;
  let total = 0;
  for (let index = 1; index < pingSamples.length; index += 1) {
    total += Math.abs(pingSamples[index] - pingSamples[index - 1]);
  }
  return total / (pingSamples.length - 1);
}

function updateTelemetry() {
  telemetryFps.textContent = frameFps == null ? "FPS —" : `FPS ${Math.round(frameFps)}`;
  telemetryPing.textContent =
    pingSamples.length === 0 ? "Ping —" : `Ping ${Math.round(pingSamples[pingSamples.length - 1])} ms`;
  const jitter = jitterValue();
  telemetryJitter.textContent = jitter == null ? "Jitter —" : `Jitter ${Math.round(jitter)} ms`;
  telemetryBuffer.textContent = telemetrySocket
    ? `Buf ${telemetrySocket.bufferedAmount} B`
    : "Buf —";
}

function reportFrameFps(fps) {
  frameFps = Number.isFinite(fps) ? fps : null;
  updateTelemetry();
}

function closeTelemetrySocket() {
  clearTimeout(telemetryReconnect);
  telemetryReconnect = null;
  if (telemetrySocket) {
    telemetrySocket.onmessage = null;
    telemetrySocket.onerror = null;
    telemetrySocket.onclose = null;
    try {
      telemetrySocket.close();
    } catch {
      /* already closed */
    }
    telemetrySocket = null;
  }
  telemetrySocketWisp = "";
  updateTelemetry();
}

function openTelemetrySocket() {
  closeTelemetrySocket();
  if (!settings.telemetry || !state.activeWisp) return;

  const wisp = state.activeWisp;
  let socket;
  try {
    socket = new WebSocket(wisp, "wisp-v2");
    socket.binaryType = "arraybuffer";
  } catch {
    return;
  }

  let ready = false;
  telemetrySocket = socket;
  telemetrySocketWisp = wisp;

  socket.onmessage = (event) => {
    if (!ready && event.data instanceof ArrayBuffer && new Uint8Array(event.data)[0] === 0x05) {
      ready = true;
      try {
        socket.send(new Uint8Array([0x05, 0, 0, 0, 0, 2, 0]));
      } catch {
        /* socket closed */
      }
      updateTelemetry();
    }
  };

  socket.onerror = () => scheduleTelemetryReconnect(wisp);
  socket.onclose = () => scheduleTelemetryReconnect(wisp);
}

function scheduleTelemetryReconnect(wisp) {
  if (!settings.telemetry || wisp !== telemetrySocketWisp) return;
  clearTimeout(telemetryReconnect);
  telemetryReconnect = setTimeout(() => {
    if (settings.telemetry && state.activeWisp === wisp) openTelemetrySocket();
  }, 5000);
}

function setTelemetry(enabled) {
  settings.telemetry = enabled;
  saveSettings();
  telemetryToggle.classList.toggle("is-on", enabled);
  telemetryBadge.classList.toggle("is-visible", enabled);
  if (enabled) {
    openTelemetrySocket();
    clearInterval(telemetryInterval);
    telemetryInterval = setInterval(updateTelemetry, 1000);
    updateTelemetry();
  } else {
    clearInterval(telemetryInterval);
    telemetryInterval = null;
    closeTelemetrySocket();
  }
}

/* ---------------------------------------------------------------- wake lock */

let wakeLock = null;

async function acquireWakeLock() {
  if (!settings.wakeLock || !state.ready || document.visibilityState !== "visible") return;
  if (!("wakeLock" in navigator) || wakeLock) return;
  try {
    wakeLock = await navigator.wakeLock.request("screen");
    wakeLock.addEventListener("release", () => {
      wakeLock = null;
    });
  } catch {
    wakeLock = null;
  }
}

function releaseWakeLock() {
  if (!wakeLock) return;
  try {
    wakeLock.release();
  } catch {
    /* already released */
  }
  wakeLock = null;
}

/* ------------------------------------------------------------------- cloak */

const NEUTRAL_ICON = `data:image/svg+xml,${encodeURIComponent(
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 16 16"><rect width="16" height="16" rx="3" fill="#e8eaed"/><path d="M4 4h5a2 2 0 0 1 0 4H6v4H4V4zm2 2v1h3a.5.5 0 0 0 0-1H6z" fill="#5f6368"/></svg>'
)}`;
const LETTER_ICON = (color, letter) =>
  `data:image/svg+xml,${encodeURIComponent(
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 16 16"><rect width="16" height="16" rx="3" fill="${color}"/><text x="8" y="12" font-family="Arial,sans-serif" font-size="9" font-weight="bold" text-anchor="middle" fill="#fff">${letter}</text></svg>`
  )}`;

function currentCloak() {
  switch (settings.cloak) {
    case "new-tab":
      return { title: "New Tab", icon: DECOY_FAVICON };
    case "docs":
      return { title: "Docs", icon: LETTER_ICON("#1a73e8", "D") };
    case "classroom":
      return { title: "Classroom", icon: LETTER_ICON("#0f9d58", "C") };
    case "custom":
      return { title: settings.cloakTitle || "New Tab", icon: NEUTRAL_ICON };
    default:
      return { title: originalTitle, icon: originalFavicon };
  }
}

function applyCloak() {
  if (panicActive) return;
  const cloak = currentCloak();
  document.title = cloak.title;
  favicon.setAttribute("href", cloak.icon);
}

/* -------------------------------------------------------- shortcut guarding */

function isGuardedShortcut(event) {
  const mod = event.ctrlKey || event.metaKey;
  const key = String(event.key || "").toLowerCase();
  if (mod && (key === "r" || key === "w")) return true;
  if (event.altKey && (event.key === "ArrowLeft" || event.key === "ArrowRight")) return true;
  return false;
}

function guardShortcut(event) {
  if (!isGuardedShortcut(event)) return false;
  event.preventDefault();
  event.stopPropagation();
  setStatus("That browser shortcut is captured by the shell while a game is open.", "info");
  return true;
}

/* ----------------------------------------------------------------- presets */

function renderPresets() {
  presetGrid.replaceChildren(
    ...presets.map((preset) => {
      const card = document.createElement("div");
      card.className = "preset-card";
      card.tabIndex = 0;
      card.setAttribute("role", "button");
      card.dataset.presetId = preset.id;

      const name = document.createElement("strong");
      name.textContent = preset.name;
      const url = document.createElement("small");
      url.textContent = preset.url;

      const badges = document.createElement("div");
      badges.className = "preset-badges";
      const badge = (text) => {
        const span = document.createElement("span");
        span.textContent = text;
        badges.append(span);
      };
      if (preset.viewport !== "native") badge(preset.viewport.replace("-", ":"));
      if (preset.ua !== "default") badge(preset.ua.replace("-", " "));
      if (preset.wisp) badge(hostOf(preset.wisp));
      if (preset.deadzone !== 8 || preset.invertY) {
        badge(`pad ${preset.deadzone}%${preset.invertY ? " · Y−" : ""}`);
      }
      const record = stats[`preset:${preset.id}`];
      if (record?.playedMs) badge(`played ${formatPlaytime(record.playedMs)}`);
      if (record?.lastPlayed) badge(`last ${formatLastPlayed(record.lastPlayed)}`);

      const edit = document.createElement("button");
      edit.type = "button";
      edit.className = "preset-edit";
      edit.textContent = "Edit";
      edit.addEventListener("click", (event) => {
        event.stopPropagation();
        openPresetDialog(preset.id);
      });

      card.append(edit, name, url, badges);
      card.addEventListener("click", () => launchPreset(preset));
      card.addEventListener("keydown", (event) => {
        if (event.key === "Enter" || event.key === " ") {
          event.preventDefault();
          launchPreset(preset);
        }
      });
      return card;
    })
  );
}

function fillPresetWispOptions(selected) {
  const urls = wispCandidates();
  if (selected && !urls.includes(selected)) urls.unshift(selected);
  presetWisp.replaceChildren(
    Object.assign(document.createElement("option"), { value: "", textContent: "Use active relay" }),
    ...urls
      .filter((url) => !serverWisps.includes(url) || url === effectiveWisp())
      .map((url) =>
        Object.assign(document.createElement("option"), {
          value: url,
          textContent: wispLabel(url),
        })
      )
  );
  presetWisp.value = selected || "";
}

function openPresetDialog(id = "") {
  const preset = presets.find((entry) => entry.id === id);
  presetDialogTitle.textContent = preset ? "Edit preset" : "New preset";
  presetIdInput.value = preset?.id || "";
  presetName.value = preset?.name || "";
  presetUrl.value = preset?.url || "";
  presetViewport.value = preset?.viewport || "native";
  presetUa.value = preset?.ua || "default";
  presetDeadzone.value = String(preset?.deadzone ?? 8);
  presetDeadzoneValue.textContent = presetDeadzone.value;
  presetInvertY.checked = preset?.invertY === true;
  fillPresetWispOptions(preset?.wisp || "");
  presetDelete.hidden = !preset;
  presetError.textContent = "";
  presetDialog.showModal();
}

function launchPreset(preset) {
  launch(preset.url, { preset });
}

let activePreset = null;
let activeController = { deadzone: settings.deadzone, invertY: settings.invertY };

let activeViewport = "native";

function activeSession() {
  return sessions.find((session) => session.id === activeSessionId) || null;
}

function applyViewport(mode) {
  activeViewport = mode;
  const session = activeSession();
  const target = session?.iframe || frame;
  if (!target) return;

  const sizes = {
    "1080p": [1920, 1080],
    "720p": [1280, 720],
    "16-9": [1600, 900],
    "21-9": [2560, 1080],
  };
  const size = sizes[mode];

  target.style.position = "absolute";
  target.style.transformOrigin = "center";

  if (!size || (splitView && sessions.length >= 2)) {
    target.style.transform = "";
    target.style.left = "0";
    target.style.top = "0";
    target.style.width = "100%";
    target.style.height = "100%";
    return;
  }

  const [width, height] = size;
  const scale = Math.min(window.innerWidth / width, window.innerHeight / height);
  target.style.width = `${width}px`;
  target.style.height = `${height}px`;
  target.style.left = "50%";
  target.style.top = "50%";
  target.style.transform = `translate(-50%, -50%) scale(${scale})`;
}

function ensureSessionIframe() {
  if (sessions.length === 0 && frame.isConnected) return frame;
  const element = document.createElement("iframe");
  element.className = "session-frame";
  element.title = "Proxied session";
  element.setAttribute("allow", frame.getAttribute("allow"));
  document.getElementById("stage").append(element);
  return element;
}

function createSession(target, preset) {
  if (!state.controller) throw new Error("The proxy is not ready yet.");
  if (sessions.length >= 3) throw new Error("At most three sessions can run at once.");

  const id = `session-${++sessionCounter}`;
  const iframeElement = ensureSessionIframe();
  const session = {
    id,
    target,
    preset: preset || null,
    iframe: iframeElement,
    frame: null,
    label: preset?.name || hostOf(target),
    mutedElements: new Set(),
    statsKey: statsKeyFor(preset, target),
    lastAccounted: Date.now(),
  };
  markSessionStart(session);

  const plugins = PANIC_BRIDGE ? [new PANIC_BRIDGE(session)] : [];
  session.frame = state.controller.createFrame(iframeElement, { plugins });
  sessions.push(session);

  iframeElement.addEventListener("load", () => {
    const text = sessionText(session);
    if (text.length >= 120 && !blockedReason(text)) hideRecovery();
    if (session.id === activeSessionId) {
      setStatus("Loaded. Click inside the game to give it focus.", "ready");
    }
  });

  setActiveSession(id);
  session.frame.go(target);
  watchSession(session);
  return session;
}

/* --------------------------------------------------- blocked-page recovery */

const BLOCKED_PATTERNS = [
  { label: "403 Forbidden", match: /403 forbidden/i },
  { label: "401 Unauthorized", match: /401 unauthorized/i },
  { label: "Access denied", match: /\baccess denied\b/i },
  { label: "Cloudflare challenge", match: /just a moment|attention required|verify you are human/i },
  { label: "Cloudflare block", match: /request unsuccessful|cf-error-details|enable javascript and cookies/i },
  { label: "unreachable host", match: /this site can.?t be reached|err_connection/i },
];

const recoveryState = { session: null, timer: null };

function sessionText(session) {
  try {
    const doc = session.iframe.contentDocument;
    if (!doc?.body || doc.readyState === "loading") return "";
    return (doc.body.innerText || "").trim();
  } catch {
    return "";
  }
}

function blockedReason(text) {
  for (const entry of BLOCKED_PATTERNS) {
    if (entry.match.test(text)) return entry.label;
  }
  return "";
}

function showRecovery(session, reason) {
  if (!session || session.id !== activeSessionId) return;
  recoveryState.session = session;
  recoveryTitle.textContent = `${session.label} did not load through the proxy`;
  recoveryDetail.textContent = reason
    ? `The site answered with “${reason}”. It is probably blocking relays or needs a real browser origin, which a proxy cannot provide.`
    : "No page arrived from the relay. The host may be down, slow, or refusing proxied requests.";
  recovery.hidden = false;
  setStatus(`${session.label}: nothing rendered through the proxy.`, "error");
}

function hideRecovery() {
  clearTimeout(recoveryState.timer);
  recoveryState.timer = null;
  recoveryState.session = null;
  recovery.hidden = true;
}

function watchSession(session, delayMs = 14000) {
  clearTimeout(recoveryState.timer);
  recoveryState.timer = setTimeout(() => {
    if (session.id !== activeSessionId) return;
    const text = sessionText(session);
    const reason = blockedReason(text);
    if (reason || text.length < 120) showRecovery(session, reason);
  }, delayMs);
}

recoveryRetry.addEventListener("click", () => {
  const session = recoveryState.session;
  hideRecovery();
  if (!session) return;
  setStatus(`Retrying ${session.label}…`);
  session.frame.go(session.target);
  watchSession(session);
});

recoveryRelay.addEventListener("click", async () => {
  const session = recoveryState.session;
  hideRecovery();
  try {
    const next = wispCandidates().find((url) => url !== state.activeWisp);
    if (!next) throw new Error("No alternate Wisp relay is configured.");
    await switchWisp(next);
    if (session) {
      session.frame.go(session.target);
      watchSession(session);
    }
  } catch (error) {
    setStatus(error.message || String(error), "error");
  }
});

recoveryDirect.addEventListener("click", () => {
  const session = recoveryState.session;
  if (!session) return;
  const opened = window.open(session.target, "_blank", "noopener");
  hideRecovery();
  setStatus(
    opened ? "Opened in a normal tab — this tab is not proxied." : "The browser blocked the direct tab.",
    opened ? "info" : "error"
  );
});

recoveryDismiss.addEventListener("click", hideRecovery);

function renderSessionTabs() {
  sessionTabs.replaceChildren(
    ...sessions.map((session) => {
      const tab = document.createElement("div");
      tab.className = `session-tab${session.id === activeSessionId ? " is-active" : ""}`;
      tab.title = session.target;
      tab.tabIndex = 0;
      tab.setAttribute("role", "button");

      const label = document.createElement("span");
      label.textContent = session.label;

      const close = document.createElement("button");
      close.type = "button";
      close.className = "session-close";
      close.textContent = "×";
      close.title = "Close session";
      close.addEventListener("click", (event) => {
        event.stopPropagation();
        closeSession(session.id);
      });

      tab.append(label, close);
      tab.addEventListener("click", () => setActiveSession(session.id));
      tab.addEventListener("keydown", (event) => {
        if (event.key === "Enter" || event.key === " ") {
          event.preventDefault();
          setActiveSession(session.id);
        }
      });
      return tab;
    })
  );

  newSessionButton.disabled = sessions.length >= 3;
  splitToggle.disabled = sessions.length < 2;
  splitToggle.classList.toggle("is-on", splitView);
}

function applySessionMedia() {
  for (const session of sessions) {
    const inactive = session.id !== activeSessionId;
    let media = [];
    try {
      media = Array.from(session.iframe.contentDocument?.querySelectorAll("video,audio") ?? []);
    } catch {
      media = [];
    }

    if (inactive && settings.muteBackground) {
      for (const element of media) {
        if (!element.muted) {
          element.muted = true;
          session.mutedElements.add(element);
        }
      }
    } else if (!inactive) {
      for (const element of session.mutedElements) {
        try {
          element.muted = false;
        } catch {
          /* media element went away */
        }
      }
      session.mutedElements.clear();
    }
  }
}

let audioContext = null;
const audioGraphs = new WeakMap();

function ensureAudioGraph(element) {
  const Context = window.AudioContext || window.webkitAudioContext;
  if (!Context) return null;
  const existing = audioGraphs.get(element);
  if (existing) return existing;
  audioContext ||= new Context();
  const source = audioContext.createMediaElementSource(element);
  const gain = audioContext.createGain();
  source.connect(gain);
  gain.connect(audioContext.destination);
  const graph = { gain };
  audioGraphs.set(element, graph);
  return graph;
}

function applyAudioToElement(element, gain) {
  try {
    if (gain <= 0) {
      element.muted = true;
      return;
    }
    element.muted = false;
    if (gain <= 1) {
      element.volume = gain;
      const existing = audioGraphs.get(element);
      if (existing) existing.gain.gain.value = 1;
      return;
    }
    element.volume = 1;
    const boosted = ensureAudioGraph(element);
    if (!boosted) return;
    boosted.gain.gain.value = Math.min(2, gain);
    audioContext?.resume?.().catch(() => {});
  } catch {
    /* Some protected media cannot be boosted; leave its native volume alone. */
  }
}

function applyAudio() {
  const muted = panicActive || settings.audioMuted;
  const gain = muted ? 0 : settings.audioGain / 100;
  const targets = panicActive ? sessions : sessions.filter((session) => session.id === activeSessionId);

  for (const session of targets) {
    let media = [];
    try {
      media = Array.from(session.iframe.contentDocument?.querySelectorAll("video,audio") ?? []);
    } catch {
      media = [];
    }
    for (const element of media) applyAudioToElement(element, gain);
  }
}

function checkStreamHealth() {
  const session = activeSession();
  if (!session || panicActive || document.hidden || !state.ready) {
    stallBanner.hidden = true;
    return;
  }

  const now = Date.now();
  const frameAge = now - lastFrameTick;
  const probeAge = now - lastProbeOk;
  const frameStalled = frameAge > 8000;
  const relayStalled = probeAge > 8000;

  if (!frameStalled && !relayStalled) {
    stallBanner.hidden = true;
    stallDismissed = false;
    return;
  }
  if (stallDismissed) return;

  stallMessage.textContent = frameStalled
    ? `No frame updates for ${Math.round(frameAge / 1000)}s.`
    : `Relay has not answered for ${Math.round(probeAge / 1000)}s.`;
  stallBanner.hidden = false;
}

setInterval(checkStreamHealth, 2000);

stallDismiss.addEventListener("click", () => {
  stallDismissed = true;
  stallBanner.hidden = true;
});

softReconnect.addEventListener("click", () => {
  const session = activeSession();
  if (!session) return;
  session.frame.go(session.target);
  lastFrameTick = Date.now();
  frameFps = null;
  stallDismissed = false;
  stallBanner.hidden = true;
  setStatus(`Soft reconnect: reloading ${session.label}…`);
  restartMonitor();
});

function updateAudioControls() {
  audioGain.value = String(settings.audioGain);
  audioGainLabel.textContent = `${settings.audioGain}%`;
  audioMuteButton.textContent = settings.audioMuted ? "Unmute" : "Mute";
  audioMuteButton.classList.toggle("is-on", settings.audioMuted);
}

function updateSessionLayout() {
  const active = activeSession();
  const stage = document.getElementById("stage");
  const paired = splitView && sessions.length >= 2;
  stage.classList.toggle("split-view", paired);

  const visible = [];
  if (active) visible.push(active);
  if (paired) {
    const secondary = sessions.find((session) => session.id !== active?.id);
    if (secondary) visible.push(secondary);
  }

  for (const session of sessions) {
    const element = session.iframe;
    const index = visible.indexOf(session);
    if (index === -1) {
      element.style.display = settings.throttleBackground ? "none" : "block";
      element.style.visibility = settings.throttleBackground ? "visible" : "hidden";
      element.style.pointerEvents = "none";
      element.setAttribute("aria-hidden", "true");
      continue;
    }

    element.style.display = "block";
    element.style.visibility = "visible";
    element.style.pointerEvents = "";
    element.setAttribute("aria-hidden", "false");
    element.style.position = "absolute";
    element.style.top = "0";
    element.style.height = "100%";

    if (paired) {
      element.style.transform = "";
      element.style.left = index === 0 ? "0" : "75%";
      element.style.width = index === 0 ? "75%" : "25%";
    } else {
      element.style.left = "0";
      element.style.width = "100%";
    }
  }

  if (!paired) applyViewport(activeViewport);
  applySessionMedia();
  applyAudio();
  renderSessionTabs();
}

function setActiveSession(id) {
  const session = sessions.find((entry) => entry.id === id);
  if (!session) return;

  activeSessionId = id;
  state.frame = session.frame;
  state.currentUrl = session.target;
  activePreset = session.preset;
  activeViewport = session.preset?.viewport || activeViewport;
  frameFps = null;
  lastFrameTick = Date.now();
  viewportSelect.value = activeViewport;
  stallDismissed = false;
  stallBanner.hidden = true;
  if (recoveryState.session && recoveryState.session.id !== id) hideRecovery();
  empty.hidden = true;
  updateSessionLayout();
}

function closeSession(id) {
  const index = sessions.findIndex((session) => session.id === id);
  if (index === -1) return;

  const [session] = sessions.splice(index, 1);
  if (recoveryState.session?.id === id) hideRecovery();
  accountSession(session);
  renderPresets();
  if (state.controller) {
    state.controller.frames = state.controller.frames.filter((entry) => entry !== session.frame);
  }
  session.iframe.remove();

  if (activeSessionId === id) {
    const next = sessions[Math.max(0, index - 1)] || sessions[0];
    activeSessionId = null;
    state.frame = null;
    state.currentUrl = "";
    if (next) {
      setActiveSession(next.id);
    } else {
      empty.hidden = false;
      applyViewport("native");
    }
  }

  if (sessions.length < 2) splitView = false;
  updateSessionLayout();
}

/* --------------------------------------------------------- config transfer */

function exportConfig() {
  const data = {};
  for (let index = 0; index < localStorage.length; index += 1) {
    const key = localStorage.key(index);
    if (key?.startsWith(STORAGE_PREFIX)) data[key] = localStorage.getItem(key);
  }
  const payload = JSON.stringify(
    { version: 1, exportedAt: new Date().toISOString(), data },
    null,
    2
  );
  const url = URL.createObjectURL(new Blob([payload], { type: "application/json" }));
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = "cloud-gaming-config.json";
  anchor.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

async function importConfig(file) {
  const parsed = JSON.parse(await file.text());
  const data = parsed && typeof parsed.data === "object" ? parsed.data : parsed;
  if (!data || typeof data !== "object") throw new Error("That file does not look like an exported config.");

  let imported = 0;
  for (const [key, value] of Object.entries(data)) {
    if (!key.startsWith(STORAGE_PREFIX) || typeof value !== "string") continue;
    localStorage.setItem(key, value);
    imported += 1;
  }
  if (!imported) throw new Error("No cloud-gaming-shell: settings were found in that file.");
  location.reload();
}

/* --------------------------------------------------------- cloaked window */

async function launchCloakedWindow(rawUrl) {
  const target = normalizeUrl(rawUrl || input.value || state.currentUrl);
  if (!target) {
    setStatus("Enter a valid URL before opening a cloaked window.", "error");
    return;
  }

  const popup = window.open("about:blank", "_blank", "popup,width=1280,height=760");
  if (!popup) {
    setStatus("The cloaked window was blocked by the browser.", "error");
    return;
  }

  const cloak = currentCloak();
  try {
    if (!state.ready) await connectProxy();

    const streamUrl = new URL("stream.html", location.href);
    streamUrl.searchParams.set("title", cloak.title);
    streamUrl.searchParams.set("icon", cloak.icon);
    popup.location.replace(streamUrl.href);

    // A WindowProxy's load listener belongs to the document that was replaced,
    // so wait for the new document's iframe by polling instead.
    const popupFrame = await new Promise((resolve, reject) => {
      const deadline = Date.now() + 10000;
      const poll = () => {
        try {
          if (popup.closed) {
            reject(new Error("The cloaked window was closed before it loaded."));
            return;
          }
          const frameElement = popup.document.getElementById("frame");
          if (frameElement && popup.document.readyState !== "loading") {
            resolve(frameElement);
            return;
          }
        } catch {
          /* the popup is between documents */
        }
        if (Date.now() > deadline) {
          reject(new Error("The cloaked window did not finish loading."));
          return;
        }
        setTimeout(poll, 60);
      };
      poll();
    });

    const proxied = state.controller.createFrame(popupFrame);
    proxied.go(target);
    popup.document.title = cloak.title;
    popup.focus();
    input.value = target;
    rememberUrl(target);
  } catch (error) {
    console.error(error);
    setStatus(error.message || String(error), "error");
    try {
      popup.close();
    } catch {
      /* already closed */
    }
  }
}

/* -------------------------------------------------- service worker lifecycle */

function waitForActivated(worker, timeoutMs = 15000) {
  if (!worker) return Promise.reject(new Error("The proxy worker did not register."));
  if (worker.state === "activated") return Promise.resolve(worker);

  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      worker.removeEventListener("statechange", onChange);
      reject(new Error("The proxy worker did not activate. Close other tabs and reload."));
    }, timeoutMs);

    function onChange() {
      if (worker.state === "activated") {
        clearTimeout(timer);
        worker.removeEventListener("statechange", onChange);
        resolve(worker);
      } else if (worker.state === "redundant") {
        clearTimeout(timer);
        worker.removeEventListener("statechange", onChange);
        reject(new Error("The proxy worker became redundant during startup."));
      }
    }

    worker.addEventListener("statechange", onChange);
    onChange();
  });
}

function waitForControl(timeoutMs = 3000) {
  if (navigator.serviceWorker.controller) return Promise.resolve(true);
  return new Promise((resolve) => {
    const timer = setTimeout(done, timeoutMs);
    function done() {
      clearTimeout(timer);
      navigator.serviceWorker.removeEventListener("controllerchange", done);
      resolve(Boolean(navigator.serviceWorker.controller));
    }
    navigator.serviceWorker.addEventListener("controllerchange", done);
  });
}

function workerBelongsToShell(registration) {
  return [registration.active, registration.installing, registration.waiting].some(
    (worker) => worker?.scriptURL === SW_URL
  );
}

async function setupServiceWorker() {
  setPill("Initializing", "init");
  setStatus("Checking the proxy worker…");

  if (!window.isSecureContext) {
    throw new Error("Service workers need https:// or http://localhost. Open the shell on localhost or behind TLS.");
  }
  if (!("serviceWorker" in navigator)) {
    throw new Error("This browser does not support service workers.");
  }

  let registration = await navigator.serviceWorker.getRegistration(SW_SCOPE);

  if (registration && !workerBelongsToShell(registration)) {
    /*
     * Never unregister a worker we do not own: on a shared origin that could be
     * another app (including Abyss). A foreign root worker also makes this
     * shell's /scramjet/ prefix unroutable, so fail with an actionable error.
     */
    throw new Error(
      `Another service worker already controls ${SW_SCOPE}. Run cloud-gaming on its own origin or unregister that worker.`
    );
  }

  if (
    registration &&
    ![registration.active, registration.installing, registration.waiting].some(Boolean)
  ) {
    // A registration with no workers left is broken; replace it.
    await registration.unregister();
    registration = null;
  } else if (registration?.active?.state === "redundant") {
    await registration.unregister();
    registration = null;
  } else if (registration) {
    try {
      await registration.update();
    } catch {
      /* Offline update checks must not block a cached worker. */
    }
  }

  if (!registration) {
    registration = await navigator.serviceWorker.register(SW_URL, {
      scope: SW_SCOPE,
      updateViaCache: "none",
    });
  }

  await navigator.serviceWorker.ready;
  const worker = registration.active || registration.waiting || registration.installing;
  await waitForActivated(worker);

  if (!navigator.serviceWorker.controller) await waitForControl(3000);

  if (!navigator.serviceWorker.controller) {
    const reloadKey = `${STORAGE_PREFIX}reload-once`;
    if (!sessionStorage.getItem(reloadKey)) {
      sessionStorage.setItem(reloadKey, "1");
      setStatus("Activating the proxy worker…");
      location.reload();
      await new Promise(() => {});
    }
    throw new Error("The proxy worker is not controlling this page. Close other shell tabs and reload.");
  }
  sessionStorage.removeItem(`${STORAGE_PREFIX}reload-once`);

  state.serviceWorker = registration.active;
  return registration;
}

/* ------------------------------------------------------------ Wisp transport */

function probeWisp(url, timeoutMs = 5000) {
  return new Promise((resolve, reject) => {
    const started = performance.now();
    let socket;
    let settled = false;
    let measured = null;
    let timer = null;
    let closeDelay = null;

    try {
      socket = new WebSocket(url, "wisp-v2");
      socket.binaryType = "arraybuffer";
    } catch (error) {
      reject(error);
      return;
    }

    function detach() {
      clearTimeout(timer);
      clearTimeout(closeDelay);
      socket.onopen = null;
      socket.onmessage = null;
      socket.onerror = null;
      socket.onclose = null;
    }

    function finish(error) {
      if (settled) return;
      settled = true;
      const latency = measured ?? performance.now() - started;
      detach();
      try {
        socket.close();
      } catch {
        /* already closed */
      }
      if (error) reject(error);
      else resolve(latency);
    }

    timer = setTimeout(() => finish(new Error("handshake timed out")), timeoutMs);

    socket.onmessage = (event) => {
      const bytes = event.data instanceof ArrayBuffer ? new Uint8Array(event.data) : null;

      if (measured == null && bytes?.[0] === 0x05) {
        // Wisp v2 INFO: complete the handshake by echoing our own INFO so the
        // relay does not log an aborted handshake when the probe disconnects.
        measured = performance.now() - started;
        try {
          socket.send(new Uint8Array([0x05, 0, 0, 0, 0, 2, 0]));
        } catch {
          /* the close handler settles the probe */
        }
        clearTimeout(timer);
        closeDelay = setTimeout(() => finish(), 120);
        return;
      }

      finish();
    };

    socket.onerror = () => finish(new Error("unreachable"));
    socket.onclose = () => finish(measured == null ? new Error("closed during handshake") : null);
  });
}

let epoxyPromise = null;
function loadEpoxy() {
  epoxyPromise ||= import("./vendor/epoxy/index.mjs").then((module) => module.default);
  return epoxyPromise;
}

async function createTransport(wisp) {
  const EpoxyTransport = await loadEpoxy();
  const transport = new EpoxyTransport({
    wisp,
    wisp_v2: true,
    udp_extension_required: false,
  });
  await transport.init();
  return transport;
}

async function connectProxy(preferredWisp = "") {
  if (state.ready) return state.frame;
  if (connectPromise) return connectPromise;

  connectPromise = (async () => {
    setPill("Initializing", "init");
    setStatus("Probing Wisp servers…");

    const preferred = normalizeWispUrl(preferredWisp);
    const candidates = [...new Set([preferred, ...wispCandidates()].filter(Boolean))];
    if (!candidates.length) throw new Error("No valid Wisp server is configured.");

    let lastError = null;
    for (const wisp of candidates) {
      try {
        const latency = await probeWisp(wisp);
        recordLatency(latency);
        setStatus(`Connecting transport to ${wispLabel(wisp)}…`);

        const transport = await createTransport(wisp);
        const controller = new window.$scramjetController.Controller({
          serviceworker: state.serviceWorker,
          transport,
          config: { prefix: SCRAMJET_PREFIX, ...ENGINE },
        });
        await controller.wait();

        state.transport = transport;
        state.controller = controller;
        state.activeWisp = wisp;
        state.ready = true;

        document.body.dataset.transport = "epoxy";
        document.body.dataset.proxy = "ready";
        renderWispSelect();
        setPill("Ready", "ready");
        setStatus(`Ready over ${wispLabel(wisp)}.`, "ready");
        restartMonitor();
        openTelemetrySocket();
        return state.frame;
      } catch (error) {
        lastError = error;
        console.warn(`Wisp ${wisp} failed:`, error);
      }
    }

    throw lastError || new Error("All Wisp servers failed.");
  })()
    .catch((error) => {
      state.ready = false;
      document.body.dataset.proxy = "error";
      setPill("Error", "error");
      setStatus(error.message || String(error), "error");
      throw error;
    })
    .finally(() => {
      connectPromise = null;
    });

  return connectPromise;
}

async function switchWisp(rawUrl, { persist = false } = {}) {
  const wisp = normalizeWispUrl(rawUrl);
  if (!wisp) throw new Error("That Wisp URL is not allowed. Use wss://, or ws:// on localhost.");
  if (wisp === state.activeWisp && state.ready) return;

  setPill("Initializing", "init");
  setStatus(`Switching to ${wispLabel(wisp)}…`);

  const latency = await probeWisp(wisp);
  const transport = await createTransport(wisp);

  state.transport = transport;
  state.activeWisp = wisp;
  if (state.controller) state.controller.setTransport(transport);
  for (const session of sessions) {
    try {
      session.frame.go(session.target);
    } catch {
      /* a closed or navigated frame can be skipped */
    }
  }

  if (persist) {
    settings.primaryWisp = wisp;
    settings.fallbackWisps = settings.fallbackWisps.filter((url) => url !== wisp);
    saveSettings();
  }

  recordLatency(latency);
  renderWispSelect();
  setPill("Ready", "ready");
  setStatus(`Connected via ${wispLabel(wisp)}.`, "ready");
  restartMonitor();
  openTelemetrySocket();
}

/* -------------------------------------------------------- failover / monitor */

const monitor = {
  timer: null,
  failures: 0,
  backoff: 0,
  running: false,

  start() {
    this.running = true;
    this.failures = 0;
    this.backoff = 0;
    this.schedule(4000);
  },

  stop() {
    this.running = false;
    clearTimeout(this.timer);
  },

  schedule(delay) {
    if (!this.running) return;
    clearTimeout(this.timer);
    this.timer = setTimeout(() => this.tick(), delay);
  },

  async tick() {
    if (!this.running) return;
    if (!state.ready || !state.activeWisp) {
      this.schedule(5000);
      return;
    }

    try {
      const latency = await probeWisp(state.activeWisp, 5000);
      this.failures = 0;
      this.backoff = 0;
      recordLatency(latency);
      if (connPill.dataset.state === "error") {
        setPill("Ready", "ready");
        setStatus(`Ready over ${wispLabel(state.activeWisp)}.`, "ready");
      }
      this.schedule(5000);
    } catch {
      this.failures += 1;
      setPing(null);
      if (this.failures >= 2) {
        await this.failover();
      } else {
        this.schedule(1500);
      }
    }
  },

  async failover() {
    this.failures = 0;
    setPill("Initializing", "init");
    setStatus("Wisp dropped. Looking for another relay…");

    const candidates = wispCandidates().filter((url) => url !== state.activeWisp);
    for (const wisp of candidates) {
      try {
        await switchWisp(wisp);
        setStatus(`Failed over to ${wispLabel(wisp)}.`, "ready");
        this.schedule(5000);
        return;
      } catch (error) {
        console.warn(`Failover candidate ${wisp} failed:`, error);
      }
    }

    const delay = Math.min(30000, 1000 * 2 ** Math.min(this.backoff, 5));
    this.backoff += 1;
    setPill("Error", "error");
    setStatus(`No Wisp server responded. Retrying in ${Math.round(delay / 1000)}s.`, "error");
    this.schedule(delay);
  },
};

function restartMonitor() {
  monitor.stop();
  monitor.start();
}

/* --------------------------------------------------------- navigation & HUD */

function markQuickLaunch(url) {
  for (const button of quickButtons) {
    button.classList.toggle("is-active", button.dataset.url === url);
  }
}

async function launch(rawUrl, options = {}) {
  const target = normalizeUrl(rawUrl);
  if (!target) {
    setStatus("Enter a valid http:// or https:// URL.", "error");
    return;
  }

  const preset = options.preset || null;
  const newSession = options.newSession ?? (pendingNewSession || sessions.length === 0);
  activePreset = preset;
  activeController = {
    deadzone: preset ? preset.deadzone : settings.deadzone,
    invertY: preset ? preset.invertY : settings.invertY,
  };
  launchButton.disabled = true;
  input.value = target;
  markQuickLaunch(target);
  setStatus(`Loading ${target}…`);
  pendingNewSession = false;

  try {
    if (newSession && sessions.length >= 3) {
      throw new Error("At most three sessions can run at once. Close one first.");
    }
    if (!state.ready) {
      await connectProxy(preset?.wisp || "");
    } else if (preset?.wisp && preset.wisp !== state.activeWisp) {
      await switchWisp(preset.wisp);
    }

    frameFps = null;
    if (newSession) {
      createSession(target, preset);
    } else {
      const session = activeSession();
      if (!session) {
        createSession(target, preset);
      } else {
        accountSession(session);
        session.target = target;
        session.preset = preset;
        session.label = preset?.name || hostOf(target);
        session.statsKey = statsKeyFor(preset, target);
        markSessionStart(session);
        session.frame.go(target);
        watchSession(session);
        setActiveSession(session.id);
      }
    }

    applyViewport(preset?.viewport || activeViewport);
    empty.hidden = true;
    rememberUrl(target);
    acquireWakeLock();
  } catch (error) {
    console.error(error);
    setStatus(error.message || String(error), "error");
  } finally {
    launchButton.disabled = false;
  }
}

function updateGamepads() {
  const pads = Array.from(navigator.getGamepads?.() ?? []).filter(Boolean);
  const active = pads[0];
  gamepadIndicator.textContent = active
    ? `Gamepad: ${active.id.slice(0, 24)} · ${active.buttons.filter((button) => button.pressed).length} held`
    : "No gamepad";
  gamepadIndicator.dataset.state = active ? "on" : "off";
  gamepadIndicator.title = active
    ? `${active.id} (${active.mapping || "non-standard"})`
    : "Connect a controller and press a button so the browser exposes it";
}

/* ------------------------------------------------------- big picture navigation */

const uiNavigation = {
  lastMove: 0,
  previous: [],
  focusSeeded: false,
};

function uiNavigationScope() {
  const dialog = Array.from(document.querySelectorAll("dialog[open]")).pop();
  if (dialog) return dialog;
  if (!empty.hidden) return empty;
  return null;
}

function uiFocusables(scope) {
  return Array.from(
    scope.querySelectorAll(
      "button:not([disabled]), input:not([disabled]):not([type=hidden]), select:not([disabled]), [tabindex]:not([tabindex='-1'])"
    )
  ).filter((element) => element.offsetParent !== null);
}

function moveUiFocus(direction) {
  const scope = uiNavigationScope();
  if (!scope) return;
  const items = uiFocusables(scope);
  if (!items.length) return;

  const current = document.activeElement;
  const index = items.indexOf(current);
  if (index === -1) {
    items[0].focus();
    return;
  }

  const vectors = { up: [0, -1], down: [0, 1], left: [-1, 0], right: [1, 0] };
  const [dx, dy] = vectors[direction] || [0, 0];
  if (!dx && !dy) return;

  const origin = current.getBoundingClientRect();
  const ox = (origin.left + origin.right) / 2;
  const oy = (origin.top + origin.bottom) / 2;
  let best = null;
  let bestScore = Infinity;

  for (const item of items) {
    if (item === current) continue;
    const box = item.getBoundingClientRect();
    const cx = (box.left + box.right) / 2;
    const cy = (box.top + box.bottom) / 2;
    const forward = (cx - ox) * dx + (cy - oy) * dy;
    if (forward <= 4) continue;
    const sideways = Math.abs((cx - ox) * dy - (cy - oy) * dx);
    const score = forward + sideways * 2;
    if (score < bestScore) {
      bestScore = score;
      best = item;
    }
  }

  (best || items[(index + 1) % items.length]).focus();
}

function pollUiNavigation() {
  requestAnimationFrame(pollUiNavigation);
  const scope = uiNavigationScope();
  if (!scope) {
    uiNavigation.previous = [];
    uiNavigation.focusSeeded = false;
    return;
  }

  const pad = Array.from(navigator.getGamepads?.() ?? []).find((entry) => entry?.connected);
  if (!pad) return;

  const items = uiFocusables(scope);
  const focused = document.activeElement;
  /* A plugged-in controller must not move focus on its own: that used to jump
     out of the URL bar mid-typing, and a held A then clicked whichever button
     had just been focused. Focus is seeded only when a direction is pressed. */
  const typing =
    focused instanceof HTMLElement &&
    (focused.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(focused.tagName));
  if (typing) {
    uiNavigation.previous = [];
    return;
  }

  const pressed = (index) => Boolean(pad.buttons?.[index]?.pressed);
  const axisX = pad.axes?.[0] ?? 0;
  const axisY = pad.axes?.[1] ?? 0;
  const directions = [];
  if (axisX < -0.55 || pressed(14)) directions.push("left");
  if (axisX > 0.55 || pressed(15)) directions.push("right");
  if (axisY < -0.55 || pressed(12)) directions.push("up");
  if (axisY > 0.55 || pressed(13)) directions.push("down");

  const now = performance.now();
  if (directions.length && now - uiNavigation.lastMove > 240) {
    if (!uiNavigation.focusSeeded && items.length && !scope.contains(focused)) {
      items[0].focus();
      uiNavigation.focusSeeded = true;
    }
    moveUiFocus(directions[0]);
    uiNavigation.lastMove = now;
  }

  if (pressed(0) && !uiNavigation.previous[0]) {
    const target = document.activeElement;
    if (target && items.includes(target)) target.click();
  }

  if (pressed(1) && !uiNavigation.previous[1]) {
    const dialog = Array.from(document.querySelectorAll("dialog[open]")).pop();
    if (dialog) {
      dialog.close();
    } else if (panicActive) {
      setPanic(false);
    } else if (!empty.hidden && sessions.length) {
      pendingNewSession = false;
      empty.hidden = true;
    }
  }

  uiNavigation.previous = [0, 1, 12, 13, 14, 15].map(pressed);
}

requestAnimationFrame(pollUiNavigation);

/* ------------------------------------------------------- controller tester */

const TEST_BUTTON_LABELS = [
  "A", "B", "X", "Y", "LB", "RB", "LT", "RT",
  "Back", "Start", "LS", "RS", "Up", "Down", "Left", "Right",
];
let testerButtonsBuilt = false;

function buildTesterButtons() {
  if (testerButtonsBuilt) return;
  testButtons.replaceChildren(
    ...TEST_BUTTON_LABELS.map((label, index) => {
      const cell = document.createElement("span");
      cell.textContent = label;
      cell.title = `Button ${index}`;
      cell.dataset.button = String(index);
      return cell;
    })
  );
  testerButtonsBuilt = true;
}

function applyStickDeadzone(x, y, deadzone, invertY) {
  const magnitude = Math.hypot(x, y);
  if (magnitude <= deadzone) return [0, 0];
  const scaled = Math.min(1, (magnitude - deadzone) / (1 - deadzone));
  const nx = (x / magnitude) * scaled;
  const ny = (y / magnitude) * scaled;
  return [nx, invertY ? -ny : ny];
}

function updateControllerTester() {
  if (!settingsDialog.open) return;
  buildTesterButtons();

  const pads = Array.from(navigator.getGamepads?.() ?? []).filter(Boolean);
  const pad = pads[0];
  if (!pad) {
    testLeft.style.transform = "translate(0px, 0px)";
    testRight.style.transform = "translate(0px, 0px)";
    for (const cell of testButtons.children) cell.classList.remove("is-pressed");
    controllerReadout.textContent =
      "No gamepad detected. Connect one and press a button — a browser only exposes a pad after it sends input.";
    return;
  }

  const deadzone = clampPercent(settingsDeadzone.value, 8) / 100;
  const invertY = settingsInvertY.checked;
  const [lx, ly] = applyStickDeadzone(pad.axes?.[0] ?? 0, pad.axes?.[1] ?? 0, deadzone, invertY);
  const [rx, ry] = applyStickDeadzone(pad.axes?.[2] ?? 0, pad.axes?.[3] ?? 0, deadzone, invertY);
  testLeft.style.transform = `translate(${lx * 26}px, ${ly * 26}px)`;
  testRight.style.transform = `translate(${rx * 26}px, ${ry * 26}px)`;

  for (const cell of testButtons.children) {
    const index = Number(cell.dataset.button);
    cell.classList.toggle("is-pressed", Boolean(pad.buttons?.[index]?.pressed));
  }
  const mapping = pad.mapping === "standard" ? "" : " · non-standard mapping, axes may differ";
  controllerReadout.textContent = `${pad.id || "Gamepad"} · ${pads.length} connected · deadzone ${Math.round(deadzone * 100)}%${invertY ? " · Y inverted" : ""}${mapping}`;
}

setInterval(updateControllerTester, 80);

function showHud() {
  document.body.classList.remove("hud-hidden");
}

function scheduleHudHide() {
  clearTimeout(hudTimer);
  if (!document.fullscreenElement) return;
  hudTimer = setTimeout(() => document.body.classList.add("hud-hidden"), 3000);
}

/* Pointer events over the iframe never bubble to this document, so the frame
   bridge forwards them; otherwise the hidden HUD could never come back. */
function handlePointerMove(clientY) {
  if (!document.fullscreenElement || document.pointerLockElement === activeSession()?.iframe) return;
  if (clientY <= 8) showHud();
  scheduleHudHide();
}

/* ------------------------------------------------------------------- panic */

function setPanic(active) {
  if (panicActive === active) return;
  panicActive = active;

  document.body.classList.toggle("panic-active", active);
  decoy.hidden = !active;
  decoy.setAttribute("aria-hidden", String(!active));

  if (active) {
    document.title = "New Tab";
    favicon.setAttribute("href", DECOY_FAVICON);
  } else {
    applyCloak();
  }
  applyAudio();

  if (active) {
    clearTimeout(hudTimer);
  } else {
    showHud();
    scheduleHudHide();
  }
}

function panicKeyEvent(data) {
  if (data.repeat) return false;

  if (panicActive) {
    if (
      data.key === "Escape" ||
      data.code === "Backquote" ||
      (data.ctrlKey && data.shiftKey && String(data.key).toLowerCase() === "h")
    ) {
      setPanic(false);
      return true;
    }
    return false;
  }

  if (settings.panicHotkey === "ctrl-shift-h") {
    if (data.ctrlKey && data.shiftKey && String(data.key).toLowerCase() === "h") {
      setPanic(true);
      return true;
    }
    return false;
  }

  if (settings.panicHotkey !== "escape" && data.code === "Backquote") {
    setPanic(true);
    return true;
  }

  if (settings.panicHotkey !== "tilde" && data.key === "Escape") {
    const now = Date.now();
    if (now - lastEscapeAt < 500) {
      lastEscapeAt = 0;
      setPanic(true);
      return true;
    }
    lastEscapeAt = now;
  }

  return false;
}

function isTypingTarget(target) {
  return target instanceof Element && Boolean(target.closest("input, textarea, select, dialog"));
}

/*
 * Key events inside the proxied game do not bubble into this document. The
 * plugin registers a listener in each proxied frame and calls back into the
 * host realm, so the panic hotkey works while the game has focus.
 */
const ManagedPlugin = window.$scramjetController?.ManagedPlugin;
const PANIC_BRIDGE = ManagedPlugin
  ? class PanicBridge extends ManagedPlugin {
      constructor(session) {
        super("cloud-gaming-panic-bridge", []);
        this.session = session;
      }

      applyUserAgent(context) {
        const profile = UA_PROFILES[this.session.preset?.ua];
        if (!profile) return;
        const navigation = context.window.navigator;
        const values = {
          userAgent: profile.userAgent,
          appVersion: profile.userAgent.replace(/^Mozilla\//, ""),
          platform: profile.platform,
          vendor: profile.vendor,
          maxTouchPoints: profile.maxTouchPoints,
        };
        for (const [property, value] of Object.entries(values)) {
          try {
            Object.defineProperty(navigation, property, {
              configurable: true,
              get: () => value,
            });
          } catch {
            /* individual navigator fields can be locked down */
          }
        }
      }

      installVirtualGamepad(context) {
        const navigation = context.window.navigator;
        const original = navigation.getGamepads?.bind(navigation);
        const readPads = () => {
          const real = Array.from(original?.() ?? []).filter(Boolean);
          if (!settings.vpad.enabled) return Array.from(original?.() ?? []);

          const pressed = (token) => this.virtualKeys.has(normalizeKeyToken(token));
          const up = pressed(settings.vpad.up);
          const down = pressed(settings.vpad.down);
          const left = pressed(settings.vpad.left);
          const right = pressed(settings.vpad.right);
          const [x, y] = applyStickDeadzone(
            (right ? 1 : 0) - (left ? 1 : 0),
            (down ? 1 : 0) - (up ? 1 : 0),
            activeController.deadzone / 100,
            activeController.invertY
          );

          const buttons = Array.from({ length: 17 }, () => ({
            pressed: false,
            touched: false,
            value: 0,
          }));
          const setButton = (index, on) => {
            buttons[index].pressed = on;
            buttons[index].touched = on;
            buttons[index].value = on ? 1 : 0;
          };
          setButton(0, pressed(settings.vpad.a));
          setButton(1, pressed(settings.vpad.b));
          setButton(12, up);
          setButton(13, down);
          setButton(14, left);
          setButton(15, right);

          const virtual = {
            id: "Cloud Gaming Virtual Gamepad (keyboard)",
            index: 0,
            connected: true,
            mapping: "standard",
            timestamp: performance.now(),
            axes: [x, y, 0, 0],
            buttons,
          };
          return [virtual, ...real].slice(0, 4);
        };

        try {
          Object.defineProperty(navigation, "getGamepads", {
            configurable: true,
            value: readPads,
          });
        } catch {
          try {
            navigation.getGamepads = readPads;
          } catch {
            /* the frame keeps its native gamepad API */
          }
        }
      }

      install(frameInstance) {
        this.frame = frameInstance;
        this.virtualKeys = new Set();
        this.tap(frameInstance.hooks.init.post, (context) => {
          try {
            this.applyUserAgent(context);
            this.installVirtualGamepad(context);
            context.window.addEventListener(
              "keydown",
              (event) => {
                if (isGuardedShortcut(event)) {
                  event.preventDefault();
                  event.stopPropagation();
                  setStatus("That browser shortcut is captured while the game has focus.", "info");
                  return;
                }
                if (settings.vpad.enabled && !event.ctrlKey && !event.metaKey && !event.altKey) {
                  const target = event.target;
                  const typing =
                    target instanceof context.window.HTMLElement &&
                    (target.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName));
                  if (!typing) {
                    const token = normalizeKeyToken(event.key);
                    const mapped = [
                      settings.vpad.up,
                      settings.vpad.down,
                      settings.vpad.left,
                      settings.vpad.right,
                      settings.vpad.a,
                      settings.vpad.b,
                    ].map(normalizeKeyToken);
                    if (mapped.includes(token)) {
                      this.virtualKeys.add(token);
                      if (token === " " || token.startsWith("arrow")) event.preventDefault();
                    }
                  }
                }

                panicKeyEvent({
                  key: event.key,
                  code: event.code,
                  ctrlKey: event.ctrlKey,
                  shiftKey: event.shiftKey,
                  repeat: event.repeat,
                });
              },
              true
            );
            context.window.addEventListener(
              "keyup",
              (event) => this.virtualKeys.delete(normalizeKeyToken(event.key)),
              true
            );
            context.window.addEventListener("blur", () => this.virtualKeys.clear());
            context.window.addEventListener(
              "pointermove",
              (event) => handlePointerMove(event.clientY),
              { passive: true, capture: true }
            );

            if (context.isTopLevel) {
              let frames = 0;
              let last = performance.now();
              const countFrame = (time) => {
                frames += 1;
                if (time - last >= 1000) {
                  if (this.session.id === activeSessionId) {
                    lastFrameTick = Date.now();
                    reportFrameFps((frames * 1000) / (time - last));
                  }
                  frames = 0;
                  last = time;
                }
                context.window.requestAnimationFrame(countFrame);
              };
              context.window.requestAnimationFrame(countFrame);
            }
          } catch {
            /* A frame that refuses listeners simply keeps shell-level hotkeys. */
          }
        });
      }
    }
  : null;

/* ------------------------------------------------------------------- events */

form.addEventListener("submit", (event) => {
  event.preventDefault();
  launch(input.value);
});

for (const button of quickButtons) {
  button.addEventListener("click", () => launch(button.dataset.url));
}

backButton.addEventListener("click", () => state.frame?.back());
forwardButton.addEventListener("click", () => state.frame?.forward());
reloadButton.addEventListener("click", () => state.frame?.reload());

wispSelect.addEventListener("change", async () => {
  wispSelect.disabled = true;
  try {
    await switchWisp(wispSelect.value, { persist: true });
  } catch (error) {
    setPill("Error", "error");
    setStatus(error.message || String(error), "error");
    renderWispSelect();
  } finally {
    wispSelect.disabled = false;
  }
});

fullscreenButton.addEventListener("click", async () => {
  try {
    if (document.fullscreenElement) await document.exitFullscreen();
    else await document.documentElement.requestFullscreen({ navigationUI: "hide" });
  } catch (error) {
    setStatus(`Fullscreen was refused: ${error.message}`, "error");
  }
});

pointerLockButton.addEventListener("click", async () => {
  const activeFrame = activeSession()?.iframe;
  if (!activeFrame) {
    setStatus("Launch a session before locking the pointer.", "info");
    return;
  }
  if (document.pointerLockElement === activeFrame) {
    document.exitPointerLock();
    return;
  }

  try {
    activeFrame.focus();
    await activeFrame.requestPointerLock({ unadjustedMovement: true });
    setStatus("Pointer locked. Press Esc to release it.", "ready");
  } catch {
    try {
      await activeFrame.requestPointerLock();
      setStatus("Pointer locked. Press Esc to release it.", "ready");
    } catch {
      setStatus("Click inside the game once, then press Pointer.", "error");
    }
  }
});

panicButton.addEventListener("click", () => setPanic(!panicActive));

hudMore.addEventListener("click", () => {
  const expanded = document.body.classList.toggle("hud-expanded");
  hudMore.textContent = expanded ? "Less" : "More";
  hudMore.setAttribute("aria-expanded", String(expanded));
});

/* The launcher pads itself from the real header height so the compact phone
   bar does not reserve desktop space and a wrapped bar never covers it. */
function syncHudHeight() {
  document.documentElement.style.setProperty("--hud-h", `${Math.round(hud.getBoundingClientRect().height)}px`);
}

if (typeof ResizeObserver === "function") new ResizeObserver(syncHudHeight).observe(hud);
window.addEventListener("resize", syncHudHeight);
syncHudHeight();
presetAdd.addEventListener("click", () => openPresetDialog());
cloakedLaunch.addEventListener("click", () => launchCloakedWindow());
configExport.addEventListener("click", exportConfig);
configImport.addEventListener("click", () => configFile.click());
configFile.addEventListener("change", async () => {
  const file = configFile.files?.[0];
  if (!file) return;
  try {
    await importConfig(file);
  } catch (error) {
    setStatus(error.message || String(error), "error");
  } finally {
    configFile.value = "";
  }
});

telemetryToggle.addEventListener("click", () => setTelemetry(!settings.telemetry));

presetCancel.addEventListener("click", () => presetDialog.close());
presetDialog.addEventListener("click", (event) => {
  if (event.target === presetDialog) presetDialog.close();
});

presetForm.addEventListener("submit", (event) => {
  event.preventDefault();
  presetError.textContent = "";

  const url = normalizeUrl(presetUrl.value);
  if (!url) {
    presetError.textContent = "Enter a valid http:// or https:// URL.";
    return;
  }

  const wispRaw = presetWisp.value.trim();
  const wisp = wispRaw ? normalizeWispUrl(wispRaw) : "";
  if (wispRaw && !wisp) {
    presetError.textContent = "That preferred Wisp URL is not allowed.";
    return;
  }

  const id = presetIdInput.value || `preset-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
  const entry = normalizePreset({
    id,
    name: presetName.value,
    url,
    wisp,
    viewport: presetViewport.value,
    ua: presetUa.value,
    deadzone: presetDeadzone.value,
    invertY: presetInvertY.checked,
  });
  if (!entry) {
    presetError.textContent = "That preset could not be saved.";
    return;
  }

  const index = presets.findIndex((preset) => preset.id === id);
  if (index >= 0) presets[index] = entry;
  else presets.push(entry);
  savePresets();
  renderPresets();
  presetDialog.close();
});

presetDelete.addEventListener("click", () => {
  const id = presetIdInput.value;
  if (!id) return;
  presets = presets.filter((preset) => preset.id !== id);
  savePresets();
  renderPresets();
  presetDialog.close();
});

settingsButton.addEventListener("click", () => {
  settingsPrimary.value = settings.primaryWisp;
  settingsFallbacks.value = settings.fallbackWisps.join("\n");
  syncWispHints();
  settingsPanic.value = settings.panicHotkey;
  settingsCloak.value = settings.cloak;
  settingsCloakTitle.value = settings.cloakTitle;
  settingsCloakTitle.disabled = settings.cloak !== "custom";
  settingsMuteBg.checked = settings.muteBackground;
  settingsThrottleBg.checked = settings.throttleBackground;
  settingsTheme.value = theme.name;
  settingsAccent.value = theme.accent || THEMES[theme.name].accent;
  settingsBlur.value = String(theme.blur);
  settingsBlurValue.textContent = String(theme.blur);
  settingsDeadzone.value = String(settings.deadzone);
  settingsDeadzoneValue.textContent = String(settings.deadzone);
  settingsInvertY.checked = settings.invertY;
  settingsVpadEnabled.checked = settings.vpad.enabled;
  settingsVpadUp.value = settings.vpad.up;
  settingsVpadDown.value = settings.vpad.down;
  settingsVpadLeft.value = settings.vpad.left;
  settingsVpadRight.value = settings.vpad.right;
  settingsVpadA.value = settings.vpad.a;
  settingsVpadB.value = settings.vpad.b;
  audioGain.value = String(settings.audioGain);
  audioGainLabel.textContent = `${settings.audioGain}%`;
  audioMuteButton.classList.toggle("is-on", settings.audioMuted);
  settingsError.textContent = "";
  settingsDialog.showModal();
});

settingsTheme.addEventListener("change", () => {
  const palette = THEMES[settingsTheme.value] || THEMES.abyssal;
  settingsAccent.value = palette.accent;
});

settingsBlur.addEventListener("input", () => {
  settingsBlurValue.textContent = settingsBlur.value;
});

settingsDeadzone.addEventListener("input", () => {
  settingsDeadzoneValue.textContent = settingsDeadzone.value;
});

presetDeadzone.addEventListener("input", () => {
  presetDeadzoneValue.textContent = presetDeadzone.value;
});

settingsCloak.addEventListener("change", () => {
  settingsCloakTitle.disabled = settingsCloak.value !== "custom";
});

settingsCancel.addEventListener("click", () => settingsDialog.close());
settingsDialog.addEventListener("click", (event) => {
  if (event.target === settingsDialog) settingsDialog.close();
});

settingsForm.addEventListener("submit", (event) => {
  event.preventDefault();
  settingsError.textContent = "";

  const typedPrimary = settingsPrimary.value.trim();
  const primary = normalizeWispUrl(typedPrimary);
  if (typedPrimary && !primary) {
    settingsError.textContent = "Primary Wisp must be wss://, or ws:// on localhost. Leave it blank for the default.";
    return;
  }

  const fallbacks = [];
  for (const line of settingsFallbacks.value.split(/\r?\n/)) {
    if (!line.trim()) continue;
    const url = normalizeWispUrl(line);
    if (!url) {
      settingsError.textContent = `Not a valid Wisp URL: ${line.trim()}`;
      return;
    }
    if (url !== primary && !fallbacks.includes(url)) fallbacks.push(url);
  }

  settings.primaryWisp = primary;
  settings.fallbackWisps = fallbacks;
  settings.panicHotkey = PANIC_HOTKEYS.has(settingsPanic.value)
    ? settingsPanic.value
    : "escape-tilde";
  settings.cloak = CLOAK_IDS.has(settingsCloak.value) ? settingsCloak.value : "default";
  settings.cloakTitle = settingsCloakTitle.value.trim().slice(0, 60);
  settings.muteBackground = settingsMuteBg.checked;
  settings.throttleBackground = settingsThrottleBg.checked;
  settings.deadzone = clampPercent(settingsDeadzone.value, 8);
  settings.invertY = settingsInvertY.checked;
  settings.vpad = {
    enabled: settingsVpadEnabled.checked,
    up: keyToken(settingsVpadUp.value, "w"),
    down: keyToken(settingsVpadDown.value, "s"),
    left: keyToken(settingsVpadLeft.value, "a"),
    right: keyToken(settingsVpadRight.value, "d"),
    a: keyToken(settingsVpadA.value, " "),
    b: keyToken(settingsVpadB.value, "Shift"),
  };
  saveSettings();
  if (!activePreset) {
    activeController = { deadzone: settings.deadzone, invertY: settings.invertY };
  }

  theme.name = Object.hasOwn(THEMES, settingsTheme.value) ? settingsTheme.value : "abyssal";
  const paletteAccent = THEMES[theme.name].accent.toLowerCase();
  theme.accent =
    settingsAccent.value.toLowerCase() === paletteAccent ? "" : settingsAccent.value;
  theme.blur = Math.min(30, Math.max(0, Number(settingsBlur.value) || 0));
  saveTheme();
  applyTheme();

  applyCloak();
  renderWispSelect();
  renderPresets();
  fillPresetWispOptions();
  updateSessionLayout();
  settingsDialog.close();

  if (!state.ready) {
    connectProxy().catch(() => {});
  } else if ((primary || defaultWisp) !== state.activeWisp) {
    switchWisp(primary).catch((error) => {
      setPill("Error", "error");
      setStatus(error.message || String(error), "error");
      renderWispSelect();
    });
  }
});

document.addEventListener("fullscreenchange", () => {
  fullscreenButton.textContent = document.fullscreenElement ? "Exit fullscreen" : "Fullscreen";
  if (document.fullscreenElement) {
    showHud();
    scheduleHudHide();
  } else {
    clearTimeout(hudTimer);
    showHud();
  }
});

document.addEventListener("pointerlockchange", () => {
  const locked = document.pointerLockElement === activeSession()?.iframe;
  pointerLockButton.textContent = locked ? "Unlock" : "Pointer";
});

window.addEventListener(
  "pointermove",
  (event) => handlePointerMove(event.clientY),
  { passive: true }
);

window.addEventListener(
  "keydown",
  (event) => {
    if (state.ready && guardShortcut(event)) return;
    if (!panicActive && isTypingTarget(event.target)) return;
    const handled = panicKeyEvent({
      key: event.key,
      code: event.code,
      ctrlKey: event.ctrlKey,
      shiftKey: event.shiftKey,
      repeat: event.repeat,
    });
    if (handled) event.preventDefault();
  },
  true
);

window.addEventListener("gamepadconnected", updateGamepads);
window.addEventListener("gamepaddisconnected", updateGamepads);
setInterval(updateGamepads, 500);
setInterval(() => {
  applySessionMedia();
  applyAudio();
}, 2000);

audioGain.addEventListener("input", () => {
  settings.audioGain = Math.min(200, Math.max(0, Number(audioGain.value) || 0));
  audioGainLabel.textContent = `${settings.audioGain}%`;
  applyAudio();
});
audioGain.addEventListener("change", saveSettings);

audioMuteButton.addEventListener("click", () => {
  settings.audioMuted = !settings.audioMuted;
  updateAudioControls();
  saveSettings();
  applyAudio();
});

viewportSelect.addEventListener("change", () => {
  applyViewport(viewportSelect.value);
  setStatus(`Viewport: ${viewportSelect.options[viewportSelect.selectedIndex].text}.`, "info");
});

benchmarkRun.addEventListener("click", benchmarkRelays);

window.addEventListener("resize", () => applyViewport(activeViewport));
window.addEventListener("pagehide", () => {
  accountAllSessions();
  releaseWakeLock();
  closeTelemetrySocket();
});
document.addEventListener("visibilitychange", () => {
  if (document.visibilityState === "visible") acquireWakeLock();
});

newSessionButton.addEventListener("click", () => {
  if (sessions.length >= 3) {
    setStatus("At most three sessions can run at once. Close one first.", "info");
    return;
  }
  pendingNewSession = true;
  renderPresets();
  empty.hidden = false;
  setStatus("Pick a preset or enter a URL for the new session.", "info");
});

splitToggle.addEventListener("click", () => {
  if (sessions.length < 2) {
    setStatus("Open a second session to use split view.", "info");
    return;
  }
  splitView = !splitView;
  updateSessionLayout();
  setStatus(splitView ? "Split view enabled." : "Split view disabled.", "info");
});

themeOpen.addEventListener("click", () => {
  settingsButton.click();
  requestAnimationFrame(() => settingsTheme.scrollIntoView({ block: "center" }));
});

/* --------------------------------------------------------------------- boot */

async function boot() {
  applyTheme();
  await loadServerWisps();
  updateAudioControls();
  viewportSelect.value = activeViewport;
  renderSessionTabs();
  renderWispSelect();
  renderRecent();
  renderPresets();
  updateGamepads();
  applyCloak();
  settingsCloakTitle.disabled = settings.cloak !== "custom";
  telemetryToggle.classList.toggle("is-on", settings.telemetry);
  telemetryBadge.classList.toggle("is-visible", settings.telemetry);
  if (settings.telemetry) {
    clearInterval(telemetryInterval);
    telemetryInterval = setInterval(updateTelemetry, 1000);
    updateTelemetry();
  }
  empty.hidden = false;

  try {
    await setupServiceWorker();
    await connectProxy();
  } catch (error) {
    console.error(error);
    setPill("Error", "error");
    setStatus(error.message || String(error), "error");
  }
}

boot();
