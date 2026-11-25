/* Caelestia-style bar, clock, popouts, OSD and lock.
 *
 * The reference shell under reference-ui/shell-qml is Caelestia: a Material 3
 * desktop whose bar is a column of entries (logo, workspaces, the active
 * window title, tray, status icons, power), with the clock painted on the
 * wallpaper. This module owns the parts of that shell the desktop surface
 * needs at runtime and that have no equivalent in os-shell.mjs:
 *
 *   - the desktop clock (HH:MM | MONTH / day / weekday);
 *   - workspace dots, one per open window, that focus that window;
 *   - the rotated active-window title and its category icon;
 *   - bar popouts for audio, battery and notifications;
 *   - the on-screen display used for volume and brightness;
 *   - the lock surface.
 *
 * Everything is feature-detected: battery falls back to a note when the API is
 * missing, and audio falls back to the page's media elements.
 */

const $ = (id) => document.getElementById(id);
const isOS = () => document.body.getAttribute("data-layout") === "os";

const APP_ICONS = {
  "app:files": "folder",
  "app:notepad": "description",
  "app:calculator": "calculate",
  "app:terminal": "terminal",
  "app:photos": "image",
  "app:studio": "code",
  "app:win32": "window",
  "app:personalize": "palette",
};

/* ---------- clock ---------- */

const pad = (value) => String(value).padStart(2, "0");

function paintClock() {
  const now = new Date();
  const hour = $("os-clock-hour");
  const minute = $("os-clock-minute");
  const month = $("os-clock-month");
  const day = $("os-clock-day");
  const weekday = $("os-clock-weekday");
  if (hour) hour.textContent = pad(now.getHours());
  if (minute) minute.textContent = pad(now.getMinutes());
  if (month) month.textContent = now.toLocaleDateString([], { month: "long" }).toUpperCase();
  if (day) day.textContent = String(now.getDate());
  if (weekday) weekday.textContent = now.toLocaleDateString([], { weekday: "long" });

  const lockTime = $("os-lock-time");
  const lockDate = $("os-lock-date");
  if (lockTime) lockTime.textContent = pad(now.getHours()) + ":" + pad(now.getMinutes());
  if (lockDate) lockDate.textContent = now.toLocaleDateString([], { weekday: "long", month: "long", day: "numeric" });
}

/* ---------- workspaces + active window ---------- */

function windowsApi() {
  return window.OSWindows && typeof window.OSWindows.list === "function" ? window.OSWindows : null;
}

function paintBar() {
  const api = windowsApi();
  const list = api ? api.list() : [];
  const active = api && api.active ? api.active() : null;

  const dots = $("os-rail-workspaces");
  if (dots) {
    dots.textContent = "";
    for (const entry of list) {
      const dot = document.createElement("button");
      dot.type = "button";
      dot.className = "os-rail-ws";
      dot.dataset.minimized = String(!!entry.minimized);
      dot.setAttribute("aria-current", String(entry.id === active && !entry.minimized));
      dot.setAttribute("aria-label", entry.title);
      dot.title = entry.title;
      dot.addEventListener("click", () => {
        if (window.OSWindows && window.OSWindows.focus) window.OSWindows.focus(entry.id);
      });
      dots.append(dot);
    }
  }

  const title = $("os-rail-active-title");
  const icon = $("os-rail-active-icon");
  if (title) {
    title.textContent = active ? (list.find((entry) => entry.id === active) || {}).title || "Desktop" : "Desktop";
  }
  if (icon) {
    const id = String(active || "");
    icon.textContent = APP_ICONS[id] || APP_ICONS["app:" + id] || "desktop_windows";
  }
}

/* ---------- on-screen display ---------- */

let osdTimer = null;

function showOSD(icon, value, label) {
  const osd = $("os-osd");
  if (!osd) return;
  const glyph = $("os-osd-icon");
  const fill = $("os-osd-fill");
  const number = $("os-osd-value");
  const percent = Math.max(0, Math.min(100, Math.round(Number(value) || 0)));
  if (glyph) glyph.textContent = icon;
  if (fill) fill.style.width = percent + "%";
  if (number) number.textContent = label || percent + "%";
  osd.hidden = false;
  clearTimeout(osdTimer);
  osdTimer = setTimeout(() => { osd.hidden = true; }, 2000);
}

/* ---------- audio ---------- */

const AUDIO_KEY = "stash_desktop_volume";

function mediaElements() {
  return Array.from(document.querySelectorAll("audio"));
}

function audioState() {
  let level = Number(localStorage.getItem(AUDIO_KEY));
  if (!Number.isFinite(level) || level <= 0) level = 70;
  return { level, muted: level === 0 };
}

function applyVolume(level) {
  const safe = Math.max(0, Math.min(100, Math.round(level)));
  localStorage.setItem(AUDIO_KEY, String(safe));
  for (const media of mediaElements()) {
    if (!media.dataset.abyssVolume) media.dataset.abyssVolume = String(media.volume);
    try { media.volume = Math.min(1, safe / 100); } catch { /* some streams refuse a volume */ }
  }
  const icon = $("os-rail-volume-icon");
  if (icon) icon.textContent = safe === 0 ? "volume_off" : safe < 45 ? "volume_down" : "volume_up";
  return safe;
}

/* ---------- popouts ---------- */

let popoutAnchor = null;

function closePopout() {
  const popout = $("os-popout");
  if (!popout) return;
  popout.hidden = true;
  if (popoutAnchor) popoutAnchor.setAttribute("aria-expanded", "false");
  popoutAnchor = null;
}

function fillAudioPopout(body) {
  const state = audioState();
  const row = document.createElement("div");
  row.className = "os-popout-row";
  row.innerHTML = '<span class="msr" aria-hidden="true">volume_up</span><input type="range" min="0" max="100" step="1" aria-label="Volume"><b></b>';
  const slider = row.querySelector("input");
  const value = row.querySelector("b");
  slider.value = String(state.level);
  value.textContent = state.level + "%";
  slider.addEventListener("input", () => {
    const next = applyVolume(Number(slider.value));
    value.textContent = next + "%";
    showOSD(next === 0 ? "volume_off" : "volume_up", next);
  });
  body.append(row);

  const note = document.createElement("p");
  note.className = "os-popout-note";
  note.textContent = "Applies to media playing in this tab.";
  body.append(note);
}

function fillNetworkPopout(body) {
  const connection = navigator.connection || navigator.mozConnection || navigator.webkitConnection;
  const rows = [
    ["Status", navigator.onLine ? "Online" : "Offline", navigator.onLine ? "wifi" : "wifi_off"],
  ];
  if (connection && connection.effectiveType) {
    rows.push(["Connection", String(connection.effectiveType).toUpperCase(), "speed"]);
  }
  if (connection && Number.isFinite(connection.downlink)) {
    rows.push(["Downlink", connection.downlink + " Mb/s", "download"]);
  }
  if (connection && Number.isFinite(connection.rtt)) {
    rows.push(["Latency", connection.rtt + " ms", "timer"]);
  }
  if (connection && connection.saveData) {
    rows.push(["Data saver", "On", "data_saver_on"]);
  }
  for (const [label, value, glyph] of rows) {
    const row = document.createElement("div");
    row.className = "os-popout-row";
    row.innerHTML = '<span class="msr" aria-hidden="true">' + glyph + "</span><span>" + label + "</span><b>" + value + "</b>";
    body.append(row);
  }
  if (!connection) {
    const note = document.createElement("p");
    note.className = "os-popout-note";
    note.textContent = "This browser does not expose the network information API.";
    body.append(note);
  }
}

function calendarLink() {
  const button = document.createElement("button");
  button.type = "button";
  button.className = "os-popout-link";
  button.innerHTML =
    '<span class="os-popout-link-label"><span class="msr" aria-hidden="true">calendar_month</span>Calendar</span>' +
    '<span class="msr" aria-hidden="true">chevron_right</span>';
  button.addEventListener("click", () => {
    closePopout();
    const clock = $("cs-clock");
    if (clock) clock.click();
  });
  return button;
}

function openPopout(name, anchor) {
  const popout = $("os-popout");
  const title = $("os-popout-title");
  const body = $("os-popout-body");
  if (!popout || !title || !body) return;
  if (!popout.hidden && popout.dataset.kind === name) return closePopout();

  closePopout();
  popout.dataset.kind = name;
  body.textContent = "";

  if (name === "av") {
    title.textContent = "Audio, network, calendar";
    fillAudioPopout(body);
    fillNetworkPopout(body);
    body.append(calendarLink());
  } else if (name === "battery") {
    title.textContent = "Battery";
    body.innerHTML = '<p class="os-popout-note">Reading battery…</p>';
    if (!navigator.getBattery) {
      body.innerHTML = '<p class="os-popout-note">This browser does not expose the battery API.</p>';
    } else {
      navigator.getBattery().then((battery) => {
        const percent = Math.round(battery.level * 100);
        body.innerHTML =
          '<div class="os-popout-meter"><i style="width:' + percent + '%"></i></div>' +
          '<div class="os-popout-row"><span class="msr" aria-hidden="true">' +
          (battery.charging ? "battery_charging_full" : percent < 20 ? "battery_alert" : "battery_full") +
          '</span><span>' + (battery.charging ? "Charging" : "On battery") + "</span><b>" + percent + "%</b></div>";
      }).catch(() => {
        body.innerHTML = '<p class="os-popout-note">Battery level is unavailable.</p>';
      });
    }
  } else {
    title.textContent = "Notifications";
    const items = Array.from(document.querySelectorAll("#whats-new-list .whats-new-item")).slice(0, 4);
    if (!items.length) {
      const note = document.createElement("p");
      note.className = "os-popout-note";
      note.textContent = "Nothing to report.";
      body.append(note);
    }
    for (const item of items) {
      const article = document.createElement("article");
      article.className = "os-popout-item";
      const time = item.querySelector("time");
      const heading = item.querySelector("h3");
      const message = item.querySelector("p");
      article.innerHTML =
        '<time>' + (time ? time.textContent : "") + "</time>" +
        "<b>" + (heading ? heading.textContent : "") + "</b>" +
        "<p>" + (message ? message.textContent : "") + "</p>";
      body.append(article);
    }
    const more = document.createElement("button");
    more.type = "button";
    more.className = "os-popout-link";
    more.innerHTML = '<span>Open the updates feed</span><span class="msr" aria-hidden="true">chevron_right</span>';
    more.addEventListener("click", () => {
      const toggle = $("whats-new-toggle");
      if (toggle) toggle.click();
      closePopout();
      setTimeout(refreshBadge, 120);
    });
    body.append(more);
  }

  popout.hidden = false;
  popoutAnchor = anchor;
  if (anchor) {
    anchor.setAttribute("aria-expanded", "true");
    const rect = anchor.getBoundingClientRect();
    const height = popout.offsetHeight || 180;
    const top = Math.max(72, Math.min(rect.top + rect.height / 2 - height / 2, window.innerHeight - height - 72));
    popout.style.top = Math.round(top) + "px";
  }
}

/* ---------- unread badge ---------- */

function refreshBadge() {
  const unread = $("whats-new-unread");
  const badge = $("os-rail-badge");
  const bell = document.querySelector('[data-rail-popout="notifications"]');
  if (!badge) return;
  const unreadCount = unread && !unread.hidden ? unread.textContent.trim() : "";
  badge.hidden = !unreadCount;
  if (bell) {
    bell.setAttribute("aria-label", unreadCount ? "Notifications, " + unreadCount + " unread" : "Notifications");
    bell.title = bell.getAttribute("aria-label");
  }
}

/* ---------- audio visualiser ---------- */

function mountVisualiser() {
  const audio = document.getElementById("abyss-music-audio") || document.querySelector("audio");
  const AudioCtx = window.AudioContext || window.webkitAudioContext;
  if (!audio || !AudioCtx) return;

  const canvas = document.createElement("canvas");
  canvas.className = "os-visualiser";
  canvas.setAttribute("aria-hidden", "true");
  document.body.append(canvas);

  const ctx2d = canvas.getContext("2d");
  if (!ctx2d) return;

  let audioCtx = null;
  let analyser = null;
  let bins = null;
  let attached = false;

  // A media element can only be routed once; when another part of the page got
  // there first this quietly stays off rather than breaking playback.
  function attach() {
    if (attached) return true;
    try {
      audioCtx = new AudioCtx();
      const source = audioCtx.createMediaElementSource(audio);
      analyser = audioCtx.createAnalyser();
      analyser.fftSize = 128;
      analyser.smoothingTimeConstant = 0.82;
      source.connect(analyser);
      analyser.connect(audioCtx.destination);
      bins = new Uint8Array(analyser.frequencyBinCount);
      attached = true;
      return true;
    } catch {
      return false;
    }
  }

  function resize() {
    const ratio = window.devicePixelRatio || 1;
    canvas.width = Math.max(1, Math.round(canvas.clientWidth * ratio));
    canvas.height = Math.max(1, Math.round(canvas.clientHeight * ratio));
  }

  function draw() {
    requestAnimationFrame(draw);
    if (document.body.getAttribute("data-layout") !== "os" || !attached || audio.paused) {
      canvas.style.opacity = "0";
      return;
    }
    if (audioCtx.state === "suspended") audioCtx.resume().catch(() => {});
    analyser.getByteFrequencyData(bins);
    let energy = 0;
    for (const value of bins) energy += value;
    // Silence, or a cross-origin stream the analyser cannot read: stay hidden
    // instead of drawing bars that mean nothing.
    if (energy < 40 * bins.length * 0.06) {
      canvas.style.opacity = "0";
      return;
    }
    canvas.style.opacity = "1";

    const { width, height } = canvas;
    ctx2d.clearRect(0, 0, width, height);
    const count = 48;
    const gap = width / count;
    const gradient = ctx2d.createLinearGradient(0, height, 0, 0);
    gradient.addColorStop(0, "rgba(127, 212, 239, 0.85)");
    gradient.addColorStop(1, "rgba(207, 232, 247, 0.95)");
    ctx2d.fillStyle = gradient;
    for (let i = 0; i < count; i += 1) {
      const value = bins[Math.floor((i / count) * bins.length)] / 255;
      const bar = Math.max(2, value * height);
      const x = i * gap + gap * 0.22;
      const w = gap * 0.56;
      ctx2d.beginPath();
      ctx2d.roundRect(x, height - bar, w, bar, w / 2);
      ctx2d.fill();
    }
  }

  resize();
  window.addEventListener("resize", resize);
  const arm = () => {
    if (attach()) requestAnimationFrame(draw);
    document.removeEventListener("pointerdown", arm);
    document.removeEventListener("keydown", arm);
  };
  document.addEventListener("pointerdown", arm);
  document.addEventListener("keydown", arm);
}

/* ---------- lock ---------- */

function lock() {
  const lockEl = $("os-lock");
  if (!lockEl) return;
  paintClock();
  lockEl.classList.remove("is-unlocking");
  lockEl.hidden = false;
  lockEl.focus?.();
}

function unlock() {
  const lockEl = $("os-lock");
  if (!lockEl || lockEl.hidden || lockEl.classList.contains("is-unlocking")) return;
  // LockSurface.qml runs its unlock animation before the surface goes away
  // (background fades out over Anim.StandardLarge, 600ms).
  lockEl.classList.add("is-unlocking");
  let done = false;
  const finish = () => {
    if (done) return;
    done = true;
    lockEl.classList.remove("is-unlocking");
    lockEl.hidden = true;
  };
  lockEl.addEventListener("animationend", finish, { once: true });
  setTimeout(finish, 700);
}

/* ---------- launcher tabs ---------- */

function tabTo(name) {
  const menu = $("os-start-menu");
  if (!menu || menu.dataset.tab === name) return;
  const body = menu.querySelector(".os-launcher-body") || menu;
  const apply = () => {
    menu.dataset.tab = name;
    menu.querySelectorAll("[data-launcher-tab]").forEach((tab) => {
      tab.setAttribute("aria-selected", String(tab.dataset.launcherTab === name));
    });
    menu.querySelectorAll("[data-launcher-panel]").forEach((panel) => {
      panel.hidden = panel.dataset.launcherPanel !== name || name === "apps";
    });
  };
  if (menu.hidden) {
    apply();
    return;
  }
  // ContentList.qml fades out (Anim.DefaultEffects, 200ms), swaps, fades in.
  body.classList.add("is-switching");
  setTimeout(() => {
    apply();
    requestAnimationFrame(() => body.classList.remove("is-switching"));
  }, 200);
}

function swatchButton(label, className, pressed, onClick) {
  const button = document.createElement("button");
  button.type = "button";
  button.className = "os-launcher-swatch";
  button.setAttribute("aria-pressed", String(!!pressed));
  button.innerHTML = '<span class="' + className + '"></span>' + label;
  button.addEventListener("click", onClick);
  return button;
}

function paintLauncherPickers() {
  const settings = window.UBG && window.UBG.settings;
  const wallpapers = $("os-wallpaper-list");
  if (wallpapers && !wallpapers.childElementCount && window.UBG) {
    for (const key of Object.keys(window.UBG.wallpapers)) {
      const pressed = settings && settings.wallpaper === key;
      const button = swatchButton(
        window.UBG.wallpapers[key].name,
        "wallpaper-preview wallpaper-" + key,
        pressed,
        () => {
          window.UBG.setWallpaper(key);
          wallpapers.querySelectorAll(".os-launcher-swatch").forEach((item) => item.setAttribute("aria-pressed", String(item === button)));
        },
      );
      wallpapers.append(button);
    }
  }
}

/* ---------- wiring ---------- */

function start() {
  // #shell is its own stacking context (z-index 10) while windows are appended
  // to <body> at z-index 200+, so the bar would disappear under any window that
  // covers it. Caelestia's bar is a layer-shell surface, so the equivalent here
  // is to lift the desktop chrome out of #shell and onto the body.
  for (const id of ["os-taskbar", "os-dock-extras", "os-hint", "os-popout", "os-osd", "os-lock", "os-launcher-scrim", "os-start-menu"]) {
    const node = $(id);
    if (node && node.parentElement !== document.body) document.body.append(node);
  }

  paintClock();
  paintBar();
  setInterval(paintClock, 5000);
  document.addEventListener("oswindowschange", paintBar);
  window.addEventListener("ubglayout", () => setTimeout(paintBar, 60));

  document.querySelectorAll("[data-rail-popout]").forEach((button) => {
    button.addEventListener("click", (event) => {
      event.stopPropagation();
      openPopout(button.dataset.railPopout, button);
    });
  });

  const close = $("os-popout-close");
  if (close) close.addEventListener("click", closePopout);
  document.addEventListener("click", (event) => {
    const popout = $("os-popout");
    if (!popout || popout.hidden) return;
    if (event.target.closest("#os-popout, [data-rail-popout]")) return;
    closePopout();
  });

  document.querySelectorAll("[data-launcher-tab]").forEach((tab) => {
    tab.addEventListener("click", () => {
      tabTo(tab.dataset.launcherTab);
      if (tab.dataset.launcherTab !== "apps") paintLauncherPickers();
    });
  });
  const startButton = $("os-start-button");
  if (startButton) startButton.addEventListener("click", () => setTimeout(paintLauncherPickers, 0));

  const lockEl = $("os-lock");
  if (lockEl) {
    lockEl.tabIndex = 0;
    lockEl.addEventListener("click", unlock);
    document.addEventListener("keydown", (event) => {
      if (!lockEl.hidden) {
        event.preventDefault();
        unlock();
      }
    });
  }

  // the shell's own brightness/volume sliders raise the same OSD
  document.addEventListener("input", (event) => {
    const input = event.target;
    if (!input || input.type !== "range" || !input.closest("#cs-quick")) return;
    const brightness = input.id && input.id.indexOf("brightness") >= 0;
    showOSD(brightness ? "brightness_6" : "volume_up", Number(input.value));
  });

  // launcher scrim follows the menu's hidden attribute
  const menu = $("os-start-menu");
  const scrim = $("os-launcher-scrim");
  if (menu && scrim) {
    const sync = () => { scrim.hidden = menu.hidden; };
    new MutationObserver(sync).observe(menu, { attributes: true, attributeFilter: ["hidden"] });
    sync();
    scrim.addEventListener("click", () => {
      const start = $("os-start-button");
      if (start) start.click();
    });
  }

  const netIcon = $("os-rail-network-icon");
  const syncNetwork = () => {
    if (!netIcon) return;
    netIcon.textContent = navigator.onLine ? "wifi" : "wifi_off";
    netIcon.classList.toggle("is-off", !navigator.onLine);
  };
  window.addEventListener("online", syncNetwork);
  window.addEventListener("offline", syncNetwork);
  syncNetwork();

  refreshBadge();
  const unread = $("whats-new-unread");
  if (unread) new MutationObserver(refreshBadge).observe(unread, { attributes: true, childList: true, characterData: true, subtree: true });

  if (window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches === false) mountVisualiser();

  applyVolume(audioState().level);
  window.OSCaelestia = { lock, unlock, osd: showOSD, popout: openPopout };
}

if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", start);
else start();
