/* Caelestia-inspired desktop shell for the "Windows desktop" layout.
 *
 * Adds the two surfaces the reference shell under reference-ui/shell-qml is
 * built around but this site was missing:
 *
 *   - a floating bar with the logo, one workspace dot per open app window,
 *     the focused window title, a clock and a small status cluster;
 *   - a tabbed dashboard (overview / media / performance) that drops down
 *     from the bar, mirroring Caelestia's dashboard modules.
 *
 * Only browser APIs are used, and every reading is feature-detected: when a
 * browser does not expose device memory, a battery or media metadata the card
 * says so instead of inventing a number.
 */
(function () {
  "use strict";

  var bar = null;
  var dashboard = null;
  var clockButtons = [];
  var workspacesEl = null;
  var activeWindowEl = null;
  var statusEl = null;
  var bigClock = null;
  var bigDate = null;
  var uptimeEl = null;
  var calendarEl = null;
  var mediaEl = null;
  var metersEl = null;
  var battery = null;
  var currentTab = "overview";
  var tickTimer = null;
  var quickButton = null;
  var quickPanel = null;
  var brightnessInput = null;
  var volumeInput = null;
  var quick = { brightness: 100, volume: 100 };

  function $(id) { return document.getElementById(id); }

  function escapeHtml(value) {
    return String(value == null ? "" : value).replace(/[&<>"']/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
    });
  }

  function isOS() {
    return document.body.getAttribute("data-layout") === "os";
  }

  function formatTime(date) {
    return date.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
  }

  function formatDate(date) {
    return date.toLocaleDateString([], { weekday: "short", month: "short", day: "numeric" });
  }

  function formatLongDate(date) {
    return date.toLocaleDateString([], { weekday: "long", month: "long", day: "numeric" });
  }

  function formatUptime(ms) {
    var minutes = Math.floor(ms / 60000);
    if (minutes < 1) return "just now";
    var hours = Math.floor(minutes / 60);
    if (hours < 1) return minutes + "m";
    var days = Math.floor(hours / 24);
    if (days < 1) return hours + "h " + (minutes % 60) + "m";
    return days + "d " + (hours % 24) + "h";
  }

  var CAL_ICON =
    '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="5" width="18" height="16" rx="3"/><path d="M3 10h18M8 3v4m8-4v4"/></svg>';
  /* Quick-settings glyphs: a sun for the screen dimmer, a speaker for the
     page's media volume and sliders for the bar button. */
  var SUN_ICON =
    '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true"><circle cx="12" cy="12" r="3.6"/><path d="M12 2.5v2M12 19.5v2M2.5 12h2M19.5 12h2M5.1 5.1l1.4 1.4M17.5 17.5l1.4 1.4M18.9 5.1l-1.4 1.4M6.5 17.5l-1.4 1.4"/></svg>';
  var VOLUME_ICON =
    '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 9.5h3l5-4v13l-5-4H4z"/><path d="M15.5 9a4.2 4.2 0 0 1 0 6M18 6.5a7.6 7.6 0 0 1 0 11"/></svg>';
  var SLIDERS_ICON =
    '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true"><path d="M4 7h9M17 7h3M4 17h4M12 17h8"/><circle cx="15" cy="7" r="2"/><circle cx="10" cy="17" r="2"/></svg>';

  var DASH_ICON =
    '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="3" width="8" height="8" rx="2"/><rect x="13" y="3" width="8" height="5" rx="2"/><rect x="3" y="13" width="8" height="8" rx="2"/><rect x="13" y="10" width="8" height="11" rx="2"/></svg>';
  var GEAR_ICON =
    '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.9l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.9-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.9.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.9 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.9l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.9.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.9-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.9V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/></svg>';
  var BATTERY_ICON =
    '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="2" y="8" width="17" height="9" rx="2.5"/><path d="M22 11v3"/></svg>';
  var MUSIC_ICON =
    '<svg viewBox="0 0 24 24" width="34" height="34" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 18V6l10-2v12"/><circle cx="6.5" cy="18" r="2.5"/><circle cx="16.5" cy="16" r="2.5"/></svg>';

  /* ---------- desktop surface ---------- */

  var DESKTOP_ICONS = [
    {
      hash: "#games",
      label: "Games",
      tone: "violet",
      svg: '<svg viewBox="0 0 24 24" width="27" height="27" fill="currentColor" aria-hidden="true"><path d="M21.58 16.09l-1.09-7.66C20.21 6.46 18.52 5 16.53 5H7.47C5.48 5 3.79 6.46 3.51 8.43l-1.09 7.66C2.2 17.63 3.39 19 4.94 19c.81 0 1.58-.37 2.09-1.01L9 15.5h6l1.97 2.49c.51.64 1.28 1.01 2.09 1.01 1.55 0 2.74-1.37 2.52-2.91zM11 11H9v2H8v-2H6v-1h2V8h1v2h2v1zm4.5-1a1.5 1.5 0 110-3 1.5 1.5 0 010 3zm3.5 2a1 1 0 110-2 1 1 0 010 2z"/></svg>',
    },
    {
      hash: "#apps",
      label: "Web apps",
      tone: "cyan",
      svg: '<svg viewBox="0 0 24 24" width="27" height="27" fill="currentColor" aria-hidden="true"><path d="M4 8h4V4H4v4zm6 12h4v-4h-4v4zM4 20h4v-4H4v4zm0-6h4v-4H4v4zm6 0h4v-4h-4v4zM16 4v4h4V4h-4zm-6 4h4V4h-4v4zm6 6h4v-4h-4v4zm0 6h4v-4h-4v4z"/></svg>',
    },
    {
      hash: "#browser",
      label: "Browser",
      tone: "blue",
      svg: '<svg viewBox="0 0 24 24" width="27" height="27" fill="currentColor" aria-hidden="true"><path d="M12 2C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2zm-1 17.93c-3.95-.49-7-3.85-7-7.93 0-.62.08-1.21.21-1.79L9 15v1c0 1.1.9 2 2 2v1.93zm6.9-2.54c-.26-.81-1-1.39-1.9-1.39h-1v-3c0-.55-.45-1-1-1H8v-2h2c.55 0 1-.45 1-1V7h2c1.1 0 2-.9 2-2v-.41C17.92 5.77 20 8.6 20 12c0 2.08-.8 3.97-2.1 5.39z"/></svg>',
    },
    {
      hash: "#movies",
      label: "Movies",
      tone: "amber",
      svg: '<svg viewBox="0 0 24 24" width="27" height="27" fill="currentColor" aria-hidden="true"><path d="M18 4l2 4h-3l-2-4h-2l2 4h-3l-2-4H8l2 4H7L5 4H4c-1.1 0-1.99.9-1.99 2L2 18c0 1.1.9 2 2 2h16c1.1 0 2-.9 2-2V4h-4z"/></svg>',
    },
    {
      hash: "#chat",
      label: "Community",
      tone: "green",
      svg: '<svg viewBox="0 0 24 24" width="27" height="27" fill="currentColor" aria-hidden="true"><path d="M20 2H4c-1.1 0-2 .9-2 2v18l4-4h14c1.1 0 2-.9 2-2V4c0-1.1-.9-2-2-2z"/></svg>',
    },
    {
      hash: "#ai",
      label: "AI studio",
      tone: "pink",
      svg: '<svg viewBox="0 0 24 24" width="27" height="27" fill="currentColor" aria-hidden="true"><path d="M19 9l1.25-2.75L23 5l-2.75-1.25L19 1l-1.25 2.75L15 5l2.75 1.25L19 9zm-7.5.5L9 4 6.5 9.5 1 12l5.5 2.5L9 20l2.5-5.5L17 12l-5.5-2.5zM19 15l-1.25 2.75L15 19l2.75 1.25L19 23l1.25-2.75L23 19l-2.75-1.25L19 15z"/></svg>',
    },
    {
      hash: "#settings",
      label: "Settings",
      tone: "slate",
      svg: '<svg viewBox="0 0 24 24" width="27" height="27" fill="currentColor" aria-hidden="true"><path d="M19.14 12.94a7.07 7.07 0 000-1.88l2.03-1.58a.5.5 0 00.12-.64l-1.92-3.32a.5.5 0 00-.61-.22l-2.39.96a7.03 7.03 0 00-1.62-.94l-.36-2.54a.5.5 0 00-.5-.42h-3.84a.5.5 0 00-.5.42l-.36 2.54a7.03 7.03 0 00-1.62.94l-2.39-.96a.5.5 0 00-.61.22L2.74 8.84a.5.5 0 00.12.64l2.03 1.58a7.07 7.07 0 000 1.88l-2.03 1.58a.5.5 0 00-.12.64l1.92 3.32a.5.5 0 00.61.22l2.39-.96a7.03 7.03 0 001.62.94l.36 2.54a.5.5 0 00.5.42h3.84a.5.5 0 00.5-.42l.36-2.54a7.03 7.03 0 001.62-.94l2.39.96a.5.5 0 00.61-.22l1.92-3.32a.5.5 0 00-.12-.64l-2.03-1.58zM12 15.5A3.5 3.5 0 1112 8.5a3.5 3.5 0 010 7z"/></svg>',
    },
  ];

  var DOCK_WINDOW_IDS = {
    "#home": "home",
    "#games": "games",
    "#apps": "apps",
    "#browser": "browser",
    "#movies": "movies",
    "#chat": "chat",
    "#ai": "ai",
    "#settings": "settings",
  };

  function buildDesktopSurface() {
    var home = $("v-home");
    if (home && !document.querySelector(".os-brand")) {
      var brand = document.createElement("div");
      brand.className = "os-brand";
      brand.setAttribute("aria-hidden", "true");
      brand.innerHTML = "<strong>Abyss</strong><span>desktop</span>";
      home.appendChild(brand);
    }
    if (home && !document.querySelector(".os-icons")) {
      var grid = document.createElement("div");
      grid.className = "os-icons";
      grid.setAttribute("role", "list");
      grid.setAttribute("aria-label", "Desktop shortcuts");
      grid.innerHTML = DESKTOP_ICONS.map(function (icon, index) {
        return (
          '<a class="os-icon" role="listitem" href="' + icon.hash + '"' +
          ' style="--i:' + index + '"' +
          (icon.tone ? ' data-tone="' + icon.tone + '"' : "") +
          '><span class="os-icon-glyph" aria-hidden="true">' + icon.svg + "</span><span>" +
          escapeHtml(icon.label) + "</span></a>"
        );
      }).join("");
      home.appendChild(grid);
    }
    buildMediaWidget();
  }

  /* Dock links mirror the window state: a dot for a running app, an accent
     tile for the route the shell is currently on. */
  function syncDock() {
    var running = {};
    var api = window.OSWindows;
    if (api && typeof api.list === "function") {
      api.list().forEach(function (win) { running[win.id] = true; });
    }
    document.querySelectorAll(".os-taskbar-app").forEach(function (link) {
      var id = DOCK_WINDOW_IDS[link.getAttribute("href")];
      link.setAttribute("data-running", String(!!(id && running[id])));
      link.setAttribute("data-active", String(link.getAttribute("href") === location.hash));
    });
  }

  var mediaWidgetSignature = "";

  function buildMediaWidget() {
    var host = $("os-desktop-widgets");
    if (!host || $("os-widget-media")) return;
    var card = document.createElement("div");
    card.className = "os-widget os-media-widget";
    card.id = "os-widget-media";
    card.hidden = true;
    card.innerHTML =
      "<small>Now playing</small>" +
      '<div class="os-media-row">' +
        '<span class="os-media-art" id="os-media-widget-art" aria-hidden="true">' +
          MUSIC_ICON.replace('width="34" height="34"', 'width="18" height="18"') +
        "</span>" +
        '<div class="os-media-text">' +
          '<div class="os-media-title" id="os-media-widget-title">Nothing playing</div>' +
          '<div class="os-media-meta" id="os-media-widget-meta">Open Music to start a track</div>' +
        "</div>" +
        '<button class="os-media-toggle" id="os-media-widget-toggle" type="button" aria-label="Play or pause">▶</button>' +
      "</div>";
    host.appendChild(card);
    card.querySelector("#os-media-widget-toggle").addEventListener("click", function () {
      if (window.AbyssMusicPlayer) window.AbyssMusicPlayer.toggle();
      syncMediaWidget(true);
    });
  }

  function syncMediaWidget(force) {
    var card = $("os-widget-media");
    if (!card) return;
    if (!isOS()) {
      card.hidden = true;
      return;
    }
    var track = readMedia();
    if (!track) {
      card.hidden = true;
      mediaWidgetSignature = "empty";
      return;
    }
    var signature = [track.title, track.artist, track.artwork, track.playing].join("|");
    if (!force && signature === mediaWidgetSignature) return;
    mediaWidgetSignature = signature;

    card.hidden = false;
    $("os-media-widget-title").textContent = track.title;
    $("os-media-widget-meta").textContent = [track.artist, track.playing ? "Playing" : "Paused"]
      .filter(Boolean)
      .join(" · ");
    $("os-media-widget-art").innerHTML = track.artwork
      ? '<img src="' + escapeHtml(track.artwork) + '" alt=""/>'
      : MUSIC_ICON.replace('width="34" height="34"', 'width="18" height="18"');
    var toggle = $("os-media-widget-toggle");
    toggle.textContent = track.playing ? "❚❚" : "▶";
    toggle.disabled = !track.controllable;
  }

  /* ---------- markup ---------- */

  function build() {
    if (bar) return;

    bar = document.createElement("div");
    bar.className = "cs-topbar";
    bar.id = "cs-topbar";
    bar.setAttribute("role", "toolbar");
    bar.setAttribute("aria-label", "Desktop bar");
    bar.innerHTML =
      '<div class="cs-group cs-group-left">' +
        '<button class="cs-logo" id="cs-launcher" type="button" aria-label="Open launcher"><img src="img/logo.png" alt=""/></button>' +
        '<div class="cs-workspaces" id="cs-workspaces" role="group" aria-label="Open windows"></div>' +
        '<span class="cs-active-window" id="cs-active-window">Desktop</span>' +
      "</div>" +
      '<div class="cs-group cs-group-center">' +
        '<button class="cs-clock-btn" id="cs-clock" type="button" aria-label="Open dashboard" aria-expanded="false">' +
          '<span class="cs-clock-time" id="cs-clock-time"></span>' +
          '<span class="cs-clock-date" id="cs-clock-date"></span>' +
        "</button>" +
      "</div>" +
      '<div class="cs-group cs-group-right">' +
        '<span class="cs-status" id="cs-status" role="status" aria-live="off"></span>' +
        '<button class="cs-icon-btn" id="cs-quick-btn" type="button" aria-label="Brightness and volume" title="Brightness and volume" aria-expanded="false" aria-controls="cs-quick">' + SLIDERS_ICON + "</button>" +
        '<button class="cs-icon-btn" id="cs-dashboard-btn" type="button" aria-label="Open dashboard" aria-expanded="false">' + DASH_ICON + "</button>" +
        '<a class="cs-tray" href="#settings" aria-label="Settings" title="Settings">' + GEAR_ICON + "</a>" +
      "</div>";

    dashboard = document.createElement("div");
    dashboard.className = "cs-dashboard";
    dashboard.id = "cs-dashboard";
    dashboard.setAttribute("aria-label", "Desktop dashboard");
    // Note: not `data-open`, which the site-wide click delegation uses to open
    // the mobile sheet.
    dashboard.setAttribute("data-cs-open", "false");
    dashboard.innerHTML =
      '<header class="cs-dash-header">' +
        '<div class="cs-user">' +
          '<span class="cs-avatar" aria-hidden="true">A</span>' +
          '<div class="cs-user-copy"><strong>Abyss</strong><small id="cs-uptime"></small></div>' +
        "</div>" +
        '<div class="cs-big-clock"><strong id="cs-big-time"></strong><span id="cs-big-date"></span></div>' +
      "</header>" +
      '<nav class="cs-tabs" role="tablist" aria-label="Dashboard sections">' +
        '<button class="cs-tab" type="button" role="tab" data-cs-tab="overview" aria-selected="true">Dashboard</button>' +
        '<button class="cs-tab" type="button" role="tab" data-cs-tab="media" aria-selected="false">Media</button>' +
        '<button class="cs-tab" type="button" role="tab" data-cs-tab="performance" aria-selected="false">Performance</button>' +
      "</nav>" +
      '<section class="cs-panel" data-cs-panel="overview">' +
        '<div class="cs-grid">' +
          '<article class="cs-card">' +
            '<div class="cs-calendar-head"><b id="cs-cal-month"></b><span id="cs-cal-count"></span></div>' +
            '<div class="cs-calendar-grid" id="cs-calendar"></div>' +
          "</article>" +
          '<article class="cs-card">' +
            "<h3>Quick actions</h3>" +
            '<div class="cs-actions">' +
              '<a class="cs-action" href="#music"><span>Open Music</span><span aria-hidden="true">›</span></a>' +
              '<a class="cs-action" href="#movies"><span>Open Movies</span><span aria-hidden="true">›</span></a>' +
              '<a class="cs-action" href="#apps"><span>Browse apps</span><span aria-hidden="true">›</span></a>' +
              '<a class="cs-action" href="#settings"><span>Desktop settings</span><span aria-hidden="true">›</span></a>' +
            "</div>" +
          "</article>" +
          '<article class="cs-card cs-notes-card">' +
            "<h3>Notes & tasks</h3>" +
            '<textarea class="cs-note" id="cs-note" rows="3" maxlength="2000" placeholder="Jot something down…" aria-label="Sticky note"></textarea>' +
            '<form class="cs-todo-form" id="cs-todo-form">' +
              '<input id="cs-todo-input" type="text" maxlength="120" placeholder="Add a task" aria-label="New task" autocomplete="off"/>' +
              '<button type="submit" aria-label="Add task">+</button>' +
            "</form>" +
            '<ul class="cs-todo-list" id="cs-todo-list" aria-label="Tasks"></ul>' +
          "</article>" +
        "</div>" +
      "</section>" +
      '<section class="cs-panel" data-cs-panel="media" hidden>' +
        '<div class="cs-card"><div class="cs-media" id="cs-media"></div></div>' +
      "</section>" +
      '<section class="cs-panel" data-cs-panel="performance" hidden>' +
        '<div class="cs-card">' +
          "<h3>This browser</h3>" +
          '<div class="cs-meters" id="cs-meters"></div>' +
        "</div>" +
      "</section>";

    document.body.appendChild(bar);
    document.body.appendChild(dashboard);

    clockButtons = [$("cs-clock"), $("cs-dashboard-btn")].filter(Boolean);
    workspacesEl = $("cs-workspaces");
    activeWindowEl = $("cs-active-window");
    statusEl = $("cs-status");
    bigClock = $("cs-big-time");
    bigDate = $("cs-big-date");
    uptimeEl = $("cs-uptime");
    calendarEl = $("cs-calendar");
    mediaEl = $("cs-media");
    metersEl = $("cs-meters");
    mountNotes();

    $("cs-launcher").addEventListener("click", function () {
      var start = document.getElementById("os-start-button");
      if (start) start.click();
    });

    $("cs-clock").addEventListener("click", toggleDashboard);
    $("cs-dashboard-btn").addEventListener("click", toggleDashboard);

    quickButton = $("cs-quick-btn");
    quickButton.addEventListener("click", function (event) {
      event.stopPropagation();
      toggleQuick();
    });

    mediaEl.addEventListener("click", function (event) {
      var toggle = event.target.closest("#cs-media-toggle");
      if (!toggle || !window.AbyssMusicPlayer) return;
      event.preventDefault();
      window.AbyssMusicPlayer.toggle();
    });

    dashboard.querySelector(".cs-tabs").addEventListener("click", function (event) {
      var tab = event.target.closest("[data-cs-tab]");
      if (tab) selectTab(tab.getAttribute("data-cs-tab"));
    });

    document.addEventListener("keydown", function (event) {
      if (event.key !== "Escape" || !isDashboardOpen()) return;
      closeDashboard();
    });

    document.addEventListener("click", function (event) {
      if (!isDashboardOpen()) return;
      if (event.target.closest("[data-cs-tab], #cs-dashboard button, #cs-dashboard input")) return;
      if (event.target.closest("#cs-dashboard a[href^='#']")) {
        closeDashboard();
        return;
      }
      // The rail's calendar button and the corner clock both toggle the
      // dashboard; without them a click there would open it and instantly
      // close it again through this outside-click handler.
      if (event.target.closest("#cs-dashboard, #cs-topbar, [data-rail-command='dashboard'], .os-clock")) return;
      closeDashboard();
    });

    document.addEventListener("oswindowschange", function () {
      renderWorkspaces();
      syncDock();
    });
    window.addEventListener("ubglayout", function () {
      closeQuick();
      applyBrightness();
      renderAll();
      syncDock();
      syncMediaWidget(true);
    });
    window.addEventListener("hashchange", syncDock);

    buildDesktopSurface();
    renderAll();
    renderCalendar();
    renderMedia();
    renderMeters();
    syncDock();
    syncMediaWidget(true);
  }

  /* ---------- dashboard state ---------- */

  function isDashboardOpen() {
    return !!dashboard && dashboard.getAttribute("data-cs-open") === "true";
  }

  function openDashboard() {
    if (!dashboard) return;
    dashboard.setAttribute("data-cs-open", "true");
    clockButtons.forEach(function (button) { button.setAttribute("aria-expanded", "true"); });
    renderCalendar();
    renderMedia();
    renderMeters();
    syncMedia();
  }

  function closeDashboard() {
    if (!dashboard) return;
    dashboard.setAttribute("data-cs-open", "false");
    clockButtons.forEach(function (button) { button.setAttribute("aria-expanded", "false"); });
  }

  function toggleDashboard() {
    if (isDashboardOpen()) closeDashboard();
    else openDashboard();
  }

  function selectTab(name) {
    currentTab = name;
    dashboard.querySelectorAll("[data-cs-tab]").forEach(function (tab) {
      tab.setAttribute("aria-selected", String(tab.getAttribute("data-cs-tab") === name));
    });
    dashboard.querySelectorAll("[data-cs-panel]").forEach(function (panel) {
      panel.hidden = panel.getAttribute("data-cs-panel") !== name;
    });
    if (name === "media") syncMedia();
    if (name === "performance") renderMeters();
  }

  /* ---------- clock ---------- */

  function renderClock() {
    var now = new Date();
    var time = formatTime(now);
    var timeEl = $("cs-clock-time");
    var dateEl = $("cs-clock-date");
    if (timeEl) timeEl.textContent = time;
    if (dateEl) dateEl.textContent = formatDate(now);
    if (bigClock) bigClock.textContent = time;
    if (bigDate) bigDate.textContent = formatLongDate(now);
    if (uptimeEl) uptimeEl.textContent = "up " + formatUptime(performance.now());
    if (calendarEl) {
      var today = String(now.getDate());
      var marked = calendarEl.querySelector("[data-today=\"true\"]");
      // Roll the calendar over at midnight without rebuilding it every second.
      if (!marked || marked.textContent !== today) renderCalendar();
    }
  }

  /* ---------- calendar (Monday-first, like the reference shell) ---------- */

  function renderCalendar() {
    if (!calendarEl) return;
    var now = new Date();
    var year = now.getFullYear();
    var month = now.getMonth();
    var label = $("cs-cal-month");
    if (label) {
      label.textContent = now.toLocaleDateString([], { month: "long", year: "numeric" });
    }
    var weekdays = ["M", "T", "W", "T", "F", "S", "S"];
    var markup = weekdays
      .map(function (day) { return '<span data-weekday="true">' + day + "</span>"; })
      .join("");

    var firstWeekday = (new Date(year, month, 1).getDay() + 6) % 7; // Monday = 0
    for (var i = 0; i < firstWeekday; i++) markup += "<span></span>";

    var daysInMonth = new Date(year, month + 1, 0).getDate();
    for (var day = 1; day <= daysInMonth; day++) {
      var isToday = day === now.getDate();
      markup += '<span' + (isToday ? ' data-today="true"' : "") + ">" + day + "</span>";
    }
    calendarEl.innerHTML = markup;

    var count = $("cs-cal-count");
    if (count) count.textContent = daysInMonth + " days";
  }

  /* ---------- workspaces ---------- */

  function renderWorkspaces() {
    if (!workspacesEl) return;
    var api = window.OSWindows;
    var list = api && typeof api.list === "function" ? api.list() : [];
    var active = api && typeof api.active === "function" ? api.active() : null;

    if (!list.length) {
      workspacesEl.innerHTML = '<span class="cs-workspace" data-active="true" aria-hidden="true"></span>';
      if (activeWindowEl) activeWindowEl.textContent = "Desktop";
      return;
    }

    workspacesEl.innerHTML = list
      .map(function (win) {
        var isActive = win.id === active;
        return (
          '<button class="cs-workspace" type="button" data-window="' + escapeHtml(win.id) + '" data-active="' +
          String(isActive) + '" aria-label="' + escapeHtml(win.title) + '" title="' + escapeHtml(win.title) + '"></button>'
        );
      })
      .join("");

    var focused = list.filter(function (win) { return win.id === active; })[0] || list[list.length - 1];
    if (activeWindowEl) activeWindowEl.textContent = focused ? focused.title : "Desktop";
  }

  document.addEventListener("click", function (event) {
    var dot = event.target.closest(".cs-workspace[data-window]");
    if (!dot) return;
    var api = window.OSWindows;
    if (api && typeof api.focus === "function") api.focus(dot.getAttribute("data-window"));
  });

  /* ---------- status cluster ---------- */

  function renderBattery() {
    if (!statusEl) return;
    if (!battery) {
      statusEl.innerHTML = "";
      return;
    }
    var percent = Math.round((battery.level || 0) * 100);
    statusEl.innerHTML =
      BATTERY_ICON + "<span>" + percent + "%" + (battery.charging ? " ⚡" : "") + "</span>";
  }

  function watchBattery() {
    if (!navigator.getBattery) return;
    navigator.getBattery().then(function (manager) {
      battery = manager;
      renderBattery();
      renderMeters();
      manager.addEventListener("levelchange", renderBattery);
      manager.addEventListener("chargingchange", renderBattery);
    }).catch(function () { /* Battery reporting is optional. */ });
  }

  /* ---------- media (from the browser's media session) ---------- */

  function readMedia() {
    var session = navigator.mediaSession;
    var metadata = session && session.metadata;
    if (metadata && metadata.title) {
      var artwork = metadata.artwork && metadata.artwork.length
        ? metadata.artwork[metadata.artwork.length - 1].src
        : "";
      return {
        title: metadata.title,
        artist: metadata.artist || "",
        album: metadata.album || "",
        artwork: artwork,
        playing: session.playbackState !== "paused" && session.playbackState !== "none",
        controllable: !!(window.AbyssMusicPlayer && window.AbyssMusicPlayer.current && window.AbyssMusicPlayer.current()),
      };
    }

    // Media Session is optional; fall back to the Music player's own state.
    var player = window.AbyssMusicPlayer;
    var track = player && typeof player.current === "function" ? player.current() : null;
    if (!track) return null;
    return {
      title: track.title || "Unknown track",
      artist: track.artist || "",
      album: track.album || "",
      artwork: track.artwork || "",
      playing: typeof player.playing === "function" ? !!player.playing() : false,
      controllable: true,
    };
  }

  function renderMedia() {
    if (!mediaEl) return;
    mediaEl.innerHTML =
      '<div class="cs-media-art" aria-hidden="true">' + MUSIC_ICON + "</div>" +
      '<div class="cs-media-copy">' +
        '<div class="cs-media-title">Nothing playing</div>' +
        '<p class="cs-media-meta">Start a track in Music and it shows up here.</p>' +
        '<a class="cs-action" href="#music"><span>Open Music</span><span aria-hidden="true">›</span></a>' +
      "</div>";
  }

  var mediaSignature = "";

  function syncMedia() {
    if (!mediaEl) return;
    var track = readMedia();
    var signature = track
      ? [track.title, track.artist, track.album, track.artwork, track.playing, track.controllable].join("|")
      : "empty";
    // Repaint only on change so the card does not flicker while open.
    if (signature === mediaSignature) return;
    mediaSignature = signature;

    if (!track) {
      mediaEl.dataset.state = "empty";
      renderMedia();
      return;
    }

    mediaEl.dataset.state = "track";
    var meta = [track.artist, track.album].filter(Boolean).join(" · ");
    var controls = track.controllable
      ? '<div class="cs-media-actions">' +
          '<button class="cs-icon-btn" type="button" id="cs-media-toggle" aria-label="' +
            (track.playing ? "Pause" : "Play") + '">' + (track.playing ? "❚❚" : "▶") + "</button>" +
          '<a class="cs-icon-btn" href="#music" aria-label="Open Music">' + MUSIC_ICON.replace('width="34" height="34"', 'width="16" height="16"') + "</a>" +
        "</div>"
      : '<a class="cs-action" href="#music"><span>Open Music</span><span aria-hidden="true">›</span></a>';
    mediaEl.innerHTML =
      '<div class="cs-media-art">' +
        (track.artwork ? '<img src="' + escapeHtml(track.artwork) + '" alt=""/>' : MUSIC_ICON) +
      "</div>" +
      '<div class="cs-media-copy">' +
        '<div class="cs-media-title">' + escapeHtml(track.title) + "</div>" +
        '<p class="cs-media-meta">' + escapeHtml(meta || "Unknown artist") + "</p>" +
        '<span class="cs-media-state" data-playing="' + String(track.playing) + '"><i></i>' +
          (track.playing ? "Playing in this tab" : "Paused") +
        "</span>" +
        controls +
      "</div>";
  }

  /* ---------- performance ---------- */

  function meter(label, value, percent) {
    return (
      '<div class="cs-meter">' +
        '<div class="cs-meter-head"><span>' + label + "</span><span>" + value + "</span></div>" +
        '<div class="cs-meter-bar"><i style="width:' + Math.max(0, Math.min(100, percent)) + '%"></i></div>' +
      "</div>"
    );
  }

  var metersSignature = "";

  function renderMeters() {
    if (!metersEl) return;
    var rows = [];

    var cores = navigator.hardwareConcurrency;
    rows.push(
      '<div class="cs-meter"><div class="cs-meter-head"><span>CPU threads</span><span>' +
        (cores || "unknown") + "</span></div></div>"
    );

    if (navigator.deviceMemory) {
      rows.push(meter("Device memory", navigator.deviceMemory + " GB", (navigator.deviceMemory / 16) * 100));
    } else {
      rows.push('<div class="cs-meter"><div class="cs-meter-head"><span>Device memory</span><span>not exposed</span></div></div>');
    }

    var memory = performance.memory;
    if (memory && memory.jsHeapSizeLimit) {
      var used = memory.usedJSHeapSize / 1048576;
      var limit = memory.jsHeapSizeLimit / 1048576;
      rows.push(meter("JavaScript heap", used.toFixed(0) + " / " + limit.toFixed(0) + " MB", (used / limit) * 100));
    }

    if (battery) {
      rows.push(meter(
        "Battery" + (battery.charging ? " (charging)" : ""),
        Math.round((battery.level || 0) * 100) + "%",
        (battery.level || 0) * 100
      ));
    } else {
      rows.push('<div class="cs-meter"><div class="cs-meter-head"><span>Battery</span><span>not exposed</span></div></div>');
    }

    rows.push(
      '<div class="cs-meter"><div class="cs-meter-head"><span>Session</span><span>' +
        formatUptime(performance.now()) + "</span></div></div>"
    );

    var signature = rows.join("");
    if (signature === metersSignature) return;
    metersSignature = signature;
    metersEl.innerHTML = signature;
  }

  /* ---------- lifecycle ---------- */

  function renderAll() { renderClock(); renderWorkspaces(); }

  var tickCount = 0;

  /* A soft accent light follows the pointer across the desktop surface. It is
     one composited layer moved with an inline transform, batched to one frame:
     writing the position as a :root custom property instead re-evaluated the
     styles of the whole document on every mouse move. */
  var pointerBound = false;
  var pointerLight = null;

  function watchPointer() {
    if (pointerBound) return;
    pointerBound = true;
    var pending = false;
    var lastX = 0;
    var lastY = 0;
    document.addEventListener("pointermove", function (event) {
      lastX = event.clientX;
      lastY = event.clientY;
      if (pending || !isOS()) return;
      pending = true;
      requestAnimationFrame(function () {
        pending = false;
        if (!pointerLight || !pointerLight.isConnected) {
          pointerLight = document.createElement("div");
          pointerLight.className = "cs-pointer-light";
          pointerLight.setAttribute("aria-hidden", "true");
          var home = $("v-home");
          (home || document.body).appendChild(pointerLight);
        }
        pointerLight.style.transform = "translate3d(" + lastX + "px," + lastY + "px,0)";
      });
    }, { passive: true });
  }

  /* ---------- quick settings: brightness + volume ---------- */

  function storedNumber(key, fallback) {
    try {
      var value = parseInt(window.localStorage.getItem(key), 10);
      if (Number.isFinite(value)) return Math.min(100, Math.max(0, value));
    } catch (error) {
      /* storage can be blocked (private mode); the slider still works */
    }
    return fallback;
  }

  function storeNumber(key, value) {
    try {
      window.localStorage.setItem(key, String(value));
    } catch (error) {
      /* nothing to do: the setting just will not survive a reload */
    }
  }

  /* Brightness is a black veil over the desktop rather than a CSS filter, so the
     fixed bar, windows and dashboard keep their own stacking and blur. */
  function applyBrightness() {
    var dimmer = $("cs-dimmer");
    if (!dimmer) return;
    var dim = isOS() ? ((100 - quick.brightness) / 100) * 0.72 : 0;
    dimmer.style.opacity = dim ? dim.toFixed(3) : "0";
  }

  function applyVolumeTo(media) {
    if (!media || typeof media.volume !== "number") return;
    try {
      media.volume = quick.volume / 100;
    } catch (error) {
      /* media that refuses a volume change simply stays as it is */
    }
  }

  function applyVolume(force) {
    // At 100% leave the players alone: music and movies set their own level.
    if (!force && quick.volume >= 100) return;
    Array.prototype.forEach.call(document.querySelectorAll("audio, video"), applyVolumeTo);
  }

  function syncQuick() {
    if (brightnessInput) brightnessInput.value = String(quick.brightness);
    if (volumeInput) volumeInput.value = String(quick.volume);
    var brightnessValue = $("cs-brightness-val");
    var volumeValue = $("cs-volume-val");
    if (brightnessValue) brightnessValue.textContent = quick.brightness + "%";
    if (volumeValue) volumeValue.textContent = quick.volume + "%";
  }

  function setBrightness(value) {
    quick.brightness = Math.min(100, Math.max(30, Math.round(Number(value) || 0)));
    storeNumber("abyss_desktop_brightness", quick.brightness);
    applyBrightness();
    syncQuick();
  }

  function setVolume(value) {
    quick.volume = Math.min(100, Math.max(0, Math.round(Number(value) || 0)));
    storeNumber("abyss_desktop_volume", quick.volume);
    applyVolume(true);
    syncQuick();
  }

  function isQuickOpen() {
    return !!quickPanel && quickPanel.getAttribute("data-cs-open") === "true";
  }

  function positionQuick() {
    if (!quickPanel || !quickButton) return;
    var rect = quickButton.getBoundingClientRect();
    quickPanel.style.top = Math.round(rect.bottom + 10) + "px";
    quickPanel.style.right = Math.max(12, Math.round(window.innerWidth - rect.right)) + "px";
  }

  function openQuick() {
    if (!quickPanel) return;
    if (isDashboardOpen()) closeDashboard();
    positionQuick();
    syncQuick();
    quickPanel.setAttribute("data-cs-open", "true");
    if (quickButton) quickButton.setAttribute("aria-expanded", "true");
  }

  function closeQuick() {
    if (!isQuickOpen()) return;
    quickPanel.setAttribute("data-cs-open", "false");
    if (quickButton) quickButton.setAttribute("aria-expanded", "false");
  }

  function toggleQuick() {
    if (isQuickOpen()) closeQuick();
    else openQuick();
  }

  function buildQuick() {
    if (quickPanel) return;

    var dimmer = document.createElement("div");
    dimmer.id = "cs-dimmer";
    dimmer.className = "cs-dimmer";
    dimmer.setAttribute("aria-hidden", "true");
    document.body.appendChild(dimmer);

    quickPanel = document.createElement("section");
    quickPanel.className = "cs-quick";
    quickPanel.id = "cs-quick";
    quickPanel.setAttribute("data-cs-open", "false");
    quickPanel.setAttribute("aria-label", "Brightness and volume");
    quickPanel.innerHTML =
      '<div class="cs-quick-head"><b>Brightness &amp; volume</b>' +
        '<button class="cs-quick-reset" id="cs-quick-reset" type="button">Reset</button>' +
      "</div>" +
      '<label class="cs-quick-row">' +
        '<span class="cs-quick-ico" aria-hidden="true">' + SUN_ICON + "</span>" +
        '<input id="cs-brightness" type="range" min="30" max="100" step="1" value="100" aria-label="Screen brightness"/>' +
        '<output class="cs-quick-val" id="cs-brightness-val" for="cs-brightness">100%</output>' +
      "</label>" +
      '<label class="cs-quick-row">' +
        '<span class="cs-quick-ico" aria-hidden="true">' + VOLUME_ICON + "</span>" +
        '<input id="cs-volume" type="range" min="0" max="100" step="1" value="100" aria-label="Media volume"/>' +
        '<output class="cs-quick-val" id="cs-volume-val" for="cs-volume">100%</output>' +
      "</label>" +
      '<p class="cs-quick-note">Dims this desktop and sets the volume of every audio and video on the page.</p>';
    document.body.appendChild(quickPanel);

    brightnessInput = $("cs-brightness");
    volumeInput = $("cs-volume");

    brightnessInput.addEventListener("input", function (event) {
      setBrightness(event.target.value);
    });
    volumeInput.addEventListener("input", function (event) {
      setVolume(event.target.value);
    });
    $("cs-quick-reset").addEventListener("click", function () {
      setBrightness(100);
      setVolume(100);
    });

    document.addEventListener("click", function (event) {
      if (!isQuickOpen()) return;
      if (event.target.closest("#cs-quick, #cs-quick-btn")) return;
      closeQuick();
    });
    // Capture phase: the desktop shortcuts stop Escape before it bubbles.
    document.addEventListener(
      "keydown",
      function (event) {
        if (event.key !== "Escape" || !isQuickOpen()) return;
        closeQuick();
      },
      true
    );
    window.addEventListener("resize", function () {
      if (isQuickOpen()) positionQuick();
    });
    // Media that starts after the slider moved still obeys the desktop level.
    document.addEventListener(
      "play",
      function (event) {
        applyVolumeTo(event.target);
      },
      true
    );
  }

  function start() {
    build();
    buildQuick();
    quick.brightness = storedNumber("abyss_desktop_brightness", 100);
    quick.volume = storedNumber("abyss_desktop_volume", 100);
    syncQuick();
    applyBrightness();
    applyVolume(quick.volume < 100);
    watchPointer();
    if (tickTimer) clearInterval(tickTimer);
    tickTimer = setInterval(function () {
      if (!bar) return;
      tickCount++;
      renderClock();
      syncMediaWidget(false);
      if (!isDashboardOpen()) return;
      syncMedia();
      // Readings move slowly and repainting resets the panel's scroll, so the
      // meters refresh on a slower cadence than the clock.
      if (currentTab === "performance" && tickCount % 5 === 0) renderMeters();
    }, 1000);
    renderClock();
    watchBattery();
    renderWorkspaces();
  }

  /* Notes and tasks live in the dashboard, which is the surface this layout
   * keeps visible (the old widget cards are hidden by the single-rail design). */
  function mountNotes() {
    var note = $("cs-note");
    var list = $("cs-todo-list");
    var form = $("cs-todo-form");
    var input = $("cs-todo-input");
    if (!note || !list || !form || !input) return;

    var NOTE_KEY = "stash_os_note";
    var TODO_KEY = "stash_os_todos";

    try {
      note.value = localStorage.getItem(NOTE_KEY) || "";
    } catch (error) {}

    var noteTimer;
    note.addEventListener("input", function () {
      window.clearTimeout(noteTimer);
      noteTimer = window.setTimeout(function () {
        try {
          localStorage.setItem(NOTE_KEY, note.value);
        } catch (error) {}
      }, 250);
    });

    function loadTodos() {
      try {
        var parsed = JSON.parse(localStorage.getItem(TODO_KEY) || "[]");
        return Array.isArray(parsed) ? parsed : [];
      } catch (error) {
        return [];
      }
    }

    function saveTodos(todos) {
      try {
        localStorage.setItem(TODO_KEY, JSON.stringify(todos.slice(0, 20)));
      } catch (error) {}
    }

    function renderTodos() {
      list.replaceChildren();
      var todos = loadTodos();
      if (!todos.length) {
        var empty = document.createElement("li");
        empty.className = "cs-todo-empty";
        empty.textContent = "Nothing yet. Add your first task.";
        list.appendChild(empty);
        return;
      }
      todos.forEach(function (todo, index) {
        var item = document.createElement("li");
        item.className = "cs-todo-item" + (todo.done ? " is-done" : "");

        var check = document.createElement("input");
        check.type = "checkbox";
        check.checked = !!todo.done;
        check.setAttribute("aria-label", todo.text);
        check.addEventListener("change", function () {
          var current = loadTodos();
          if (!current[index]) return;
          current[index].done = check.checked;
          saveTodos(current);
          renderTodos();
        });

        var label = document.createElement("span");
        label.textContent = todo.text;

        var remove = document.createElement("button");
        remove.type = "button";
        remove.className = "cs-todo-remove";
        remove.setAttribute("aria-label", "Remove " + todo.text);
        remove.textContent = "×";
        remove.addEventListener("click", function () {
          var current = loadTodos();
          current.splice(index, 1);
          saveTodos(current);
          renderTodos();
        });

        item.append(check, label, remove);
        list.appendChild(item);
      });
    }

    form.addEventListener("submit", function (event) {
      event.preventDefault();
      var text = input.value.trim();
      if (!text) return;
      var todos = loadTodos();
      todos.push({ text: text.slice(0, 120), done: false });
      saveTodos(todos);
      input.value = "";
      renderTodos();
      input.focus();
    });

    renderTodos();
  }

  window.OSDashboard = {
    open: openDashboard,
    close: closeDashboard,
    toggle: toggleDashboard,
  };

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", start);
  else start();
})();
