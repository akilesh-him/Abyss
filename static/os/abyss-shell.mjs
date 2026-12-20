/* Abyss r6 shell: menu bar, dock and the unified control center.
   Wires into the existing window, launcher and preference modules instead of
   rebuilding them. */

(function () {
  "use strict";

  var body = document.body;
  var MOBILE = 900;
  var engineLabels = { fusion: "Fusion", v2: "Scramjet v2", v1: "Scramjet v1", ultraviolet: "Ultraviolet", dynamic: "Dynamic", aero: "Aero", holywisp: "HolyWisp", sherpa: "Sherpa", firefox: "Firefox", direct: "Direct" };
  /* Every way the browser can load a page, in one dropdown on the Fusion
     button. Firefox opens its own view; the rest switch the proxy engine. */
  var ENGINE_MENU = [
    { id: "fusion", label: "Fusion", note: "Automatic fallback" },
    { id: "v2", label: "Scramjet v2", note: "Main engine" },
    { id: "v1", label: "Scramjet v1", note: "Legacy Scramjet" },
    { id: "ultraviolet", label: "Ultraviolet", note: "Standard mode" },
    { id: "dynamic", label: "Dynamic", note: "Ultraviolet variant" },
    { id: "aero", label: "Aero", note: "Ultraviolet variant" },
    { id: "holywisp", label: "HolyWisp", note: "Ultraviolet variant" },
    { id: "sherpa", label: "Sherpa", note: "Lite mode" },
    { id: "direct", label: "Direct", note: "No proxy" },
    { id: "firefox", label: "Firefox", note: "Firefox view" }
  ];
  var VIEWS = {
    firefox: { href: "#firefox", viewId: "v-firefox", title: "Google Chrome", glyph: "public" },
    games: { href: "#games", viewId: "v-games", title: "Games", glyph: "sports_esports" },
    apps: { href: "#apps", viewId: "v-apps", title: "Web Apps", glyph: "layers" },
    movies: { href: "#movies", viewId: "v-movies", title: "Movies", glyph: "movie" },
    music: { href: "#music", viewId: "v-music", title: "Music", glyph: "music_note" },
    ai: { href: "#ai", viewId: "v-ai", title: "AI Studio", glyph: "auto_awesome" },
    chat: { href: "#chat", viewId: "v-chat", title: "Community", glyph: "forum" },
    settings: { href: "#settings", viewId: "v-settings", title: "Settings", glyph: "tune" },
    vms: { href: "#vms", viewId: "v-vms", title: "Cloud desktops", glyph: "desktop_windows" }
  };
  /* Dock icons and order from vivek9patel.github.io (Ubuntu 20.04 clone). */
  var DOCK = [
    { id: "chrome", label: "Google Chrome", icon: "os/icons/chrome.png", app: "chrome" },
    { id: "calc", label: "Calculator", icon: "os/icons/calc.png", app: "calculator" },
    { id: "files", label: "Files", icon: "os/icons/user-home.png", app: "files" },
    { id: "code", label: "Visual Studio Code", icon: "os/icons/vscode.png", app: "studio" },
    { id: "terminal", label: "Terminal", icon: "os/icons/bash.png", app: "terminal" },
    { id: "spotify", label: "Spotify", icon: "os/icons/spotify.png", view: "music" },
    { id: "settings", label: "Settings", icon: "os/icons/gnome-control-center.png", app: "personalize" },
    { id: "apps", label: "Show Applications", icon: "os/icons/view-app-grid-symbolic.svg", launcher: true }
  ];

  /* Desktop icons on the right, in the same style as vivek9patel.github.io. */
  var DESKTOP_ICONS = [
    { id: "chrome", label: "Chrome", icon: "os/icons/chrome.png", app: "chrome" },
    { id: "home", label: "Home", icon: "os/icons/user-home.png", app: "files" },
    { id: "trash", label: "Trash", icon: "os/icons/user-trash-full.png", trash: true },
    { id: "editor", label: "Text Editor", icon: "os/icons/gedit.png", app: "notepad" },
    { id: "github", label: "GitHub", icon: "os/icons/github.png", href: "https://github.com/akilesh-him/Tardigrade-FR" },
    { id: "ai", label: "Abyss AI", icon: "os/icons/abyss-ai.svg", view: "ai" }
  ];

  var menubar, tabsEl, systemEl, friendsEl, clockEl, clockLabel, dockEl, mobileBar, ccEl, ccTime, urlInput, newTabEl;
  var deskIconsEl;
  var topbar, topbarClock, topbarBattery, topbarNet;
  var pageStack = [];
  var pageIndex = -1;
  var stepping = false;
  var urlEditing = false;

  function $(id) { return document.getElementById(id); }

  function engineLabel() {
    try {
      var engine = window.SlipstreamProxy && window.SlipstreamProxy.getEngine ? window.SlipstreamProxy.getEngine() : "";
      return engineLabels[engine] || engine || "Hybrid";
    } catch (error) {
      return "Hybrid";
    }
  }

  function currentWindows() {
    var api = window.OSWindows;
    return api && typeof api.list === "function" ? api.list() : [];
  }

  function activeWindow() {
    var api = window.OSWindows;
    return api && typeof api.active === "function" ? api.active() : null;
  }

  function showDesktop() {
    currentWindows().forEach(function (win) { if (window.OSWindows) window.OSWindows.minimize(win.id); });
  }

  function openLauncher() {
    if (window.OSSpotlight && window.OSSpotlight.open) window.OSSpotlight.open();
  }

  function plusCount(count, word) {
    return count + " " + word + (count === 1 ? "" : "s");
  }

  function preseedGeometry() {
    try {
      var store = JSON.parse(localStorage.getItem("os_window_geometry_v2") || "{}") || {};
      if (!store.games) store.games = { left: 270, top: 120, width: 900, height: 660 };
      if (!store.apps) store.apps = { left: 244, top: 104, width: 620, height: 320 };
      localStorage.setItem("os_window_geometry_v2", JSON.stringify(store));
    } catch (error) {}
  }

  function closeWindows() {
    currentWindows().forEach(function (win) {
      if (window.OSWindows && window.OSWindows.close) window.OSWindows.close(win.id);
    });
  }

  function go(href) {
    if (window.innerWidth < MOBILE) {
      closeWindows();
      location.hash = href.slice(1);
      rememberPage();
      return;
    }
    var key = href.replace(/^#/, "");
    var spec = VIEWS[key];
    if (!spec) {
      location.hash = href.slice(1);
      rememberPage();
      return;
    }
    if (window.OSWindows) window.OSWindows.open(key, spec.title, spec.viewId);
    rememberPage();
  }

  /* ---------- address bar ---------- */

  function currentPageUrl() {
    var active = activeWindow();
    if (active) return tabUrl(active);
    var key = (location.hash || "").replace(/^#/, "");
    return tabUrl(key || "newtab");
  }

  /* The page stack behind the back and forward buttons. Every place the shell
     navigates to is recorded, so the buttons walk real pages, not just the hash. */
  function rememberPage() {
    if (stepping) return;
    var url = currentPageUrl();
    if (pageIndex >= 0 && pageStack[pageIndex] === url) {
      syncOmnibox();
      return;
    }
    pageStack = pageStack.slice(0, pageIndex + 1);
    pageStack.push(url);
    pageIndex = pageStack.length - 1;
    updateNavButtons();
    syncOmnibox();
  }

  function stepPage(delta) {
    var next = pageIndex + delta;
    if (next < 0 || next >= pageStack.length) return;
    pageIndex = next;
    stepping = true;
    try {
      openPage(pageStack[pageIndex]);
    } finally {
      stepping = false;
    }
    updateNavButtons();
    syncOmnibox();
  }

  function openPage(url) {
    var raw = String(url || "");
    if (/^https?:\/\//i.test(raw)) {
      openWeb(raw);
      return;
    }
    var key = raw.replace(/^abyss:\/\//, "");
    if (!key || key === "home" || key === "desktop" || key === "newtab") {
      newTab();
      return;
    }
    if (key.indexOf("app/") === 0) {
      openApp(key.slice(4));
      return;
    }
    if (currentWindows().some(function (win) { return win.id === key; }) && window.OSWindows) {
      window.OSWindows.focus(key);
      return;
    }
    if (VIEWS[key]) go(VIEWS[key].href);
  }

  function updateNavButtons() {
    var back = $("abyss-back");
    var forward = $("abyss-forward");
    if (back) back.disabled = pageIndex <= 0;
    if (forward) forward.disabled = pageIndex >= pageStack.length - 1;
  }

  /* Follow the active page unless the address is being edited. */
  function syncOmnibox() {
    if (!urlInput || urlEditing) return;
    urlInput.value = currentPageUrl();
  }

  function newTab() {
    closeControlCenter();
    showDesktop();
    if (location.hash !== "#home") location.hash = "home";
    renderTabs();
    rememberPage();
    var target = urlInput;
    if (target) target.focus();
    if (target === urlInput) urlInput.select();
  }

  function submitOmnibox(value) {
    urlEditing = false;
    var typed = String(value || "").trim();
    var key = typed
      .replace(/^abyss:\/\//i, "")
      .replace(/^\/+/, "")
      .replace(/\/+$/, "");
    if (!key || key === "home" || key === "desktop" || key === "newtab") return newTab();
    if (key.indexOf("app/") === 0) {
      openApp(key.slice(4));
      return;
    }
    if (VIEWS[key]) {
      go(VIEWS[key].href);
      return;
    }
    // Anything that is not an abyss:// page is a site or a search, proxied.
    if (!/^abyss:\/\//i.test(typed)) {
      var webUrl = webDestination(typed);
      if (webUrl) {
        openWeb(typed);
        return;
      }
    }
    if (urlInput) {
      urlInput.classList.add("is-invalid");
      urlInput.select();
      setTimeout(function () {
        urlInput.classList.remove("is-invalid");
        syncOmnibox();
      }, 700);
    }
  }

  function openApp(id, options) {
    if (window.OSApps && window.OSApps.open) window.OSApps.open(id, options);
    rememberPage();
  }

  function openHelp() {
    if (window.OSWindows && window.OSWindows.openCustom) {
      window.OSWindows.openCustom("app:help", "Help", null, function (host) {
        var box = document.createElement("div");
        box.className = "os-empty";
        box.textContent = "Ubuntu 20.04 Desktop — Abyss edition. Use Activities or Show Applications to open apps.";
        host.appendChild(box);
      });
    }
    rememberPage();
  }

  /* The shell has no trash can of its own yet, so the icon opens an empty-trash
     window instead of doing nothing. */
  function openTrash() {
    if (window.OSWindows && window.OSWindows.openCustom) {
      window.OSWindows.openCustom("app:trash", "Trash", null, function (host) {
        var empty = document.createElement("div");
        empty.className = "os-empty";
        empty.textContent = "Trash is empty.";
        host.appendChild(empty);
      });
    }
    rememberPage();
  }

  /* ---------- browser bar ---------- */

  function buildMenubar() {
    if (menubar) return;
    menubar = document.createElement("header");
    menubar.id = "abyss-menubar";
    menubar.setAttribute("role", "banner");
    menubar.innerHTML =
      '<div class="abyss-tabstrip">' +
        '<a class="abyss-brand" href="#home" aria-label="Abyss home"><i aria-hidden="true">A</i></a>' +
        '<nav class="abyss-tabs" id="abyss-tabs" aria-label="Open tabs"></nav>' +
        '<button class="abyss-newtab" id="abyss-newtab" type="button" title="New tab" aria-label="New tab">' +
          '<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" aria-hidden="true"><path d="M8 3.2v9.6M3.2 8h9.6"/></svg>' +
        "</button>" +
      "</div>" +
      '<div class="abyss-toolbar">' +
        '<div class="abyss-nav">' +
          '<button class="abyss-tool-btn" id="abyss-back" type="button" title="Back" aria-label="Back" disabled>' +
            '<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12.5 4.5 7 10l5.5 5.5"/></svg>' +
          "</button>" +
          '<button class="abyss-tool-btn" id="abyss-forward" type="button" title="Forward" aria-label="Forward" disabled>' +
            '<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M7.5 4.5 13 10l-5.5 5.5"/></svg>' +
          "</button>" +
          '<button class="abyss-tool-btn" id="abyss-reload" type="button" title="Reload" aria-label="Reload">' +
            '<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M16.2 10a6.2 6.2 0 1 1-1.9-4.4"/><path d="M16.2 3.6v3.2h-3.2"/></svg>' +
          "</button>" +
          '<button class="abyss-tool-btn" id="abyss-apps-btn" type="button" title="Apps (Ctrl K)" aria-label="Open applications">' +
            '<span class="msr" aria-hidden="true">apps</span>' +
          "</button>" +
        "</div>" +
        '<form class="abyss-omnibox" id="abyss-omnibox" role="search">' +
          '<span class="abyss-omnibox-icon" aria-hidden="true">' +
            '<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linejoin="round" aria-hidden="true"><path d="M8 1.8 13 4v4.1c0 3-2.2 4.9-5 6.1-2.8-1.2-5-3.1-5-6.1V4z"/></svg>' +
          "</span>" +
          '<input id="abyss-url" class="abyss-url" type="text" spellcheck="false" autocomplete="off" autocapitalize="off" aria-label="Address bar"/>' +
        "</form>" +
        '<div class="abyss-menu-right">' +
          '<span class="abyss-friends" id="abyss-friends" hidden></span>' +
          '<div class="abyss-system-wrap">' +
            '<button class="abyss-system" id="abyss-system" type="button" aria-haspopup="menu" aria-expanded="false" aria-controls="abyss-engine-menu"><i class="abyss-status-dot" aria-hidden="true"></i><b>Fusion</b><span>Engine ready</span><i class="abyss-system-caret" aria-hidden="true">▾</i></button>' +
            '<div class="abyss-engine-menu" id="abyss-engine-menu" role="menu" hidden></div>' +
          '</div>' +
          '<span class="abyss-bar-sep" aria-hidden="true"></span>' +
          '<button class="abyss-icon-btn" id="abyss-cc-btn" type="button" aria-label="Control Center" aria-expanded="false">' +
            '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" aria-hidden="true"><path d="M4 8h10M18 8h2M4 16h4M12 16h8"/><circle cx="16" cy="8" r="2"/><circle cx="10" cy="16" r="2"/></svg>' +
          "</button>" +
          '<button class="abyss-icon-btn" id="abyss-bell-btn" type="button" aria-label="Updates" aria-expanded="false">' +
            '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 16V10a6 6 0 1 1 12 0v6l2 2H4z"/><path d="M10 20a2 2 0 0 0 4 0"/></svg>' +
          "</button>" +
          '<span class="abyss-bar-sep" aria-hidden="true"></span>' +
          '<button class="abyss-clock" id="abyss-clock" type="button" aria-label="Open calendar and performance">' +
            '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></svg>' +
            '<span id="abyss-clock-label"></span>' +
          "</button>" +
        "</div>" +
      "</div>";
    body.appendChild(menubar);

    tabsEl = $("abyss-tabs");
    systemEl = $("abyss-system");
    buildEngineMenu();
    friendsEl = $("abyss-friends");
    clockEl = $("abyss-clock");
    clockLabel = $("abyss-clock-label");
    urlInput = $("abyss-url");

    $("abyss-apps-btn").addEventListener("click", openLauncher);
    $("abyss-newtab").addEventListener("click", newTab);
    var brand = menubar.querySelector(".abyss-brand");
    if (brand) {
      brand.addEventListener("click", function (event) {
        event.preventDefault();
        newTab();
      });
    }
    $("abyss-back").addEventListener("click", function () { stepPage(-1); });
    $("abyss-forward").addEventListener("click", function () { stepPage(1); });
    $("abyss-reload").addEventListener("click", function () { location.reload(); });
    $("abyss-omnibox").addEventListener("submit", function (event) {
      event.preventDefault();
      submitOmnibox(urlInput.value);
    });
    urlInput.addEventListener("focus", function () {
      urlEditing = true;
      urlInput.select();
    });
    urlInput.addEventListener("input", function () { urlEditing = true; });
    urlInput.addEventListener("blur", function () {
      urlEditing = false;
      syncOmnibox();
    });
    $("abyss-cc-btn").addEventListener("click", toggleControlCenter);
    $("abyss-bell-btn").addEventListener("click", openUpdates);
    clockEl.addEventListener("click", function (event) {
      event.stopPropagation();
      closeControlCenter();
      if (window.OSDashboard) window.OSDashboard.toggle();
    });
  }

  function tabUrl(key) {
    var id = String(key);
    if (id === WEB_ID) return web.url || "abyss://home";
    if (id === "home" || id === "desktop" || id === "newtab") return "abyss://newtab";
    return "abyss://" + id.replace(/^app:/, "app/").replace(/^missing:/, "missing/");
  }

  function tabGlyph(key) {
    if (key === WEB_ID) return "public";
    if (key === "home") return "home";
    if (key === "desktop") return "desktop_windows";
    if (key === "newtab") return "tab";
    if (VIEWS[key] && VIEWS[key].glyph) return VIEWS[key].glyph;
    var app = String(key).indexOf("app:") === 0 ? key.slice(4) : "";
    for (var i = 0; i < DOCK.length; i += 1) if (DOCK[i].app === app) return DOCK[i].glyph;
    return "web";
  }

  /* Tabs are named the way a browser names them: the page's own name (Games,
     New Tab, a site's title), never the raw link. */
  function tabLabel(key, fallback) {
    var id = String(key == null ? "" : key);
    if (id === WEB_ID) return web.title || webTitle(web.url) || "New Tab";
    if (id === "home" || id === "desktop" || id === "newtab") return "New Tab";
    if (VIEWS[id] && VIEWS[id].title) return VIEWS[id].title;
    if (fallback) return fallback;
    var app = id.indexOf("app:") === 0 ? id.slice(4) : id;
    for (var i = 0; i < DOCK.length; i += 1) if (DOCK[i].app === app) return DOCK[i].label;
    return id.replace(/^(app|missing):?/, "") || "Tab";
  }

  function tabHost(key) {
    if (key !== WEB_ID || !web.url) return "";
    try { return new URL(web.url).hostname; } catch (error) { return ""; }
  }

  /* A site tab wears the site's own favicon; every other tab keeps its glyph. */
  function tabIconMarkup(key) {
    var host = tabHost(key);
    if (!host) return '<span class="msr abyss-tab-glyph" aria-hidden="true">' + tabGlyph(key) + "</span>";
    return '<img class="abyss-tab-favicon" alt="" width="16" height="16" data-abyss-favicon="' +
      escapeAttr(tabGlyph(key)) + '" src="https://www.google.com/s2/favicons?sz=64&domain=' +
      encodeURIComponent(host.replace(/^www\./i, "")) + '">';
  }

  /* One browser-style tab: the page icon, the page name, and a close control
     the CSS only reveals while the pointer is over the tab. */
  function tabMarkup(key, label, active, closable) {
    var url = tabUrl(key);
    var name = tabLabel(key, label);
    var tooltip = name + " — " + url;
    return (
      '<div class="abyss-tab" data-active="' + String(active) + '">' +
        '<button class="abyss-tab-main" type="button" data-abyss-tab="' + escapeAttr(key) + '" title="' + escapeAttr(tooltip) + '">' +
          tabIconMarkup(key) +
          '<span class="abyss-tab-label">' + escapeHtml(name) + "</span>" +
        "</button>" +
        (closable
          ? '<button class="abyss-tab-close" type="button" data-abyss-tab-close="' + escapeAttr(key) + '" aria-label="Close ' + escapeAttr(name) + '" title="Close tab">' +
            '<svg viewBox="0 0 12 12" aria-hidden="true"><path d="M3 3l6 6M9 3l-6 6" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round"/></svg>' +
            "</button>"
          : "") +
      "</div>"
    );
  }

  function renderTabs() {
    if (!tabsEl) return;
    var windows = currentWindows();
    var active = activeWindow();
    var routeKey = (location.hash || "").replace(/^#/, "");
    var route = VIEWS[routeKey];
    var parts = [];
    windows.forEach(function (win) {
      parts.push(tabMarkup(win.id, win.title, win.id === active, true));
    });
    if (route && (!windows.length || !active)) parts.push(tabMarkup(routeKey, route.title, !active, true));
    // With nothing in front the browser shows a new tab, the way Chrome does.
    if (!active && !route) parts.push(tabMarkup("newtab", "New tab", true, false));
    if (!parts.length) parts.push(tabMarkup(active || "newtab", "New tab", true, false));
    tabsEl.innerHTML = parts.join("");
    wireFavicons();
    compactTabs();
    revealActiveTab();
    syncOmnibox();
    syncNewTabPage();
  }

  /* A favicon that cannot load (offline, blocked host) leaves the glyph behind
     so a tab is never blank. */
  function wireFavicons() {
    if (!tabsEl) return;
    Array.prototype.forEach.call(tabsEl.querySelectorAll("img.abyss-tab-favicon"), function (img) {
      function fallback() {
        if (!img.parentNode) return;
        var glyph = document.createElement("span");
        glyph.className = "msr abyss-tab-glyph";
        glyph.setAttribute("aria-hidden", "true");
        glyph.textContent = img.getAttribute("data-abyss-favicon") || "public";
        img.parentNode.replaceChild(glyph, img);
      }
      img.addEventListener("error", fallback);
      if (img.complete && !img.naturalWidth) fallback();
    });
  }

  /* With a lot of pages open the tabs get narrow; drop the name to just the
     icon there, the way a browser collapses to favicons. */
  function compactTabs() {
    if (!tabsEl) return;
    var tabs = Array.prototype.slice.call(tabsEl.querySelectorAll(".abyss-tab"));
    // Measure every tab before any of them changes size: a name only gives way
    // to the bare icon once the tab is squeezed near its 44px minimum, and a
    // long name just ellipsises in a comfortably sized tab.
    var narrow = tabs.map(function (tab) {
      var width = tab.getBoundingClientRect().width;
      // A zero width means the strip is hidden (phone layout), not a tiny tab.
      return width > 0 && width < 64;
    });
    tabs.forEach(function (tab, index) { tab.classList.toggle("is-compact", narrow[index]); });
  }

  /* With more tabs than the strip can show, the current page's tab is scrolled
     into view instead of sitting clipped past the edge. */
  function revealActiveTab() {
    if (!tabsEl) return;
    var tab = tabsEl.querySelector('.abyss-tab[data-active="true"]');
    if (!tab || tabsEl.scrollWidth <= tabsEl.clientWidth) return;
    var strip = tabsEl.getBoundingClientRect();
    var box = tab.getBoundingClientRect();
    if (box.left < strip.left) tabsEl.scrollLeft -= strip.left - box.left;
    else if (box.right > strip.right) tabsEl.scrollLeft += box.right - strip.right;
  }

  function currentEngineId() {
    try {
      return window.SlipstreamProxy && window.SlipstreamProxy.getEngine
        ? window.SlipstreamProxy.getEngine()
        : "fusion";
    } catch (error) {
      return "fusion";
    }
  }

  function renderEngineMenu() {
    var menu = $("abyss-engine-menu");
    if (!menu) return;
    var active = currentEngineId();
    menu.innerHTML = ENGINE_MENU.map(function (item) {
      var isOn = item.id === active;
      return '<button class="abyss-engine-item" type="button" role="menuitemradio" aria-checked="' + isOn + '" data-engine="' + item.id + '">' +
        '<span class="abyss-engine-check" aria-hidden="true">' + (isOn ? "✓" : "") + '</span>' +
        '<span class="abyss-engine-copy"><b>' + escapeHtml(item.label) + '</b><small>' + escapeHtml(item.note) + '</small></span>' +
      '</button>';
    }).join("");
  }

  function closeEngineMenu() {
    var menu = $("abyss-engine-menu");
    if (!menu || menu.hidden) return;
    menu.hidden = true;
    if (systemEl) systemEl.setAttribute("aria-expanded", "false");
  }

  function toggleEngineMenu() {
    var menu = $("abyss-engine-menu");
    if (!menu) return;
    if (!menu.hidden) {
      closeEngineMenu();
      return;
    }
    renderEngineMenu();
    menu.hidden = false;
    if (systemEl) systemEl.setAttribute("aria-expanded", "true");
  }

  function chooseEngine(id) {
    closeEngineMenu();
    if (id === "firefox") {
      location.hash = "firefox";
      return;
    }
    try {
      if (window.SlipstreamProxy && window.SlipstreamProxy.setEngine) {
        window.SlipstreamProxy.setEngine(id);
      }
    } catch (error) {
      if (window.UBGUI && window.UBGUI.toast) window.UBGUI.toast(error.message || "Could not switch engine.");
      return;
    }
    try { localStorage.setItem("abyss_proxy_engine", id); } catch (error) {}
    renderSystem();
    if (typeof web !== "undefined" && web.url && web.frame) {
      web.client = null;
      navigateWeb(web.url, web.generation);
    }
  }

  function buildEngineMenu() {
    var menu = $("abyss-engine-menu");
    if (!menu || !systemEl) return;
    renderEngineMenu();
    systemEl.addEventListener("click", function (event) {
      event.stopPropagation();
      toggleEngineMenu();
    });
    menu.addEventListener("click", function (event) {
      var item = event.target.closest("[data-engine]");
      if (!item) return;
      event.stopPropagation();
      chooseEngine(item.getAttribute("data-engine"));
    });
    document.addEventListener("click", closeEngineMenu);
    document.addEventListener("keydown", function (event) {
      if (event.key === "Escape") closeEngineMenu();
    });
    window.addEventListener("slipstream-engine-changed", renderSystem);
  }

  function renderSystem() {
    if (!systemEl) return;
    var windows = currentWindows();
    systemEl.innerHTML = "<i class=\"abyss-status-dot\" aria-hidden=\"true\"></i><b>" + escapeHtml(engineLabel()) + "</b><span>" +
      (windows.length ? plusCount(windows.length, "window") : "Engine ready") + "</span><i class=\"abyss-system-caret\" aria-hidden=\"true\">▾</i>";
    renderEngineMenu();
    renderTabs();
  }

  function escapeHtml(value) {
    return String(value == null ? "" : value).replace(/[&<>"']/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
    });
  }

  function escapeAttr(value) {
    return escapeHtml(value).replace(/"/g, "&quot;");
  }

  function paintClock() {
    var now = new Date();
    var months = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
    var days = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
    var hours = now.getHours();
    var hour12 = hours % 12 || 12;
    var ampm = hours < 12 ? "AM" : "PM";
    var mm = String(now.getMinutes()).padStart(2, "0");
    // Same panel clock as vivek9patel.github.io: "Tue Dec 15 9:55 PM".
    var text = days[now.getDay()] + " " + months[now.getMonth()] + " " + now.getDate() + " " + hour12 + ":" + mm + " " + ampm;
    if (clockLabel) clockLabel.textContent = text;
    if (topbarClock) topbarClock.textContent = text;
    if (topbarBattery) topbarBattery.textContent = batteryLevel == null ? "" : batteryLevel + "%";
    if (topbarNet) topbarNet.setAttribute("data-online", String(navigator.onLine));
    var mobileClock = $("abyss-mobile-clock");
    if (mobileClock) mobileClock.textContent = now.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
    if (ccTime) ccTime.textContent = now.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
    var mobileBattery = $("abyss-mobile-battery");
    if (mobileBattery && batteryLevel != null) mobileBattery.textContent = batteryLevel + "%";
    var lockTime = $("os-lock-time");
    if (lockTime) lockTime.textContent = now.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
    var lockDate = $("os-lock-date");
    if (lockDate) lockDate.textContent = now.toLocaleDateString([], { weekday: "long", month: "long", day: "numeric" });
  }

  function paintFriends() {
    if (!friendsEl) return;
    var source = $("home-online-count");
    if (!source) return;
    var text = (source.textContent || "").trim();
    var match = text.match(/^([\d,]+)/);
    if (!match || /unavailable|Connecting/i.test(text)) {
      friendsEl.hidden = true;
      return;
    }
    friendsEl.hidden = false;
    friendsEl.textContent = match[1] + (match[1] === "1" ? " friend online" : " friends online");
  }

  function watchFriends() {
    var source = $("home-online-count");
    if (!source) return setTimeout(watchFriends, 600);
    paintFriends();
    new MutationObserver(paintFriends).observe(source, { childList: true, characterData: true, subtree: true });
  }

  /* ---------- Ubuntu top bar ----------
     The GNOME panel above the browser bar: Activities on the left, the clock in
     the middle, and the system indicators on the right. */

  function buildTopBar() {
    if (topbar) return;
    topbar = document.createElement("header");
    topbar.id = "abyss-topbar";
    topbar.setAttribute("role", "banner");
    topbar.innerHTML =
      '<button class="abyss-top-act" id="abyss-activities" type="button">Activities</button>' +
      '<span class="abyss-top-appmenu" id="abyss-top-appmenu" hidden></span>' +
      '<button class="abyss-top-clock" id="abyss-top-clock" type="button" aria-label="Date and time"></button>' +
      '<div class="abyss-top-status">' +
        '<span class="abyss-top-icon abyss-top-net" id="abyss-top-net" aria-label="Network" role="img">' +
          '<img src="os/icons/network-wireless-signal-good-symbolic.svg" alt="" aria-hidden="true"/>' +
        "</span>" +
        '<span class="abyss-top-icon abyss-top-vol" aria-hidden="true">' +
          '<img src="os/icons/audio-volume-medium-symbolic.svg" alt=""/>' +
        "</span>" +
        '<span class="abyss-top-icon abyss-top-batt" id="abyss-top-batt" aria-label="Battery" role="img">' +
          '<img src="os/icons/battery-good-symbolic.svg" alt=""/>' +
          '<b id="abyss-top-batt-label"></b>' +
        "</span>" +
        '<button class="abyss-top-menu" id="abyss-top-menu" type="button" aria-label="System menu" aria-expanded="false">' +
          '<span class="abyss-top-arrow" aria-hidden="true"></span>' +
        "</button>" +
      "</div>";
    body.appendChild(topbar);

    topbarClock = $("abyss-top-clock");
    topbarBattery = $("abyss-top-batt-label");
    topbarNet = $("abyss-top-net");
    $("abyss-activities").addEventListener("click", openLauncher);
    topbarClock.addEventListener("click", toggleControlCenter);
    $("abyss-top-menu").addEventListener("click", function () {
      toggleControlCenter();
      this.setAttribute("aria-expanded", String(!ccEl || !ccEl.hidden));
    });
    paintClock();
  }

  /* ---------- desktop icons ----------
     The right-hand column of Trash and the home folders, the way Ubuntu puts
     them on a bare desktop. */

  function buildDesktopIcons() {
    if (deskIconsEl) return;
    deskIconsEl = document.createElement("div");
    deskIconsEl.id = "abyss-desktop-icons";
    deskIconsEl.setAttribute("aria-label", "Desktop shortcuts");
    deskIconsEl.innerHTML = DESKTOP_ICONS.map(function (item) {
      var glyph = item.icon
        ? '<img class="abyss-desk-img" src="' + escapeAttr(item.icon) + '" alt="" draggable="false"/>'
        : '<span class="msr">' + item.glyph + "</span>";
      return '<button class="abyss-desk-icon" type="button" data-desk="' + item.id + '" title="' + escapeAttr(item.label) + '">' +
        '<i aria-hidden="true">' + glyph + "</i>" +
        '<span class="abyss-desk-label">' + escapeHtml(item.label) + "</span>" +
      "</button>";
    }).join("");
    body.appendChild(deskIconsEl);
    deskIconsEl.addEventListener("click", function (event) {
      var button = event.target.closest("[data-desk]");
      if (!button) return;
      var id = button.getAttribute("data-desk");
      var item = null;
      for (var i = 0; i < DESKTOP_ICONS.length; i += 1) if (DESKTOP_ICONS[i].id === id) item = DESKTOP_ICONS[i];
      if (!item) return;
      if (item.href) { window.open(item.href, "_blank", "noopener"); return; }
      if (item.trash) return openTrash();
      if (item.help) return openHelp();
      if (item.app) return openApp(item.app, item.path ? { path: item.path } : undefined);
      if (item.view) return go(VIEWS[item.view].href);
    });
  }

  /* ---------- dock ---------- */

  function buildDock() {
    if (dockEl) return;
    dockEl = document.createElement("nav");
    dockEl.id = "abyss-dock";
    dockEl.setAttribute("aria-label", "Dock");
    dockEl.innerHTML = DOCK.map(function (item) {
      if (item.divider) return '<span class="abyss-dock-sep" aria-hidden="true"></span>';
      var glyph = item.icon
        ? '<img class="abyss-dock-icon" src="' + escapeAttr(item.icon) + '" alt="" draggable="false"/>'
        : '<span class="msr" aria-hidden="true">' + item.glyph + "</span>";
      return '<button class="abyss-dock-app" type="button" data-dock="' + item.id + '" aria-label="' + escapeAttr(item.label) + '" title="' + escapeAttr(item.label) + '">' +
        glyph + "</button>";
    }).join("");
    body.appendChild(dockEl);

    dockEl.addEventListener("click", function (event) {
      var button = event.target.closest("[data-dock]");
      if (!button) return;
      var id = button.getAttribute("data-dock");
      var item = null;
      for (var i = 0; i < DOCK.length; i += 1) if (DOCK[i].id === id) item = DOCK[i];
      if (!item) return;
      if (item.launcher) return openLauncher();
      if (item.help) return openHelp();
      if (item.app) return openApp(item.app);
      if (item.view) return go(VIEWS[item.view].href);
    });
    syncDock();
  }

  function syncDock() {
    if (!dockEl) return;
    var windows = currentWindows();
    var active = activeWindow();
    var running = {};
    windows.forEach(function (win) { running[win.id] = true; });
    dockEl.querySelectorAll("[data-dock]").forEach(function (button) {
      var id = button.getAttribute("data-dock");
      var spec = null;
      for (var i = 0; i < DOCK.length; i += 1) if (DOCK[i].id === id) spec = DOCK[i];
      if (!spec) return;
      var winId = spec.view || (spec.app ? "app:" + spec.app : "");
      var isRunning = !!running[winId];
      button.setAttribute("data-active", String(!!active && active === winId));
      button.setAttribute("data-running", String(isRunning));
    });
    // Ubuntu 20.04 shows the focused app's name next to Activities in the panel.
    var appMenu = $("abyss-top-appmenu");
    if (appMenu) {
      var activeEntry = null;
      windows.forEach(function (win) { if (win.id === active) activeEntry = win; });
      if (activeEntry && activeEntry.title) {
        appMenu.textContent = activeEntry.title + " ▾";
        appMenu.hidden = false;
      } else {
        appMenu.hidden = true;
      }
    }
  }

  /* ---------- shared bits ---------- */

  function watchWindows() {
    document.addEventListener("oswindowschange", function () {
      renderSystem();
      syncDock();
      markPageWindows();
      renderTabs();
      requestAnimationFrame(syncNewTabPage);
      if (ccEl && !ccEl.hidden) paintStatus();
    });
    window.addEventListener("hashchange", function () {
      renderTabs();
      syncDock();
      rememberPage();
    });
    window.addEventListener("ubglayout", renderSystem);
    window.addEventListener("ubgwallpaper", syncWallpapers);
  }

  function openUpdates(event) {
    // The What's new panel closes itself on any outside click, and this click
    // is one: keep it out of the document before opening the panel.
    if (event && event.stopPropagation) event.stopPropagation();
    var toggle = $("whats-new-toggle");
    var panel = $("whats-new-panel");
    if (!toggle || !panel) return;
    if (panel.hidden) toggle.click();
    var button = $("abyss-bell-btn");
    if (button) button.setAttribute("aria-expanded", String(!panel.hidden));
  }

  function watchLauncher() {
    var el = $("os-spotlight");
    if (!el) return setTimeout(watchLauncher, 400);
    body.classList.toggle("abyss-launcher-open", !el.hidden);
    new MutationObserver(function () {
      body.classList.toggle("abyss-launcher-open", !el.hidden);
    }).observe(el, { attributes: true, attributeFilter: ["hidden"] });
  }

  /* ---------- control center ---------- */

  var batteryLevel = null;
  var batteryManager = null;
  var brightnessInput, volumeInput, brightnessOut, volumeOut, wallpaperName, toggleCount;

  function readStored(key, fallback) {
    try {
      var value = parseInt(localStorage.getItem(key), 10);
      if (Number.isFinite(value)) return value;
    } catch (error) {}
    return fallback;
  }

  function fillTrack(input) {
    var min = Number(input.min || 0);
    var max = Number(input.max || 100);
    var percent = ((Number(input.value) - min) / (max - min)) * 100;
    input.style.setProperty("--abyss-fill", percent + "%");
  }

  function mirror(targetId, value) {
    var input = $(targetId);
    if (!input) return;
    input.value = String(value);
    input.dispatchEvent(new Event("input", { bubbles: true }));
  }

  function buildControlCenter() {
    if (ccEl) return;
    ccEl = document.createElement("section");
    ccEl.id = "abyss-control-center";
    ccEl.hidden = true;
    ccEl.setAttribute("aria-label", "Control Center");
    ccEl.innerHTML =
      '<div class="abyss-cc-head"><b>Control Center</b><span id="abyss-cc-time"></span></div>' +
      '<label class="abyss-cc-slider">' +
        '<span class="abyss-cc-slider-head"><span>Brightness</span><output id="abyss-brightness-out">100%</output></span>' +
        '<input id="abyss-brightness" type="range" min="30" max="100" step="1" value="100" aria-label="Screen brightness"/>' +
      "</label>" +
      '<label class="abyss-cc-slider">' +
        '<span class="abyss-cc-slider-head"><span>Volume</span><output id="abyss-volume-out">100%</output></span>' +
        '<input id="abyss-volume" type="range" min="0" max="100" step="1" value="100" aria-label="Media volume"/>' +
      "</label>" +
      '<div class="abyss-cc-toggle-head"><span>Quick toggles</span><span id="abyss-toggle-count"></span></div>' +
      '<div class="abyss-cc-toggles" id="abyss-cc-toggles"></div>' +
      '<div class="abyss-cc-wallpaper">' +
        '<div class="abyss-cc-wallpaper-head"><span>Wallpaper</span><span id="abyss-wallpaper-name"></span></div>' +
        '<div class="abyss-cc-swatches" id="abyss-cc-swatches"></div>' +
      "</div>" +
      '<div class="abyss-cc-status" id="abyss-cc-status"></div>';
    body.appendChild(ccEl);

    ccTime = $("abyss-cc-time");
    brightnessInput = $("abyss-brightness");
    volumeInput = $("abyss-volume");
    brightnessOut = $("abyss-brightness-out");
    volumeOut = $("abyss-volume-out");
    wallpaperName = $("abyss-wallpaper-name");
    toggleCount = $("abyss-toggle-count");

    brightnessInput.value = String(readStored("abyss_desktop_brightness", 100));
    volumeInput.value = String(readStored("abyss_desktop_volume", 100));
    brightnessOut.textContent = brightnessInput.value + "%";
    volumeOut.textContent = volumeInput.value + "%";
    fillTrack(brightnessInput);
    fillTrack(volumeInput);

    brightnessInput.addEventListener("input", function () {
      brightnessOut.textContent = brightnessInput.value + "%";
      fillTrack(brightnessInput);
      mirror("cs-brightness", brightnessInput.value);
    });
    volumeInput.addEventListener("input", function () {
      volumeOut.textContent = volumeInput.value + "%";
      fillTrack(volumeInput);
      mirror("cs-volume", volumeInput.value);
    });

    mountToggles();
    mountWallpapers();
    paintStatus();
    watchBattery();

    document.addEventListener("click", function (event) {
      if (ccEl.hidden) return;
      if (event.target.closest("#abyss-control-center, #abyss-cc-btn")) return;
      closeControlCenter();
    });
    document.addEventListener("keydown", function (event) {
      if (event.key !== "Escape" || ccEl.hidden) return;
      closeControlCenter();
    });
    window.addEventListener("resize", function () {
      if (!ccEl.hidden && window.innerWidth < MOBILE) closeControlCenter();
    });
  }

  function mountToggles() {
    var host = $("abyss-cc-toggles");
    var quick = $("abyss-quick");
    if (!host || !quick) return;
    host.appendChild(quick);
    quick.classList.add("abyss-cc-quick");
    var observer = new MutationObserver(countToggles);
    quick.querySelectorAll("[aria-checked]").forEach(function (button) {
      observer.observe(button, { attributes: true, attributeFilter: ["aria-checked"] });
    });
    countToggles();
  }

  function countToggles() {
    var quick = $("abyss-quick");
    if (!quick || !toggleCount) return;
    var on = 0;
    quick.querySelectorAll("[aria-checked]").forEach(function (button) {
      if (button.getAttribute("aria-checked") === "true") on += 1;
    });
    toggleCount.textContent = on + " on";
  }

  /* The picker offers the site's own wallpapers (the photos and the motion
     loops) through UBG, so the shell and Personalization always agree. */
  function wallpaperCatalog() {
    var api = window.UBG;
    return api && api.wallpapers ? api.wallpapers : {};
  }

  function currentWallpaperKey() {
    var catalog = wallpaperCatalog();
    var api = window.UBG;
    var chosen = api && api.settings ? api.settings.wallpaper : null;
    if (chosen && catalog[chosen]) return chosen;
    try {
      var stored = localStorage.getItem("abyss_wallpaper");
      if (stored && catalog[stored]) return stored;
    } catch (error) {}
    if (catalog["ubuntu-yaru"]) return "ubuntu-yaru";
    if (catalog["anime-gojo"]) return "anime-gojo";
    var keys = Object.keys(catalog);
    return keys.length ? keys[0] : "";
  }

  function mountWallpapers() {
    var host = $("abyss-cc-swatches");
    if (!host) return;
    var catalog = wallpaperCatalog();
    host.innerHTML = Object.keys(catalog).map(function (key) {
      var name = catalog[key].name || key;
      return '<button class="abyss-cc-swatch" type="button" data-wallpaper="' + escapeAttr(key) + '" title="' + escapeAttr(name) + '" aria-label="Use the ' + escapeAttr(name) + ' wallpaper" aria-pressed="false"></button>';
    }).join("");
    applyWallpaper(currentWallpaperKey());
    host.addEventListener("click", function (event) {
      var button = event.target.closest("[data-wallpaper]");
      if (!button) return;
      applyWallpaper(button.getAttribute("data-wallpaper"));
    });
  }

  function syncWallpapers() {
    var host = $("abyss-cc-swatches");
    if (!host) return;
    var catalog = wallpaperCatalog();
    var current = currentWallpaperKey();
    host.querySelectorAll("[data-wallpaper]").forEach(function (button) {
      button.setAttribute("aria-pressed", String(button.getAttribute("data-wallpaper") === current));
    });
    if (wallpaperName) wallpaperName.textContent = catalog[current] ? catalog[current].name || current : "";
  }

  function applyWallpaper(key) {
    var catalog = wallpaperCatalog();
    if (!catalog[key]) return;
    var api = window.UBG;
    if (api && typeof api.setWallpaper === "function") api.setWallpaper(key);
    try { localStorage.setItem("abyss_wallpaper", key); } catch (error) {}
    syncWallpapers();
  }

  function paintStatus() {
    var host = $("abyss-cc-status");
    if (!host) return;
    var online = navigator.onLine;
    var battery = batteryLevel == null ? "" : batteryLevel + "%";
    host.innerHTML =
      '<span class="' + (online ? "is-online" : "") + '">' +
        '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true"><path d="M2 8.5a14 14 0 0 1 20 0M5 12a9.5 9.5 0 0 1 14 0M8.5 15.5a5 5 0 0 1 7 0"/><circle cx="12" cy="19" r="1"/></svg>' +
        (online ? "Online" : "Offline") +
      "</span>" +
      (battery ? '<span><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true"><rect x="2" y="8" width="17" height="9" rx="2.5"/><path d="M22 11v3"/></svg>' + battery + "</span>" : "") +
      "<b>" + escapeHtml(engineLabel()) + " · ready</b>";
  }

  function watchBattery() {
    if (batteryManager || !navigator.getBattery) return;
    navigator.getBattery().then(function (manager) {
      batteryManager = manager;
      batteryLevel = Math.round((manager.level || 0) * 100);
      paintStatus();
      paintClock();
      manager.addEventListener("levelchange", function () {
        batteryLevel = Math.round((manager.level || 0) * 100);
        paintStatus();
        paintClock();
      });
    }).catch(function () {});
  }

  function openControlCenter() {
    if (!ccEl) buildControlCenter();
    if (!ccEl) return;
    var drawer = $("cs-dashboard");
    if (drawer) drawer.setAttribute("data-cs-open", "false");
    if (window.OSDashboard && window.OSDashboard.close) window.OSDashboard.close();
    brightnessInput.value = String(readStored("abyss_desktop_brightness", brightnessInput.value));
    volumeInput.value = String(readStored("abyss_desktop_volume", volumeInput.value));
    brightnessOut.textContent = brightnessInput.value + "%";
    volumeOut.textContent = volumeInput.value + "%";
    fillTrack(brightnessInput);
    fillTrack(volumeInput);
    ccEl.hidden = false;
    var btn = $("abyss-cc-btn");
    if (btn) btn.setAttribute("aria-expanded", "true");
    paintStatus();
    paintClock();
    countToggles();
  }

  function closeControlCenter() {
    if (!ccEl) return;
    ccEl.hidden = true;
    var btn = $("abyss-cc-btn");
    if (btn) btn.setAttribute("aria-expanded", "false");
  }

  function toggleControlCenter() {
    if (!ccEl) buildControlCenter();
    if (ccEl.hidden) openControlCenter();
    else closeControlCenter();
  }

  /* ---------- mobile bar ---------- */

  function buildMobileBar() {
    if (mobileBar) return;
    mobileBar = document.createElement("header");
    mobileBar.id = "abyss-mobilebar";
    mobileBar.innerHTML =
      '<button class="abyss-mobile-brand" type="button" aria-label="Abyss home"><i aria-hidden="true">A</i><span>Abyss</span></button>' +
      '<div class="abyss-mobile-status">' +
        '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true"><path d="M2 8.5a14 14 0 0 1 20 0M5 12a9.5 9.5 0 0 1 14 0M8.5 15.5a5 5 0 0 1 7 0"/><circle cx="12" cy="19" r="1"/></svg>' +
        '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true"><rect x="2" y="8" width="17" height="9" rx="2.5"/><path d="M22 11v3"/></svg>' +
        '<span id="abyss-mobile-battery">86%</span>' +
        '<span id="abyss-mobile-clock"></span>' +
      "</div>";
    body.appendChild(mobileBar);
    mobileBar.querySelector(".abyss-mobile-brand").addEventListener("click", function () {
      closeWindows();
      location.hash = "home";
    });
  }

  /* ---------- new tab page ---------- */

  /* The desktop between the panel and the dock is the new tab page. It is bare
     wallpaper on purpose: the search field and the Abyss launcher live in the
     browser bar at the top of the screen, so nothing covers the desktop. */
  function buildNewTabPage() {
    if (newTabEl) return;
    newTabEl = document.createElement("section");
    newTabEl.id = "abyss-newtab-page";
    newTabEl.setAttribute("aria-label", "Desktop");
    newTabEl.hidden = true;
    body.appendChild(newTabEl);
  }

  /* Windows that hold a site view become the page of the tab: full width under
     the toolbar instead of a floating card. App windows stay floating. */
  function markPageWindows() {
    var api = window.OSWindows;
    if (!api || typeof api.windows !== "function") return;
    var map = api.windows();
    var webOpen = false;
    Object.keys(map).forEach(function (id) {
      var win = map[id];
      if (id === WEB_ID) webOpen = true;
      if (win && win.element) win.element.classList.toggle("abyss-page", !!win.viewId || id === WEB_ID);
    });
    if (!webOpen && web.frame) resetWeb();
  }

  function syncNewTabPage() {
    if (!newTabEl) return;
    var routeKey = (location.hash || "").replace(/^#/, "");
    var open = currentWindows().filter(function (win) { return !win.minimized; });
    var visible = !open.length && (!routeKey || routeKey === "home");
    newTabEl.hidden = !visible;
    body.classList.toggle("abyss-home", visible);
  }

  /* ---------- the web page ----------
     The shell is the browser. A site opened from the home page, a tile or the
     address bar loads through the Slipstream proxy inside its own page tab; the
     shell chrome (tabs, address bar, back/forward) drives that one page. */

  var WEB_ID = "web";
  var web = { frame: null, client: null, handle: null, status: null, url: "", title: "", generation: 0 };

  function webDestination(value) {
    var query = String(value == null ? "" : value).trim();
    if (!query) return "";
    if (/^https?:\/\//i.test(query)) {
      try { return new URL(query).href; } catch (error) { return ""; }
    }
    if (/^[\w-]+(?:\.[\w-]+)+(?::\d+)?(?:[/?#].*)?$/.test(query)) return "https://" + query;
    if (/^localhost(?::\d+)?(?:[/?#].*)?$/i.test(query)) return "http://" + query;
    return "https://www.google.com/search?q=" + encodeURIComponent(query);
  }

  /* "www.stackoverflow.com" reads as "Stackoverflow", "bbc.co.uk" as "BBC", so
     a site tab shows the site's name instead of its address. */
  function hostLabel(hostname) {
    var parts = String(hostname || "").toLowerCase().replace(/^www\./, "").split(".").filter(Boolean);
    while (parts.length > 3) parts.shift();
    var name = parts.length >= 3 && /^(co|com|org|net|gov|edu|ac|or|ne)$/.test(parts[parts.length - 2])
      ? parts[0]
      : parts.length > 1 ? parts[parts.length - 2] : parts[0];
    name = String(name || "").replace(/[-_]+/g, " ").trim();
    if (!name) return "Web";
    name = name.length <= 3 ? name.toUpperCase() : name.charAt(0).toUpperCase() + name.slice(1);
    return name.length > 24 ? name.slice(0, 23) + "…" : name;
  }

  function webTitle(url) {
    var raw = String(url || "");
    if (!raw) return "New Tab";
    try {
      var parsed = new URL(raw);
      if (/(^|\.)google\.[a-z.]+$/i.test(parsed.hostname) && parsed.pathname === "/search") {
        var query = parsed.searchParams.get("q");
        if (query) return query.length > 48 ? query.slice(0, 47) + "…" : query;
      }
      return hostLabel(parsed.hostname);
    } catch (error) {
      return raw.length > 48 ? raw.slice(0, 47) + "…" : raw;
    }
  }

  /* The proxy renders the page on this origin, so when its document is readable
     the tab takes the real page title ("Google", "GitHub"); the host label is
     the fallback for engines that keep the frame opaque. */
  function probeWebTitle(token, attempt) {
    if (token !== web.generation || !web.frame) return;
    var title = "";
    try {
      var doc = web.frame.contentDocument;
      if (doc && doc.title) title = String(doc.title).replace(/\s+/g, " ").trim();
    } catch (error) { title = ""; }
    if (title) {
      if (title !== web.title) {
        web.title = title;
        paintWeb();
      }
      return;
    }
    if ((attempt || 0) < 4) {
      setTimeout(function () { probeWebTitle(token, (attempt || 0) + 1); }, 700 * ((attempt || 0) + 1));
    }
  }

  function openWeb(value) {
    var url = webDestination(value);
    var proxy = window.SlipstreamProxy;
    if (!url || !proxy || typeof proxy.createFrame !== "function") return;
    var existing = web.frame && document.body.contains(web.frame) && web.handle;
    web.url = url;
    web.title = webTitle(url);
    if (existing) {
      if (window.OSWindows) window.OSWindows.focus(WEB_ID);
      navigateWeb(url);
    } else {
      buildWebTab(url);
    }
    rememberPage();
  }

  function buildWebTab(url) {
    if (!window.OSWindows || typeof window.OSWindows.openCustom !== "function") return;
    web.generation += 1;
    web.client = null;
    web.handle = null;
    web.frame = document.createElement("iframe");
    web.frame.className = "abyss-web-frame";
    web.frame.title = web.title;
    web.frame.setAttribute("allow", "fullscreen; autoplay; clipboard-write; encrypted-media");
    web.status = document.createElement("p");
    web.status.className = "abyss-web-status";
    web.status.setAttribute("role", "status");
    web.status.textContent = "Connecting to " + url.replace(/^https?:\/\//i, "") + "…";
    var win = window.OSWindows.openCustom(WEB_ID, web.title, null, function (body, api) {
      web.handle = api;
      body.classList.add("abyss-web-body");
      body.appendChild(web.frame);
      body.appendChild(web.status);
    });
    if (win && win.element) win.element.classList.add("abyss-page");
    renderTabs();
    syncOmnibox();
    navigateWeb(url, web.generation);
  }

  function navigateWeb(url, generation) {
    var token = generation == null ? web.generation : generation;
    if (!web.client) {
      window.SlipstreamProxy.createFrame(web.frame, url)
        .then(function (client) {
          if (token !== web.generation) return;
          web.client = client;
          client.addEventListener("urlchange", function (event) {
            if (token !== web.generation || !event || !event.url) return;
            web.url = String(event.url);
            web.title = webTitle(web.url);
            paintWeb();
            probeWebTitle(token, 0);
          });
          if (web.status) web.status.hidden = true;
          client.go(url);
          probeWebTitle(token, 0);
        })
        .catch(function (error) {
          if (token !== web.generation) return;
          if (web.status) {
            web.status.hidden = false;
            web.status.textContent = "This page could not be opened through the proxy. " +
              (error && error.message ? error.message : "");
          }
        });
      return;
    }
    try {
      web.client.go(url);
      probeWebTitle(token, 0);
    } catch (error) {
      if (web.status) {
        web.status.hidden = false;
        web.status.textContent = String(error && error.message ? error.message : error);
      }
    }
    paintWeb();
  }

  function paintWeb() {
    if (web.handle) web.handle.setTitle(web.title || "Web page");
    if (web.frame) web.frame.title = web.title || "Web page";
    renderTabs();
    syncOmnibox();
  }

  function resetWeb() {
    web.generation += 1;
    web.frame = null;
    web.client = null;
    web.handle = null;
    web.status = null;
    web.url = "";
    web.title = "";
  }

  /* ---------- tab wiring ---------- */

  function wireTabs() {
    if (!tabsEl) return;
    tabsEl.addEventListener("click", function (event) {
      var closer = event.target.closest("[data-abyss-tab-close]");
      if (closer) {
        var closing = closer.getAttribute("data-abyss-tab-close");
        var isWindow = currentWindows().some(function (win) { return win.id === closing; });
        if (isWindow && window.OSWindows) window.OSWindows.close(closing);
        else if (location.hash && location.hash !== "#home") location.hash = "home";
        else showDesktop();
        renderTabs();
        syncDock();
        return;
      }
      var tab = event.target.closest("[data-abyss-tab]");
      if (!tab) return;
      var id = tab.getAttribute("data-abyss-tab");
      if (id === "home" || id === "desktop" || id === "newtab") {
        newTab();
        return;
      }
      if (window.OSWindows) window.OSWindows.focus(id);
      rememberPage();
    });
  }

  function handleResize() {
    if (window.innerWidth < MOBILE) {
      closeControlCenter();
      if (currentWindows().length && body.classList.contains("abyss-r6")) closeWindows();
    }
    syncDock();
    renderTabs();
  }

  /* ---------- Ubuntu-style lock screen ---------- */

  var LOCK_KEYS = {
    name: "abyss_lock_name",
    password: "abyss_lock_pw",
    session: "abyss_lock_session",
    uid: "abyss_lock_uid"
  };
  var LOCK_SESSIONS = [
    { id: "ubuntu", label: "Ubuntu" },
    { id: "ubuntu-xorg", label: "Ubuntu on Xorg" },
    { id: "abyss", label: "Abyss Desktop" }
  ];

  function lockRead(key, fallback) {
    try {
      var value = localStorage.getItem(key);
      return value == null ? fallback : value;
    } catch (error) { return fallback; }
  }

  function lockWrite(key, value) {
    try { localStorage.setItem(key, value); } catch (error) {}
  }

  function lockUser() {
    var profileName = "";
    try {
      var store = window.UBGStore;
      if (store && typeof store.get === "function") {
        var state = store.get();
        if (state && state.profile && state.profile.name) profileName = state.profile.name;
      }
    } catch (error) {}
    var name = String(lockRead(LOCK_KEYS.name, profileName || "Abyss User")).trim() || "Abyss User";
    var username = name.toLowerCase().replace(/[^a-z0-9._-]+/g, ".").replace(/^[._-]+|[._-]+$/g, "") || "abyss";
    var uid = lockRead(LOCK_KEYS.uid, "");
    if (!uid) {
      uid = "1000";
      lockWrite(LOCK_KEYS.uid, uid);
    }
    return { name: name, username: username, uid: uid };
  }

  function saveLockName(name) {
    var clean = String(name || "").trim().replace(/\s+/g, " ").slice(0, 40) || "Abyss User";
    lockWrite(LOCK_KEYS.name, clean);
    try {
      var store = window.UBGStore;
      if (store && typeof store.get === "function") {
        var state = store.get();
        if (state && state.profile) {
          state.profile.name = clean;
          if (typeof store.save === "function") store.save();
        }
      }
    } catch (error) {}
    paintLockUI();
    return clean;
  }

  function lockSession() {
    var stored = lockRead(LOCK_KEYS.session, "ubuntu");
    for (var i = 0; i < LOCK_SESSIONS.length; i += 1) {
      if (LOCK_SESSIONS[i].id === stored) return stored;
    }
    return "ubuntu";
  }

  function setLockSession(id) {
    for (var i = 0; i < LOCK_SESSIONS.length; i += 1) {
      if (LOCK_SESSIONS[i].id === id) {
        lockWrite(LOCK_KEYS.session, id);
        paintLockUI();
        return id;
      }
    }
    return lockSession();
  }

  function fallbackPasswordHash(text) {
    var hash = 5381;
    for (var i = 0; i < text.length; i += 1) {
      hash = ((hash << 5) + hash) ^ text.charCodeAt(i);
    }
    return "f:" + (hash >>> 0).toString(16);
  }

  function hashPassword(text) {
    return new Promise(function (resolve) {
      var value = String(text || "");
      try {
        if (window.crypto && window.crypto.subtle && window.TextEncoder) {
          window.crypto.subtle.digest("SHA-256", new TextEncoder().encode(value))
            .then(function (buffer) {
              var bytes = new Uint8Array(buffer), hex = "";
              for (var i = 0; i < bytes.length; i += 1) hex += bytes[i].toString(16).padStart(2, "0");
              resolve("s:" + hex);
            })
            .catch(function () { resolve(fallbackPasswordHash(value)); });
          return;
        }
      } catch (error) {}
      resolve(fallbackPasswordHash(value));
    });
  }

  function hasLockPassword() {
    return !!lockRead(LOCK_KEYS.password, "");
  }

  function setLockPassword(password) {
    var value = String(password || "");
    if (!value) {
      clearLockPassword();
      paintLockUI();
      return Promise.resolve(false);
    }
    return hashPassword(value).then(function (hash) {
      lockWrite(LOCK_KEYS.password, hash);
      paintLockUI();
      return true;
    });
  }

  function clearLockPassword() {
    try { localStorage.removeItem(LOCK_KEYS.password); } catch (error) {}
  }

  function paintLockUI() {
    var now = new Date();
    var time = $("os-lock-time");
    var date = $("os-lock-date");
    if (time) time.textContent = now.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
    if (date) date.textContent = now.toLocaleDateString([], { weekday: "long", month: "long", day: "numeric" });
    var user = lockUser();
    var nameEl = $("os-lock-name");
    var userEl = $("os-lock-username");
    var uidEl = $("os-lock-uid");
    var avatarEl = $("os-lock-avatar");
    if (nameEl) nameEl.textContent = user.name;
    if (userEl) userEl.textContent = user.username;
    if (uidEl) uidEl.textContent = user.uid;
    if (avatarEl) avatarEl.textContent = user.name.slice(0, 2).toUpperCase();
    var session = $("os-lock-session");
    if (session && session.value !== lockSession()) session.value = lockSession();
    var hint = $("os-lock-hint");
    if (hint) hint.textContent = hasLockPassword()
      ? "Enter your password to unlock this session."
      : "No password is set. Press Log in to unlock, or set a password in Settings → Lock screen.";
  }

  function finishUnlock() {
    var lockEl = $("os-lock");
    if (!lockEl || lockEl.hidden || lockEl.classList.contains("is-unlocking")) return;
    lockEl.classList.add("is-unlocking");
    var done = false;
    function finish() {
      if (done) return;
      done = true;
      lockEl.classList.remove("is-unlocking");
      lockEl.classList.remove("is-denied");
      lockEl.hidden = true;
    }
    lockEl.addEventListener("animationend", finish, { once: true });
    setTimeout(finish, 700);
  }

  function lockScreen() {
    var lockEl = $("os-lock");
    if (!lockEl) return;
    lockEl.classList.remove("is-unlocking");
    lockEl.classList.remove("is-denied");
    var error = $("os-lock-error");
    if (error) error.textContent = "";
    var password = $("os-lock-password");
    if (password) password.value = "";
    paintLockUI();
    lockEl.hidden = false;
    setTimeout(function () {
      if (password && !lockEl.hidden) password.focus();
    }, 40);
  }

  function unlockScreen() {
    finishUnlock();
  }

  function submitLock(event) {
    if (event) event.preventDefault();
    var lockEl = $("os-lock");
    if (!lockEl || lockEl.hidden || lockEl.classList.contains("is-unlocking")) return;
    var password = $("os-lock-password");
    var error = $("os-lock-error");
    var value = password ? password.value : "";
    if (!hasLockPassword()) {
      finishUnlock();
      return;
    }
    if (!value) {
      if (error) error.textContent = "Enter your password to log in.";
      if (password) password.focus();
      return;
    }
    hashPassword(value).then(function (hash) {
      if (hash === lockRead(LOCK_KEYS.password, "")) {
        finishUnlock();
        return;
      }
      if (error) error.textContent = "Incorrect password. Try again.";
      lockEl.classList.remove("is-denied");
      void lockEl.offsetWidth;
      lockEl.classList.add("is-denied");
      if (password) {
        password.value = "";
        password.focus();
      }
    });
  }

  /* Other surfaces (the home hero, the launcher) hand a search to the shell,
     which opens it as a proxied page the way the address bar does. */
  window.AbyssShell = {
    search: function (value) {
      if (!webDestination(value)) return false;
      openWeb(value);
      return true;
    },
    home: newTab,
    lock: lockScreen,
    unlock: unlockScreen,
    user: lockUser,
    saveName: saveLockName,
    sessions: function () { return LOCK_SESSIONS.slice(); },
    session: lockSession,
    setSession: setLockSession,
    hasPassword: hasLockPassword,
    setPassword: setLockPassword,
    clearPassword: clearLockPassword,
  };

  function start() {
    body.classList.add("abyss-r6");
    applyWallpaper(currentWallpaperKey());
    preseedGeometry();
    buildTopBar();
    buildDesktopIcons();
    buildMenubar();
    buildDock();
    buildMobileBar();
    buildNewTabPage();
    markPageWindows();
    renderTabs();
    wireTabs();
    watchWindows();
    watchLauncher();
    // The panel shows the charge from the first paint, not only after the
    // control center has been opened once.
    watchBattery();
    paintClock();
    paintFriends();
    watchFriends();
    renderSystem();
    rememberPage();
    updateNavButtons();
    setInterval(function () {
      paintClock();
      paintFriends();
    }, 5000);
    window.addEventListener("resize", handleResize);
    var lockForm = $("os-lock-form");
    if (lockForm) lockForm.addEventListener("submit", submitLock);
    var lockSessionSelect = $("os-lock-session");
    if (lockSessionSelect) {
      lockSessionSelect.value = lockSession();
      lockSessionSelect.addEventListener("change", function () { setLockSession(lockSessionSelect.value); });
    }
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", start);
  else start();
})();
