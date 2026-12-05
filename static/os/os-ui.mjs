/* Web OS UI upgrade.
 *
 * Three surfaces, all additive: the desktop shell under os/ keeps its layout,
 * ids and window handling, and nothing here moves the workspace label, the
 * left rail, the bell, the hint pill, the clock or the wallpaper.
 *
 *   1. Dynamic Island — a top-centre status/music pill (compact + expanded)
 *      that drives the existing Music module and the wallpaper picker.
 *   2. Spotlight — the Ctrl+K launcher, replacing the Start-menu sheet for
 *      that shortcut only. Every card launches through an existing handler
 *      (os-windows' desktop link delegation or OSApps.open), never a new one.
 *   3. Notification quick controls — Tab Cloak, UI sounds, Performance mode
 *      and Hide Desktop Widgets, rendered inside the existing updates panel.
 *
 * Preferences are localStorage values read defensively: a blocked or corrupt
 * store leaves the desktop working with defaults.
 */
import { VM_CONFIG } from "../vm/vm-hub.mjs";

const $ = (id) => document.getElementById(id);

const KEYS = {
  performance: "abyss_performance_mode",
  sounds: "abyss_ui_sounds",
  cloak: "abyss_tab_cloak",
  widgets: "abyss_hide_widgets",
  volume: "abyss_desktop_volume",
};

const DRIVE_ICON =
  "data:image/svg+xml;charset=utf-8," +
  encodeURIComponent(
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 48 48">' +
      '<path d="M17.6 6h12.8l12.9 22.4H30.5z" fill="#0f9d58"/>' +
      '<path d="M17.6 6 4.7 28.4l6.4 11.2L24 17.2z" fill="#fbbc04"/>' +
      '<path d="M4.7 28.4h12.9l6.4 11.2H11.1z" fill="#4285f4"/>' +
      "</svg>",
  );

const WALLPAPER_ORDER = ["alpine", "anime-gojo", "anime-naruto", "motion-naruto", "motion-gojo"];

/* The island accent is derived from the wallpaper so the two choices stay in
   step: setWallpaper() owns the image, this table owns the accent it implies. */
const WALLPAPER_ACCENTS = {
  alpine: "#60a5fa",
  "anime-gojo": "#8b7bff",
  "anime-naruto": "#ff9f43",
  "anime-tanjiro": "#ff7b6b",
  "anime-levi": "#9fb4c9",
  "anime-jiraiya": "#f2c14e",
  "motion-naruto": "#ff8a3d",
  "motion-gojo": "#7fc4ff",
  "motion-jarona": "#5ee6a3",
};

/* Display names describe the mode, never the engine package behind it. */
const ENGINE_LABELS = {
  fusion: "Hybrid",
  v2: "Hybrid",
  dynamic: "Hybrid",
  ultraviolet: "Standard",
  v1: "Standard",
  holywisp: "Standard",
  sherpa: "Lite",
  firefox: "Firefox",
  direct: "Direct",
};

/* ---------- storage ---------- */

function readFlag(key, fallback) {
  try {
    const value = window.localStorage.getItem(key);
    if (value === "true") return true;
    if (value === "false") return false;
  } catch {
    /* storage can be blocked (private mode); the default is used */
  }
  return fallback;
}

function writeFlag(key, value) {
  try {
    window.localStorage.setItem(key, value ? "true" : "false");
  } catch {
    /* the setting simply will not survive a reload */
  }
}

function readNumber(key, fallback) {
  try {
    const value = parseInt(window.localStorage.getItem(key), 10);
    if (Number.isFinite(value)) return Math.min(100, Math.max(0, value));
  } catch {}
  return fallback;
}

function storeNumber(key, value) {
  try {
    window.localStorage.setItem(key, String(value));
  } catch {}
}

const state = {
  performance: false,
  sounds: false,
  cloak: false,
  widgets: false,
  expanded: false,
  pinned: false,
  volume: readNumber(KEYS.volume, 100),
};

/* ---------- small helpers ---------- */

function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text != null) node.textContent = text;
  return node;
}

function resetChildren(node) {
  while (node.firstChild) node.removeChild(node.firstChild);
}

function icon(name) {
  const span = el("span", "msr", name);
  span.setAttribute("aria-hidden", "true");
  return span;
}

const clock = () => (window.UBG && window.UBG.settings ? window.UBG.settings : null);

/* ---------- UI sounds ---------- */

let audioContext = null;
let soundArmed = false;

function armAudio() {
  if (audioContext || !state.sounds) return audioContext;
  const Ctx = window.AudioContext || window.webkitAudioContext;
  if (!Ctx) return null;
  try {
    audioContext = new Ctx();
  } catch {
    audioContext = null;
  }
  return audioContext;
}

/* A short, quiet triangle blip. Created only after a gesture and only when the
   setting is on, so a page that autoplays sound never surprises anyone. */
function blip(frequency, duration = 0.055, gain = 0.028) {
  if (!state.sounds) return;
  const ctx = armAudio();
  if (!ctx) return;
  if (ctx.state === "suspended") ctx.resume().catch(() => {});
  try {
    const osc = ctx.createOscillator();
    const amp = ctx.createGain();
    osc.type = "triangle";
    osc.frequency.value = frequency;
    amp.gain.setValueAtTime(gain, ctx.currentTime);
    amp.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + duration);
    osc.connect(amp).connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + duration + 0.01);
  } catch {
    /* an unsupported Web Audio graph must never break the click */
  }
}

function armSoundOnGesture() {
  if (soundArmed) return;
  soundArmed = true;
  document.addEventListener("pointerdown", () => armAudio(), { once: true, capture: true });
  document.addEventListener("keydown", () => armAudio(), { once: true, capture: true });
}

/* ---------- performance mode + widgets ---------- */

function syncPerformanceControls() {
  const quick = $("wu-perf");
  if (quick) quick.setAttribute("aria-checked", String(state.performance));
  const island = $("island-perf");
  if (island) island.setAttribute("aria-checked", String(state.performance));
}

function setPerformance(on, persist = true) {
  state.performance = !!on;
  document.documentElement.setAttribute("data-performance-mode", String(state.performance));
  if (persist) writeFlag(KEYS.performance, state.performance);
  syncPerformanceControls();
}

function setWidgetsHidden(hidden, persist = true) {
  state.widgets = !!hidden;
  document.documentElement.setAttribute("data-hide-widgets", String(state.widgets));
  if (persist) writeFlag(KEYS.widgets, state.widgets);
  const button = $("wu-widgets");
  if (button) button.setAttribute("aria-checked", String(state.widgets));
}

/* ---------- tab cloak ---------- */

let cloakRestore = null;

function setCloak(on, persist = true) {
  const favicon = $("site-favicon");
  if (on) {
    cloakRestore = {
      title: document.title,
      favicon: favicon ? favicon.getAttribute("href") : null,
    };
    document.title = "My Drive - Google Drive";
    if (favicon) favicon.setAttribute("href", DRIVE_ICON);
  } else {
    document.title = (cloakRestore && cloakRestore.title) || clock().tabName || "Abyss";
    if (favicon) {
      const href = (cloakRestore && cloakRestore.favicon) || (clock() && clock().tabIcon) || "img/logo.png";
      favicon.setAttribute("href", href);
    }
    cloakRestore = null;
  }
  state.cloak = !!on;
  if (persist) writeFlag(KEYS.cloak, state.cloak);
  const button = $("wu-tab-cloak");
  if (button) button.setAttribute("aria-checked", String(state.cloak));
}

/* ---------- media ---------- */

function musicAudio() {
  return $("abyss-music-audio");
}

function readTrack() {
  const player = window.AbyssMusicPlayer;
  let track = player && typeof player.current === "function" ? player.current() : null;
  if (track) {
    return {
      title: track.title || "Unknown track",
      artist: track.artist || "",
      artwork: track.artwork || "",
      playing: typeof player.playing === "function" ? !!player.playing() : false,
    };
  }
  const session = navigator.mediaSession;
  const metadata = session && session.metadata;
  if (metadata && metadata.title) {
    const art = metadata.artwork && metadata.artwork.length ? metadata.artwork[metadata.artwork.length - 1].src : "";
    return {
      title: metadata.title,
      artist: metadata.artist || "",
      artwork: art,
      playing: session.playbackState === "playing",
    };
  }
  return null;
}

function applyStoredVolume() {
  const audio = musicAudio();
  if (audio) {
    try {
      audio.volume = state.volume / 100;
    } catch {}
  }
  document.querySelectorAll("audio, video").forEach((media) => {
    try {
      media.volume = state.volume / 100;
    } catch {}
  });
}

/* ---------- island: status ---------- */

function visible(node) {
  return !!node && node.offsetParent !== null;
}

function activeEngineLabel() {
  try {
    const engine = window.SlipstreamProxy && window.SlipstreamProxy.getEngine
      ? window.SlipstreamProxy.getEngine()
      : "";
    return ENGINE_LABELS[engine] || engine || "";
  } catch {
    return "";
  }
}

function statusText() {
  const vmFrame = document.querySelector("#v-vms iframe, #vm-desktop-frame");
  if (visible(vmFrame)) return "Virtual machine running";
  if (visible($("v-browser"))) {
    const engine = activeEngineLabel();
    return engine ? "Mode · " + engine : "Browser ready";
  }
  if (window.UBGGames && typeof window.UBGGames.activeGameId === "function" && window.UBGGames.activeGameId()) {
    return "Game running";
  }
  return "Abyss Ready";
}

/* ---------- island: markup ---------- */

let island = null;
let islandToggle = null;
let islandPanel = null;
let islandDot = null;
let islandStatusLabel = null;
let islandTrackLabel = null;
let islandArt = null;
let islandTitle = null;
let islandArtist = null;
let islandPlay = null;
let islandPrev = null;
let islandNext = null;
let islandSeek = null;
let islandVolume = null;
let islandWallpapers = null;
let islandPerf = null;
let hoverTimer = null;
let islandTick = null;

const PLAY_ICON =
  '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M8 5.5v13l11-6.5z"/></svg>';
const PAUSE_ICON =
  '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><rect x="7" y="5.5" width="3.4" height="13" rx="1"/><rect x="13.6" y="5.5" width="3.4" height="13" rx="1"/></svg>';
const PREV_ICON =
  '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M7 5.5h2.2v13H7z"/><path d="M19 6.2v11.6L9.6 12z"/></svg>';
const NEXT_ICON =
  '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M14.8 5.5H17v13h-2.2z"/><path d="M5 6.2v11.6L14.4 12z"/></svg>';

function buildIsland() {
  if (island) return;

  island = el("div", "abyss-island");
  island.id = "abyss-island";
  island.dataset.expanded = "false";
  island.dataset.playing = "false";
  island.innerHTML =
    '<button class="abyss-island__compact" id="abyss-island-toggle" type="button" aria-expanded="false" aria-controls="abyss-island-panel">' +
      '<span class="abyss-island__dot" aria-hidden="true"></span>' +
      '<span class="abyss-island__status" id="abyss-island-status">Abyss Ready</span>' +
      '<span class="abyss-island__sep" aria-hidden="true"></span>' +
      '<span class="abyss-island__bars" aria-hidden="true"><i></i><i></i><i></i></span>' +
      '<span class="abyss-island__track" id="abyss-island-track">No Media Playing</span>' +
      '<span class="abyss-island__chevron" aria-hidden="true">' +
        '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="m6 9 6 6 6-6"/></svg>' +
      "</span>" +
    "</button>" +
    '<div class="abyss-island__panel" id="abyss-island-panel">' +
      '<div class="abyss-island__inner"><div class="abyss-island__body">' +
        '<div class="abyss-island__row">' +
          '<span class="abyss-island__art" id="abyss-island-art" aria-hidden="true">♪</span>' +
          '<span class="abyss-island__meta"><b id="abyss-island-title">No media playing</b><span id="abyss-island-artist">Open Music to start a track</span></span>' +
          '<button class="abyss-island__media-btn" id="abyss-island-prev" type="button" aria-label="Restart current track">' + PREV_ICON + "</button>" +
          '<button class="abyss-island__media-btn" id="abyss-island-play" type="button" aria-label="Play">' + PLAY_ICON + "</button>" +
          '<button class="abyss-island__media-btn" id="abyss-island-next" type="button" aria-label="Next track">' + NEXT_ICON + "</button>" +
        "</div>" +
        '<label class="abyss-island__field"><span>Seek</span><input id="abyss-island-seek" type="range" min="0" max="100" step="1" value="0" aria-label="Playback position"></label>' +
        '<label class="abyss-island__field"><span>Volume</span><input id="abyss-island-volume" type="range" min="0" max="100" step="1" value="100" aria-label="Media volume"></label>' +
        '<fieldset class="abyss-island__wallpapers"><legend>Wallpaper</legend></fieldset>' +
        '<button class="abyss-island__perf" id="island-perf" type="button" role="switch" aria-checked="false"><span>Performance mode</span><span class="abyss-island__switch" aria-hidden="true"></span></button>' +
      "</div></div>" +
    "</div>";
  document.body.append(island);

  islandToggle = $("abyss-island-toggle");
  islandPanel = $("abyss-island-panel");
  islandDot = island.querySelector(".abyss-island__dot");
  islandStatusLabel = $("abyss-island-status");
  islandTrackLabel = $("abyss-island-track");
  islandArt = $("abyss-island-art");
  islandTitle = $("abyss-island-title");
  islandArtist = $("abyss-island-artist");
  islandPlay = $("abyss-island-play");
  islandPrev = $("abyss-island-prev");
  islandNext = $("abyss-island-next");
  islandSeek = $("abyss-island-seek");
  islandVolume = $("abyss-island-volume");
  islandWallpapers = island.querySelector(".abyss-island__wallpapers");
  islandPerf = $("island-perf");

  buildWallpaperSwatches();

  islandToggle.addEventListener("pointerenter", () => {
    clearTimeout(hoverTimer);
    hoverTimer = setTimeout(() => expandIsland(false), 150);
  });
  island.addEventListener("pointerleave", () => {
    clearTimeout(hoverTimer);
    if (!state.expanded || state.pinned) return;
    hoverTimer = setTimeout(() => collapseIsland(), 200);
  });
  islandToggle.addEventListener("click", () => {
    if (state.expanded) {
      state.pinned = false;
      collapseIsland();
      return;
    }
    state.pinned = true;
    expandIsland(true);
  });

  islandPlay.addEventListener("click", () => {
    if (window.AbyssMusicPlayer && window.AbyssMusicPlayer.toggle) window.AbyssMusicPlayer.toggle();
    setTimeout(syncIsland, 60);
  });
  islandPrev.addEventListener("click", () => {
    const audio = musicAudio();
    if (!audio) return;
    try {
      audio.currentTime = 0;
    } catch {}
    syncIsland();
  });
  /* The Music hub exposes one track at a time (toggle/current/playing) and no
     queue, so there is nothing honest to skip to. The button stays visible but
     disabled instead of pretending to work. */
  islandNext.disabled = true;
  islandNext.title = "The Music hub has no next-track action; pick a track there.";

  islandSeek.addEventListener("input", () => {
    const audio = musicAudio();
    if (!audio || !Number.isFinite(audio.duration)) return;
    try {
      audio.currentTime = (Number(islandSeek.value) / 100) * audio.duration;
    } catch {}
  });
  islandVolume.addEventListener("input", () => {
    state.volume = Math.min(100, Math.max(0, Number(islandVolume.value) || 0));
    storeNumber(KEYS.volume, state.volume);
    applyStoredVolume();
  });
  islandPerf.addEventListener("click", () => {
    setPerformance(!state.performance);
    blip(state.performance ? 660 : 420, 0.06);
  });

  measureCompactIsland();
  syncIsland();
  if (islandTick) clearInterval(islandTick);
  islandTick = setInterval(syncIsland, 1000);
}

function buildWallpaperSwatches() {
  if (!islandWallpapers) return;
  const wallpapers = (window.UBG && window.UBG.wallpapers) || {};
  for (const key of WALLPAPER_ORDER) {
    const entry = wallpapers[key];
    if (!entry) continue; // never render a wallpaper the site does not have
    const button = el("button", "abyss-swatch");
    button.type = "button";
    button.dataset.wallpaperKey = key;
    button.title = entry.name;
    button.setAttribute("aria-label", "Use the " + entry.name + " wallpaper");
    button.setAttribute("aria-pressed", "false");
    if (entry.image) {
      const img = document.createElement("img");
      img.src = entry.image;
      img.alt = "";
      img.loading = "lazy";
      button.append(img);
    } else {
      button.classList.add("wallpaper-" + key);
    }
    button.addEventListener("click", () => {
      applyWallpaper(key);
      blip(520, 0.05);
    });
    islandWallpapers.append(button);
  }
  syncWallpaperSwatches();
}

function applyWallpaper(key) {
  if (!window.UBG || typeof window.UBG.setWallpaper !== "function") return;
  window.UBG.setWallpaper(key);
  const accent = WALLPAPER_ACCENTS[key] || "#60a5fa";
  document.documentElement.style.setProperty("--abyss-accent", accent);
  syncWallpaperSwatches();
}

function syncWallpaperSwatches() {
  if (!islandWallpapers) return;
  const selected = clock() ? clock().wallpaper : "";
  islandWallpapers.querySelectorAll(".abyss-swatch").forEach((button) => {
    const on = button.dataset.wallpaperKey === selected;
    button.setAttribute("aria-pressed", String(on));
  });
}

function measureCompactIsland() {
  if (!island || state.expanded) return;
  island.style.setProperty("--abyss-island-compact-w", "max-content");
  requestAnimationFrame(() => {
    if (!island || state.expanded) return;
    const width = Math.ceil(island.getBoundingClientRect().width);
    if (width) island.style.setProperty("--abyss-island-compact-w", width + "px");
  });
}

function expandIsland(pin) {
  if (!island || state.expanded) return;
  clearTimeout(hoverTimer);
  state.expanded = true;
  if (pin) state.pinned = true;
  island.dataset.expanded = "true";
  islandToggle.setAttribute("aria-expanded", "true");
  blip(620, 0.05);
  syncIsland();
  if (window.innerWidth < 700) {
    // On a phone the panel is taller than the space above the clock; keep the
    // top of it reachable.
    islandPanel.scrollTop = 0;
  }
}

function collapseIsland() {
  if (!island || !state.expanded) return;
  state.expanded = false;
  state.pinned = false;
  island.dataset.expanded = "false";
  islandToggle.setAttribute("aria-expanded", "false");
  measureCompactIsland();
}

function isIslandExpanded() {
  return !!island && state.expanded;
}

/* One repaint per second plus on demand. Repainting only on change keeps the
   pill from flickering while a scrubber is being dragged. */
let islandSignature = "";

function syncIsland() {
  if (!island) return;
  const track = readTrack();
  const status = statusText();
  const audio = musicAudio();
  const playing = track ? track.playing : false;

  island.dataset.playing = String(playing);
  // The compact pill only shows the media block when there is a track, so a
  // quiet desktop reads like the rest of the shell instead of filler text.
  island.dataset.media = String(!!track);
  if (islandStatusLabel) islandStatusLabel.textContent = status;
  if (islandTrackLabel) islandTrackLabel.textContent = track ? track.title : "No Media Playing";

  // Only the text/artwork drives a repaint; the scrubber below updates every
  // tick without rebuilding the pill (and without re-measuring its width).
  const signature = [
    status,
    track ? track.title : "",
    track ? track.artist : "",
    track ? track.artwork : "",
    playing,
  ].join("|");

  if (signature !== islandSignature) {
    islandSignature = signature;
    if (islandTitle) islandTitle.textContent = track ? track.title : "No media playing";
    if (islandArtist) {
      islandArtist.textContent = track
        ? [track.artist, playing ? "Playing" : "Paused"].filter(Boolean).join(" · ")
        : "Open Music to start a track";
    }
    if (islandArt) {
      resetChildren(islandArt);
      if (track && track.artwork) {
        const img = document.createElement("img");
        img.src = track.artwork;
        img.alt = "";
        img.addEventListener("error", () => {
          if (img.parentNode === islandArt) {
            resetChildren(islandArt);
            islandArt.textContent = "♪";
          }
        });
        islandArt.append(img);
      } else {
        islandArt.textContent = "♪";
      }
    }
    if (islandPlay) {
      islandPlay.innerHTML = playing ? PAUSE_ICON : PLAY_ICON;
      islandPlay.setAttribute("aria-label", playing ? "Pause" : "Play");
    }
    if (islandPrev) islandPrev.disabled = !track;
    if (!state.expanded) measureCompactIsland();
  }

  if (islandSeek) {
    const ready = !!(audio && Number.isFinite(audio.duration) && audio.duration > 0);
    islandSeek.disabled = !ready;
    if (ready && document.activeElement !== islandSeek) {
      islandSeek.value = String(Math.round((audio.currentTime / audio.duration) * 100) || 0);
    }
  }
  if (islandVolume && document.activeElement !== islandVolume) {
    const live = audio ? Math.round(audio.volume * 100) : state.volume;
    islandVolume.value = String(Number.isFinite(live) ? live : state.volume);
  }
}

/* ---------- Spotlight ---------- */

let spotlight = null;
let spotlightInput = null;
let spotlightCats = null;
let spotlightResults = null;
let spotlightDialog = null;
let spotlightCards = [];
let spotlightSelected = 0;
let spotlightCategory = "all";
let spotlightLastFocus = null;
let spotlightIndex = null;
let spotlightIndexSignature = "";
const cardItems = new WeakMap();

const CATEGORIES = [
  { id: "all", label: "All" },
  { id: "apps", label: "Apps" },
  { id: "games", label: "Games" },
  { id: "movies", label: "Movies" },
  { id: "vms", label: "VMs" },
  { id: "modes", label: "Modes" },
  { id: "ai", label: "AI" },
];

const CATEGORY_ORDER = ["actions", "apps", "games", "movies", "vms", "modes", "ai"];
const CATEGORY_LABELS = { actions: "Actions", apps: "Apps", games: "Games", movies: "Movies", vms: "Virtual machines", modes: "Modes", ai: "AI" };

/* Type ">" in the launcher to run one of these instead of opening a page. */
function buildActions() {
  const nextKey = (collection, current) => {
    const keys = Object.keys(collection || {});
    if (!keys.length) return null;
    const index = keys.indexOf(current);
    return keys[(index + 1 + keys.length) % keys.length];
  };
  return [
    {
      title: "New AI chat",
      subtitle: "Start a fresh conversation",
      glyph: "auto_awesome",
      keywords: "ai chat new conversation assistant",
      run: () => {
        location.hash = "#ai";
        setTimeout(() => $("ai-clear")?.click(), 450);
      },
    },
    {
      title: "Clear AI chat history",
      subtitle: "Remove saved conversations from this device",
      glyph: "delete_sweep",
      keywords: "ai chat history clear delete conversations",
      run: () => {
        try {
          localStorage.removeItem("stash_ai_chats");
        } catch {}
        $("ai-clear")?.click();
      },
    },
    {
      title: "Lock screen",
      subtitle: "Hide the desktop until you unlock it",
      glyph: "lock",
      keywords: "lock screen privacy hide",
      run: () => window.OSCaelestia?.lock(),
    },
    {
      title: "Next wallpaper",
      subtitle: "Cycle to the following background",
      glyph: "wallpaper",
      keywords: "wallpaper background next cycle image",
      run: () => {
        const api = window.UBG;
        if (!api || !api.setWallpaper) return;
        const next = nextKey(api.wallpapers, api.settings && api.settings.wallpaper);
        if (next) api.setWallpaper(next);
      },
    },
    {
      title: "Next theme",
      subtitle: "Cycle the site colour theme",
      glyph: "palette",
      keywords: "theme colour color dark light cycle",
      run: () => {
        const api = window.UBG;
        if (!api || !api.setSiteTheme) return;
        const next = nextKey(api.themes, api.settings && api.settings.theme);
        if (next) api.setSiteTheme(next);
      },
    },
    {
      title: "Notes & tasks",
      subtitle: "Sticky note and to-do list",
      glyph: "checklist",
      keywords: "notes note sticky todo tasks list dashboard",
      // Defer: the launching click would otherwise bubble to the dashboard's
      // own outside-click handler and close it in the same event.
      run: () => setTimeout(() => window.OSDashboard?.open(), 0),
    },
    {
      title: "Open personalization",
      subtitle: "Appearance and wallpaper settings",
      glyph: "tune",
      keywords: "personalize settings appearance wallpaper accent",
      run: () => window.OSApps?.open("personalize"),
    },
    {
      title: "Reload the shell",
      subtitle: "Refresh the desktop and every open route",
      glyph: "refresh",
      keywords: "reload restart refresh shell",
      run: () => location.reload(),
    },
  ];
}

/* Every entry below is something the site already ships: a desktop app from
 * os-apps.mjs, a route that has a view, a game from the loaded library, a
 * machine in vm/vm-hub.mjs, an engine from the Browser's selector, or an AI
 * mode that exists in index.html. Movies list the hub rather than inventing
 * titles: the catalogue is fetched at runtime and is not exposed to this
 * module. */
function buildIndex() {
  const osApps = (window.OSApps && typeof window.OSApps.list === "function" && window.OSApps.list()) || [];
  const games = (window.UBGGames && typeof window.UBGGames.allGames === "function" && window.UBGGames.allGames()) || [];
  /* The launcher and the panel share this index, and either can be painted
     first — so a cache built before the apps or the game library registered
     must not stick and hide those results from the other surface. */
  const signature = osApps.length + ":" + games.length;
  if (spotlightIndex && spotlightIndexSignature === signature) return spotlightIndex;
  spotlightIndexSignature = signature;
  const items = [];
  for (const app of osApps) {
    items.push({
      category: "apps",
      title: app.name,
      subtitle: "Desktop app",
      icon: app.icon,
      keywords: (app.aliases || []).join(" "),
      run: () => window.OSApps.open(app.id),
    });
  }

  const pages = [
    ["Games", "#games", "Arcade", "sports_esports", "games library play"],
    ["Web apps", "#apps", "App library", "apps", "apps catalogue"],
    ["Browser", "#browser", "Web browsing", "public", "browser web"],
    ["Movies", "#movies", "Films and shows", "movie", "movies watch"],
    ["Music", "#music", "Music hub", "library_music", "music songs player"],
    ["Abyss AI", "#ai", "Chat and tools", "auto_awesome", "ai assistant chat"],
    ["Community", "#chat", "Chat rooms", "forum", "chat community discord"],
    ["Virtual machines", "#vms", "In-browser machines", "memory", "vms virtual machines linux"],
    ["Desktops", "#desktops", "Linux desktop environments", "desktop_windows", "desktop environments"],
    ["Settings", "#settings", "Preferences", "tune", "settings preferences"],
    ["Billing", "#billing", "Plans and AI usage", "receipt_long", "billing plans usage"],
    ["Abyss home", "#home", "Desktop", "home", "home desktop"],
  ];
  for (const [title, href, subtitle, glyph, keywords] of pages) {
    items.push({ category: "apps", title, href, subtitle, glyph, keywords });
  }

  /* There is no #apk route: the runtime opens a picked package instead, so the
     entry used to send the hash nowhere and look like a broken link. */
  items.push({
    category: "apps",
    title: "Android APK",
    subtitle: "Run an .apk package",
    glyph: "phone_android",
    keywords: "apk android packages run install",
    run: () => {
      if (window.ABYSSApk && typeof window.ABYSSApk.pick === "function") {
        window.ABYSSApk.pick();
        return;
      }
      if (window.UBGUI && typeof window.UBGUI.toast === "function") {
        window.UBGUI.toast("The Android runtime is not available in this shell.");
      }
    },
  });

  for (const game of games) {
    if (!game || !game.id) continue;
    items.push({
      category: "games",
      title: game.name || game.id,
      subtitle: "Game" + (game.provider ? " · " + game.provider : ""),
      thumb: game.cover || "",
      keywords: [game.name, game.provider, game.id].filter(Boolean).join(" "),
      badge: "Play",
      run: () => window.UBGGames.play(game.id),
    });
  }

  items.push({
    category: "movies",
    title: "Movies & TV hub",
    href: "#movies",
    subtitle: "Catalogue loads inside the Movies window",
    glyph: "movie",
    keywords: "movies films tv shows watch catalogue",
    badge: "Hub",
  });

  /* One mark per machine: four identical chip icons told a reader nothing. */
  const VM_GLYPHS = { v86: "developer_board", jslinux: "terminal", ubuntu: "computer", webvm: "cloud" };
  for (const [id, machine] of Object.entries(VM_CONFIG)) {
    items.push({
      category: "vms",
      title: machine.label || id,
      href: "#vms",
      subtitle: machine.note || "Virtual machine",
      glyph: VM_GLYPHS[id] || "memory",
      keywords: id + " vm virtual machine linux " + (machine.label || ""),
      badge: "VM",
    });
  }

  /* Mode names stay descriptive rather than naming the engine behind them. */
  const engines = [
    ["Hybrid", "fusion", "Automatic mode", "auto_mode"],
    ["Standard", "ultraviolet", "Default mode", "public"],
    ["Lite", "sherpa", "Lightweight mode", "bolt"],
    ["Firefox", "firefox", "Firefox in WebAssembly", "local_fire_department"],
  ];
  for (const [title, engine, subtitle, glyph] of engines) {
    items.push({
      category: "modes",
      title,
      href: engine === "firefox" ? "#firefox" : "#browser",
      subtitle,
      glyph,
      keywords: "browser mode " + engine,
      badge: "Mode",
      after: () => {
        try {
          if (window.SlipstreamProxy && window.SlipstreamProxy.setEngine) window.SlipstreamProxy.setEngine(engine);
        } catch {}
      },
    });
  }

  for (const action of buildActions()) {
    items.push({
      category: "actions",
      title: action.title,
      subtitle: action.subtitle,
      glyph: action.glyph,
      keywords: action.keywords,
      badge: "Action",
      run: action.run,
    });
  }

  items.push(
    { category: "ai", title: "Abyss AI chat", href: "#ai", subtitle: "Conversation workspace", glyph: "auto_awesome", keywords: "ai chat assistant", badge: "AI" },
    {
      category: "ai",
      title: "AI content detector",
      href: "#ai",
      subtitle: "Check writing for AI patterns",
      glyph: "fact_check",
      keywords: "ai detector detection scan",
      badge: "AI",
      after: () => $("ai-mode-detector")?.click(),
    },
    {
      category: "ai",
      title: "Code workspace",
      href: "#ai",
      subtitle: "Local files and editor",
      glyph: "code",
      keywords: "ai code editor workspace files",
      badge: "AI",
      after: () => $("ai-mode-code")?.click(),
    },
  );

  for (const item of items) {
    item.search = [item.title, item.subtitle, item.keywords, item.badge].filter(Boolean).join(" ").toLowerCase();
  }
  spotlightIndex = items;
  return items;
}

function buildSpotlight() {
  if (spotlight) return;
  spotlight = el("div", "os-spotlight");
  spotlight.id = "os-spotlight";
  spotlight.hidden = true;
  spotlight.innerHTML =
    '<div class="os-spotlight__backdrop" data-spotlight-close></div>' +
    '<div class="os-spotlight__dialog" role="dialog" aria-modal="true" aria-label="Search Abyss">' +
      '<div class="os-spotlight__search">' +
        '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><circle cx="10.5" cy="10.5" r="7"/><path d="m16 16 5 5"/></svg>' +
        '<input id="os-spotlight-input" type="search" role="combobox" aria-expanded="true" aria-controls="os-spotlight-results" aria-autocomplete="list" placeholder="Search Abyss… or type > for actions" autocomplete="off" spellcheck="false" aria-label="Search Abyss">' +
        '<kbd>Esc</kbd>' +
      "</div>" +
      '<div class="os-spotlight__cats" id="os-spotlight-cats" role="tablist" aria-label="Result categories"></div>' +
      '<div class="os-spotlight__results" id="os-spotlight-results" role="listbox" aria-label="Results"></div>' +
      '<div class="os-spotlight__foot"><span><kbd>↑</kbd> <kbd>↓</kbd> to move · <kbd>Enter</kbd> to open · <kbd>&gt;</kbd> for actions</span><span>Abyss Spotlight</span></div>' +
    "</div>";
  document.body.append(spotlight);

  spotlightDialog = spotlight.querySelector(".os-spotlight__dialog");
  spotlightInput = $("os-spotlight-input");
  spotlightCats = $("os-spotlight-cats");
  spotlightResults = $("os-spotlight-results");

  for (const category of CATEGORIES) {
    const button = el("button", "os-spotlight__cat", category.label);
    button.type = "button";
    button.dataset.category = category.id;
    button.setAttribute("role", "tab");
    button.setAttribute("aria-selected", String(category.id === spotlightCategory));
    button.addEventListener("click", () => {
      spotlightCategory = category.id;
      spotlightCats.querySelectorAll(".os-spotlight__cat").forEach((tab) => {
        tab.setAttribute("aria-selected", String(tab.dataset.category === spotlightCategory));
      });
      renderSpotlight();
      spotlightInput.focus();
    });
    spotlightCats.append(button);
  }

  spotlightInput.addEventListener("input", renderSpotlight);
  spotlightInput.addEventListener("keydown", onSpotlightKey);
  spotlight.addEventListener("click", (event) => {
    if (!event.target.closest("[data-spotlight-close]")) return;
    closeSpotlight();
  });
  // One delegated click handler: a run-handler card launches here, a link card
  // is left to os-windows' desktop link delegation (which opens its route in a
  // window) and this only closes the launcher.
  spotlightResults.addEventListener("click", (event) => {
    const card = event.target.closest(".os-spotlight__card");
    if (!card) return;
    const item = cardItems.get(card);
    if (item && item.run) {
      event.preventDefault();
      launchCard(card);
      return;
    }
    closeSpotlight();
  });
  spotlightDialog.addEventListener("keydown", trapSpotlightTab);
  window.addEventListener("resize", () => {
    if (isSpotlightOpen()) renderSpotlight({ keepSelection: true });
  });
}

function isSpotlightOpen() {
  return !!spotlight && !spotlight.hidden;
}

function openSpotlight() {
  buildSpotlight();
  buildIndex();
  if (isSpotlightOpen()) return;
  spotlightLastFocus = document.activeElement;
  spotlight.hidden = false;
  spotlightCategory = "all";
  spotlightCats.querySelectorAll(".os-spotlight__cat").forEach((tab) => {
    tab.setAttribute("aria-selected", String(tab.dataset.category === "all"));
  });
  spotlightInput.value = "";
  renderSpotlight();
  spotlightInput.focus();
  blip(660, 0.05);
}

function closeSpotlight() {
  if (!isSpotlightOpen()) return;
  spotlight.hidden = true;
  spotlightCards = [];
  spotlightSelected = 0;
  const target = spotlightLastFocus;
  spotlightLastFocus = null;
  const canRestore = target && target !== document.body && target !== document.documentElement && typeof target.focus === "function" && document.contains(target);
  if (canRestore) {
    try {
      target.focus({ preventScroll: true });
    } catch {}
  } else if ($("os-hint")) {
    $("os-hint").focus({ preventScroll: true });
  }
}

function toggleSpotlight() {
  if (isSpotlightOpen()) closeSpotlight();
  else openSpotlight();
}

function renderSpotlight(options = {}) {
  if (!spotlightResults) return;
  const raw = (spotlightInput.value || "").trim().toLowerCase();
  const commandMode = raw.startsWith(">");
  const query = commandMode ? raw.replace(/^>\s*/, "") : raw;
  if (spotlightCats) spotlightCats.hidden = commandMode;
  const all = buildIndex();
  const matches = [];

  for (const item of all) {
    if (commandMode) {
      if (item.category !== "actions") continue;
    } else {
      if (item.category === "actions") continue;
      if (spotlightCategory !== "all" && item.category !== spotlightCategory) continue;
    }
    if (query && !item.search.includes(query)) continue;
    matches.push(item);
  }

  // An empty query on "All" shows the shell's own surfaces, not 5,000 games.
  const filtered = [];
  const perCategory = { games: query ? 18 : 18 };
  for (const item of matches) {
    if (item.category === "games") {
      if (!query && spotlightCategory === "all") continue;
      perCategory.games -= 1;
      if (perCategory.games < 0) continue;
    }
    filtered.push(item);
  }

  resetChildren(spotlightResults);
  spotlightCards = [];

  if (!filtered.length) {
    const empty = el("p", "os-spotlight__empty", commandMode
      ? "No actions match “" + (query || "") + "”."
      : "Nothing matches “" + (query || spotlightCategory) + "”.");
    spotlightResults.append(empty);
    spotlightInput.setAttribute("aria-activedescendant", "");
    return;
  }

  const groups = new Map();
  for (const item of filtered) {
    if (!groups.has(item.category)) groups.set(item.category, []);
    groups.get(item.category).push(item);
  }

  for (const category of CATEGORY_ORDER) {
    const items = groups.get(category);
    if (!items || !items.length) continue;
    if (spotlightCategory === "all") {
      const heading = el("p", "os-spotlight__group", CATEGORY_LABELS[category]);
      heading.setAttribute("role", "presentation");
      spotlightResults.append(heading);
    }
    const grid = el("div", "os-spotlight__grid");
    grid.setAttribute("role", "group");
    grid.setAttribute("aria-label", CATEGORY_LABELS[category]);
    for (const item of items) grid.append(cardFor(item, query));
    spotlightResults.append(grid);
  }

  spotlightSelected = options.keepSelection
    ? Math.min(spotlightSelected, spotlightCards.length - 1)
    : 0;
  paintSpotlightSelection();
  spotlightResults.scrollTop = 0;
}

function cardFor(item, query) {
  const card = document.createElement(item.href ? "a" : "button");
  card.className = "os-spotlight__card";
  card.setAttribute("role", "option");
  card.setAttribute("aria-selected", "false");
  if (item.href) {
    card.href = item.href;
  } else {
    card.type = "button";
  }

  const glyph = el("span", "os-spotlight__icon");
  if (item.thumb) {
    const img = document.createElement("img");
    img.src = item.thumb;
    img.alt = "";
    img.loading = "lazy";
    img.addEventListener("error", () => {
      if (img.parentNode === glyph) {
        resetChildren(glyph);
        glyph.append(icon("sports_esports"));
      }
    });
    glyph.append(img);
  } else if (item.icon) {
    glyph.innerHTML = item.icon; // OSApps ships ready-made SVG markup
  } else {
    glyph.append(icon(item.glyph || "apps"));
  }

  /* The name is printed next to the icon; whatever the query matched inside it
     is accented so the reason a card is showing reads at a glance. */
  const copy = el("span", "os-spotlight__copy");
  const name = el("b");
  paintSpotlightName(name, item.title, query);
  copy.append(name);
  card.append(glyph, copy);
  card.title = item.title + (item.subtitle ? " — " + item.subtitle : "");
  card.setAttribute("aria-label", item.title);

  card.addEventListener("pointerenter", () => {
    const index = spotlightCards.indexOf(card);
    if (index < 0) return;
    spotlightSelected = index;
    paintSpotlightSelection();
  });

  cardItems.set(card, item);
  spotlightCards.push(card);
  return card;
}

function paintSpotlightName(node, title, query) {
  const at = query ? String(title).toLowerCase().indexOf(query) : -1;
  if (at < 0) {
    node.textContent = title;
    return;
  }
  const mark = el("mark", "os-spotlight__mark", title.slice(at, at + query.length));
  node.append(title.slice(0, at), mark, title.slice(at + query.length));
}

function paintSpotlightSelection() {
  spotlightCards.forEach((card, index) => {
    const on = index === spotlightSelected;
    card.setAttribute("aria-selected", String(on));
    card.dataset.selected = String(on);
  });
  const active = spotlightCards[spotlightSelected];
  if (active && spotlightInput) {
    if (!active.id) active.id = "os-spotlight-option-" + spotlightSelected;
    spotlightInput.setAttribute("aria-activedescendant", active.id);
    active.scrollIntoView({ block: "nearest" });
  }
}

function columns() {
  const grid = spotlightResults && spotlightResults.querySelector(".os-spotlight__grid");
  if (!grid) return 1;
  const style = window.getComputedStyle(grid);
  const count = (style.gridTemplateColumns || "").split(" ").filter(Boolean).length;
  return Math.max(1, count);
}

function onSpotlightKey(event) {
  if (event.key === "ArrowDown" || event.key === "ArrowRight" || event.key === "ArrowUp" || event.key === "ArrowLeft") {
    if (!spotlightCards.length) return;
    event.preventDefault();
    const step = event.key === "ArrowDown" ? columns() : event.key === "ArrowUp" ? -columns() : event.key === "ArrowRight" ? 1 : -1;
    spotlightSelected = Math.max(0, Math.min(spotlightCards.length - 1, spotlightSelected + step));
    paintSpotlightSelection();
    return;
  }
  if (event.key === "Enter") {
    const card = spotlightCards[spotlightSelected];
    if (!card) return;
    event.preventDefault();
    launchCard(card);
  }
}

function trapSpotlightTab(event) {
  if (event.key !== "Tab") return;
  const focusable = spotlightDialog.querySelectorAll(
    'a[href], button:not(:disabled), input:not(:disabled), [tabindex]:not([tabindex="-1"])',
  );
  if (!focusable.length) return;
  const first = focusable[0];
  const last = focusable[focusable.length - 1];
  if (event.shiftKey && document.activeElement === first) {
    event.preventDefault();
    last.focus();
  } else if (!event.shiftKey && document.activeElement === last) {
    event.preventDefault();
    first.focus();
  }
}

function launchCard(card) {
  const item = cardItems.get(card);
  if (!item) return;
  closeSpotlight();
  blip(item.run ? 520 : 700, 0.05);
  if (item.run) {
    item.run();
  } else {
    // Enter on a link card re-uses the same click a pinned desktop tile makes;
    // os-windows' delegation is what opens the route in a window.
    card.click();
  }
  if (item.after) setTimeout(item.after, 500);
}

/* ---------- notification quick controls ---------- */

function syncSoundsControl() {
  const button = $("wu-ui-sounds");
  if (!button) return;
  button.setAttribute("aria-checked", String(state.sounds));
  const note = button.querySelector("small");
  if (note) note.textContent = state.sounds ? "On" : "Off";
}

function mountQuickControls() {
  const cloak = $("wu-tab-cloak");
  const sounds = $("wu-ui-sounds");
  const perf = $("wu-perf");
  const widgets = $("wu-widgets");
  if (!cloak) return;

  cloak.addEventListener("click", () => {
    setCloak(!state.cloak);
    blip(560, 0.05);
  });
  sounds.addEventListener("click", () => {
    state.sounds = !state.sounds;
    writeFlag(KEYS.sounds, state.sounds);
    syncSoundsControl();
    if (state.sounds) {
      armAudio();
      blip(720, 0.07);
    }
  });
  perf.addEventListener("click", () => {
    setPerformance(!state.performance);
    blip(state.performance ? 660 : 420, 0.06);
  });
  widgets.addEventListener("click", () => {
    setWidgetsHidden(!state.widgets);
    blip(480, 0.05);
  });
}

/* ---------- wiring ---------- */

function onPointerOver(event) {
  if (!state.sounds) return;
  if (!event.target.closest("#os-taskbar")) return;
  const entry = event.target.closest(".os-start-button, .os-taskbar-app, .os-taskbar-tray, .os-rail-app");
  if (!entry || entry.contains(event.relatedTarget)) return;
  blip(760, 0.04, 0.018);
}

function onEscape(event) {
  if (event.key !== "Escape" || event.defaultPrevented) return;
  if (isSpotlightOpen()) {
    event.preventDefault();
    event.stopImmediatePropagation();
    closeSpotlight();
    return;
  }
  // The updates panel closes itself on Escape; leave that key to its handler.
  const panel = $("whats-new-panel");
  if (panel && !panel.hidden) return;
  if (isIslandExpanded()) {
    event.preventDefault();
    event.stopImmediatePropagation();
    collapseIsland();
  }
}

function onDocumentClick(event) {
  if (!isIslandExpanded()) return;
  if (event.target.closest("#abyss-island")) return;
  collapseIsland();
}

function start() {
  // One module evaluation per page is the normal case; the guard keeps a hot
  // re-import from registering a second set of global listeners.
  if (window.__abyssUIStarted) return;
  window.__abyssUIStarted = true;

  state.performance = readFlag(KEYS.performance, false);
  state.sounds = readFlag(KEYS.sounds, false);
  state.cloak = readFlag(KEYS.cloak, false);
  state.widgets = readFlag(KEYS.widgets, false);

  document.documentElement.setAttribute("data-performance-mode", String(state.performance));
  document.documentElement.setAttribute("data-hide-widgets", String(state.widgets));

  buildIsland();
  syncPerformanceControls();
  setPerformance(state.performance, false);
  setWidgetsHidden(state.widgets, false);
  if (state.cloak) setCloak(true, false);
  syncSoundsControl();

  mountQuickControls();
  mountSpotlight();
  applyStoredVolume();

  const wallpaper = clock() ? clock().wallpaper : "";
  document.documentElement.style.setProperty("--abyss-accent", WALLPAPER_ACCENTS[wallpaper] || "#60a5fa");
  window.addEventListener("ubgwallpaper", () => {
    const key = clock() ? clock().wallpaper : "";
    document.documentElement.style.setProperty("--abyss-accent", WALLPAPER_ACCENTS[key] || "#60a5fa");
    syncWallpaperSwatches();
    syncIsland();
  });
  window.addEventListener("ubglayout", () => {
    syncIsland();
    measureCompactIsland();
  });
  window.addEventListener("resize", measureCompactIsland);
  window.addEventListener("hashchange", closeSpotlight);
  document.addEventListener("pointerover", onPointerOver, { passive: true });
  document.addEventListener("click", onDocumentClick);
  // Window capture: runs before the document handlers that close the Start
  // menu, the dashboard and the updates panel, so Escape unwinds overlays in
  // the intended order and the window manager never sees the key.
  window.addEventListener("keydown", onEscape, true);
  armSoundOnGesture();
}

function mountSpotlight() {
  buildSpotlight();
}

window.OSSpotlight = {
  open: openSpotlight,
  close: closeSpotlight,
  toggle: toggleSpotlight,
  isOpen: isSpotlightOpen,
  // The launcher paints from the same index, so the application button and
  // Ctrl+K can never drift apart again.
  items: buildIndex,
};

window.OSIsland = {
  expand: () => expandIsland(true),
  collapse: collapseIsland,
  refresh: syncIsland,
};

if (document.readyState === "loading") {
  document.addEventListener("DOMContentLoaded", start);
} else {
  start();
}
