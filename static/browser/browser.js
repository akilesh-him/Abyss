(function () {
  "use strict";

  var mounted = false;
  /* The downloaded single-file edition runs from an opaque origin, so only the
     direct renderer is usable; the Service Worker engines would throw. */
  var standalone = !!(window.APP_ENV && window.APP_ENV.isStandalone);
  var tabs = [];
  var activeId = null;
  var nextTabId = 1;
  var pendingDestination = null;
  var navigating = false;
  var $ = function (id) {
    return document.getElementById(id);
  };

  var chromeTimer = 0;

  function pageWindow() {
    if (typeof document.querySelector !== "function") return null;
    return document.querySelector("#browser-root .ubgb-win");
  }

  function setChromeVisible(visible) {
    var win = pageWindow();
    if (!win) return;
    clearTimeout(chromeTimer);
    win.classList.toggle("browser-chrome-visible", !!visible);
  }

  function scheduleChromeHide(delay) {
    clearTimeout(chromeTimer);
    chromeTimer = setTimeout(function () {
      var win = pageWindow();
      if (!win) return;
      if (win.querySelector(".browser-tabstrip:focus-within, .browser-toolbar:focus-within")) return;
      win.classList.remove("browser-chrome-visible");
    }, delay || 450);
  }

  var ICON = {
    back: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M15 5l-7 7 7 7"/></svg>',
    forward: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 5l7 7-7 7"/></svg>',
    reload: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M20 11a8 8 0 1 0-2.3 6.7"/><path d="M20 4v7h-7"/></svg>',
    close: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m6 6 12 12M18 6 6 18"/></svg>',
    plus: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 5v14M5 12h14"/></svg>',
    go: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12h14M13 6l6 6-6 6"/></svg>',
    search: '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="11" cy="11" r="6.5"/><path d="m16 16 4 4"/></svg>',
    bolt: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M13 2 4 14h6l-1 8 9-12h-6z"/></svg>',
    signout: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 4H5v16h4"/><path d="m15 8 4 4-4 4"/><path d="M19 12H9"/></svg>',
  };

  function onBrowserRoute() {
    return location.hash === "#browser" || location.hash === "browser";
  }

  function destination(value) {
    var query = String(value || "").trim();
    if (!query) return "https://www.google.com/";
    if (/^https?:\/\//i.test(query)) return new URL(query).href;
    if (/^[\w-]+(?:\.[\w-]+)+(?:[:/].*)?$/.test(query))
      return "https://" + query;
    return "https://www.google.com/search?q=" + encodeURIComponent(query);
  }

  function status(text) {
    var el = $("browser-status");
    if (!el) return;
    var message = String(text || "");
    el.textContent = message;
    el.hidden = !message;
  }

  function titleForUrl(url) {
    var raw = String(url || "");
    if (!raw) return "New Tab";
    try {
      var parsed = new URL(raw);
      if (/(^|\.)google\.com$/i.test(parsed.hostname) && parsed.pathname === "/search") {
        var query = parsed.searchParams.get("q");
        if (query) return query;
      }
      var host = parsed.hostname.replace(/^www\./i, "");
      var path = parsed.pathname.replace(/\/+$/, "");
      var title = host + (path ? path.replace(/\//g, " / ") : "");
      return title.length > 46 ? title.slice(0, 45) + "…" : title;
    } catch (_) {
      return raw.length > 46 ? raw.slice(0, 45) + "…" : raw;
    }
  }

  function findTab(id) {
    for (var i = 0; i < tabs.length; i++) if (tabs[i].id === id) return tabs[i];
    return null;
  }

  function activeTab() {
    return findTab(activeId);
  }

  function createTab() {
    var tab = {
      id: String(nextTabId++),
      url: "",
      title: "New Tab",
      history: new window.SlipstreamFrameHistory(),
      element: null,
      client: null,
      initializing: null,
      generation: 0,
    };
    tabs.push(tab);
    return tab;
  }

  function renderTabs() {
    var host = $("browser-tabs");
    if (!host) return;
    host.textContent = "";
    tabs.forEach(function (tab) {
      var el = document.createElement("div");
      el.className = "browser-tab";
      el.dataset.tabId = tab.id;
      el.setAttribute("role", "tab");
      el.setAttribute("aria-selected", String(tab.id === activeId));
      el.tabIndex = tab.id === activeId ? 0 : -1;
      el.title = tab.url || tab.title;
      el.innerHTML =
        '<span class="browser-tab-mark" aria-hidden="true"></span>' +
        '<span class="browser-tab-title"></span>' +
        '<button class="browser-tab-close" type="button" aria-label="Close tab"></button>';
      el.querySelector(".browser-tab-title").textContent = tab.title;
      el.querySelector(".browser-tab-close").innerHTML =
        '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m7 7 10 10M17 7 7 17"/></svg>';
      el.querySelector(".browser-tab-close").dataset.closeTab = tab.id;
      host.append(el);
    });
  }

  function updateNavigation() {
    var tab = activeTab();
    var back = $("browser-back");
    var forward = $("browser-forward");
    if (back) back.disabled = !tab || !tab.history.canBack;
    if (forward) forward.disabled = !tab || !tab.history.canForward;
  }

  function refreshActive() {
    if (!mounted) return;
    var tab = activeTab();
    var address = $("browser-address");
    var welcome = $("browser-welcome");
    var views = $("browser-views");
    if (!tab) {
      if (address) address.value = "";
      if (welcome) welcome.hidden = false;
      if (views) views.hidden = true;
      updateNavigation();
      return;
    }
    if (address) address.value = tab.url || "";
    if (welcome) welcome.hidden = !!tab.url;
    if (views) views.hidden = !tab.url;
    tabs.forEach(function (item) {
      if (item.element) item.element.hidden = item !== tab || !item.url;
    });
    updateNavigation();
  }

  /* The v2 client keeps a short relay-check interval on its iframe; a tab that
     is closed or moved to another engine must stop it or it keeps reloading a
     detached frame and can still trigger a Wisp switch. */
  function stopFrameChecks(tab) {
    var timer = tab && tab.element && tab.element.__slipstreamWispCheck;
    if (timer) clearInterval(timer);
    if (tab && tab.element) tab.element.__slipstreamWispCheck = null;
  }

  function frameFor(tab) {
    if (tab.element) return tab.element;
    var element = document.createElement("iframe");
    element.className = "browser-frame";
    element.dataset.tabId = tab.id;
    element.title = "Abyss Browser";
    element.setAttribute(
      "allow",
      "fullscreen; autoplay; clipboard-write; encrypted-media",
    );
    element.hidden = true;
    $("browser-views").append(element);
    tab.element = element;
    return element;
  }

  // getEngine() reports the transport that actually served the last request
  // (v1/v2 for the Fusion cascade), which is not always one of the labelled
  // choices. Leave the picker on its current label instead of blanking it.
  function syncEngineSelect(engine) {
    var select = $("browser-engine-select");
    if (!select || !engine) return;
    if (!select.querySelector('option[value="' + engine + '"]')) return;
    select.value = engine;
  }

  function updateProxyEngine() {
    if (window.SlipstreamProxy.getEngine)
      syncEngineSelect(window.SlipstreamProxy.getEngine());
  }

  function proxyEngineLabel(engine) {
    if (engine === "direct") return "Direct";
    if (engine === "firefox") return "Firefox WASM";
    if (engine === "sherpa") return "Sherpa";
    if (engine === "ultraviolet") return "Ultraviolet";
    return "Fusion Hybrid";
  }

  function ensureClient(tab, initialUrl) {
    if (tab.client) return Promise.resolve(tab.client);
    if (tab.initializing) return tab.initializing;
    var generation = tab.generation;
    var element = frameFor(tab);
    tab.initializing = window.SlipstreamProxy.createFrame(element, initialUrl)
      .then(function (client) {
        if (generation !== tab.generation) return null;
        tab.client = client;
        client.addEventListener("urlchange", function (event) {
          if (generation !== tab.generation || !event.url) return;
          var url = String(event.url);
          tab.url = url;
          tab.title = titleForUrl(url);
          tab.history.visit(url);
          if (tab.id === activeId) {
            $("browser-address").value = url;
            $("browser-welcome").hidden = true;
            $("browser-views").hidden = false;
            if (tab.element) tab.element.hidden = false;
            updateNavigation();
            status("");
          }
          renderTabs();
        });
        element.onload = function () {
          if (generation !== tab.generation) return;
          if (tab.id === activeId) status("");
        };
        updateProxyEngine();
        return tab.client;
      })
      .catch(function (error) {
        if (generation === tab.generation) {
          tab.initializing = null;
          updateProxyEngine();
        }
        throw error;
      });
    return tab.initializing;
  }

  async function go(value, targetTab) {
    mount();
    var tab = targetTab || activeTab();
    if (!tab) {
      tab = createTab();
      activeId = tab.id;
      renderTabs();
    }
    var generation = tab.generation;
    // The hash change below re-runs UBGBrowserInit through the router; flag the
    // navigation so that handler does not create another tab behind it.
    navigating = true;
    if (!onBrowserRoute()) location.hash = "browser";
    try {
      var url = destination(value);
      tab.url = url;
      tab.title = titleForUrl(url);
      tab.history.visit(url);
      if (tab.id === activeId) {
        $("browser-address").value = url;
        $("browser-welcome").hidden = true;
        $("browser-views").hidden = false;
        status("Connecting…");
      }
      renderTabs();
      var client = await ensureClient(tab, url);
      if (!client || tab.generation !== generation) return;
      if (tab.id === activeId) {
        $("browser-welcome").hidden = true;
        $("browser-views").hidden = false;
        if (tab.element) tab.element.hidden = false;
        updateNavigation();
      }
      client.go(url);
    } catch (error) {
      if (tab.generation === generation && tab.id === activeId)
        status(error.message);
    } finally {
      navigating = false;
    }
  }

  function showTab(tab) {
    if (!tab) return;
    activeId = tab.id;
    status("");
    refreshActive();
    renderTabs();
    if (!tab.url) {
      var start = $("browser-start-input");
      if (start) start.value = "";
    }
    if (tab.url && !tab.client && !tab.initializing) go(tab.url, tab);
  }

  function newTab(url) {
    mount();
    var tab = createTab();
    activeId = tab.id;
    renderTabs();
    refreshActive();
    status("");
    if (!onBrowserRoute()) location.hash = "browser";
    var input = $("browser-start-input");
    if (input && !url) input.value = "";
    if (url) {
      go(url, tab);
    } else if (input) {
      input.focus();
    }
    return tab;
  }

  function activateTab(id) {
    var tab = findTab(id);
    if (!tab || tab.id === activeId) return;
    showTab(tab);
  }

  function closeTab(id) {
    var index = -1;
    for (var i = 0; i < tabs.length; i++) {
      if (tabs[i].id === id) {
        index = i;
        break;
      }
    }
    if (index === -1) return;
    var tab = tabs[index];
    stopFrameChecks(tab);
    if (tab.element && tab.element.parentNode) tab.element.remove();
    tab.generation++;
    tabs.splice(index, 1);
    if (!tabs.length) {
      newTab();
      return;
    }
    if (tab.id === activeId) {
      var next = tabs[Math.min(index, tabs.length - 1)];
      activeId = null;
      showTab(next);
    } else {
      renderTabs();
    }
  }

  async function switchProxyEngine(engine) {
    try {
      window.SlipstreamProxy.setEngine(engine);
    } catch (error) {
      status(error.message);
      updateProxyEngine();
      return;
    }
    updateProxyEngine();
    tabs.forEach(function (tab) {
      tab.generation++;
      stopFrameChecks(tab);
      if (tab.element && tab.element.parentNode) tab.element.remove();
      tab.element = null;
      tab.client = null;
      tab.initializing = null;
    });
    var tab = activeTab();
    if (!tab) {
      newTab();
      return;
    }
    if (!tab.url) {
      refreshActive();
      status("Selected " + proxyEngineLabel(engine) + ".");
      return;
    }
    status("Switching to " + proxyEngineLabel(engine) + "…");
    await go(tab.url, tab);
  }

  function open(value) {
    var query = String(value || "").trim();
    if (onBrowserRoute()) {
      if (query) return go(query);
      newTab();
      return;
    }
    pendingDestination = query;
    location.hash = "browser";
  }

  function step(direction) {
    var tab = activeTab();
    if (!tab) return;
    var url = tab.history.move(direction);
    if (!url) return;
    tab.url = url;
    tab.title = titleForUrl(url);
    refreshActive();
    renderTabs();
    status("");
    if (tab.client) tab.client.go(url);
    else go(url, tab);
  }

  function mount() {
    if (mounted) return;
    mounted = true;
    $("browser-root").innerHTML = `
      <div class="ubgb-win">
        <div class="browser-tabstrip">
          <div class="browser-tabs" id="browser-tabs" role="tablist" aria-label="Browser tabs"></div>
          <button id="browser-new-tab" class="browser-new-tab" type="button" aria-label="New tab" title="New tab (Ctrl+T)">${ICON.plus}</button>
          <div class="browser-engine" title="Proxy engine">
            <span aria-hidden="true">${ICON.bolt}</span>
            <select id="browser-engine-select" aria-label="Browser proxy engine">
              <option value="fusion">Fusion Hybrid</option>
              <option value="ultraviolet">Ultraviolet</option>
              <option value="sherpa">Sherpa</option>
              <option value="firefox">Firefox WASM</option>
              <option value="direct">Direct</option>
            </select>
          </div>
        </div>
        <div class="browser-toolbar">
          <a class="browser-exit" href="#home" aria-label="Exit Browser">${ICON.close}</a>
          <button id="browser-back" type="button" aria-label="Back" disabled>${ICON.back}</button>
          <button id="browser-forward" type="button" aria-label="Forward" disabled>${ICON.forward}</button>
          <button id="browser-reload" type="button" aria-label="Reload page">${ICON.reload}</button>
          <button id="browser-signout" type="button" aria-label="Sign out of proxied sites" title="Sign out of proxied sites">${ICON.signout}</button>
          <form id="browser-form" role="search">
            <input id="browser-address" aria-label="Search Google or enter a URL" placeholder="Search Google or enter a URL" autocomplete="off"/>
            <button type="submit" aria-label="Go">${ICON.go}</button>
          </form>
        </div>
        <div class="browser-status" id="browser-status" role="status" hidden></div>
        <div class="browser-welcome" id="browser-welcome">
          <div class="browser-startpage">
            <h1 class="browser-wordmark" aria-label="Abyss"><img src="img/logo.png" alt=""/><span>Abyss</span></h1>
            <p class="browser-start-tagline">Search the web through Abyss</p>
            <form class="browser-start-form" id="browser-start-form" role="search">
              <span class="browser-start-search-icon" aria-hidden="true">${ICON.search}</span>
              <input id="browser-start-input" type="search" aria-label="Search Google or enter a website" placeholder="Search Google or enter a website" autocomplete="off">
              <button type="submit" aria-label="Search">${ICON.go}</button>
            </form>
            <div class="browser-prompt-chips" aria-label="Suggested searches">
              <button type="button" data-browser-query="latest technology news">◎ <span>Explore what's new</span></button>
              <button type="button" data-browser-query="learn something interesting">◇ <span>Help me learn</span></button>
              <button type="button" data-browser-query="creative ideas">✎ <span>Brainstorm</span></button>
            </div>
          </div>
        </div>
        <div class="browser-views" id="browser-views" hidden></div>
      </div>`;
    var win = pageWindow();
    if (win) {
      var sensor = document.createElement("div");
      sensor.className = "browser-chrome-sensor";
      sensor.setAttribute("aria-hidden", "true");
      win.appendChild(sensor);
      sensor.addEventListener("pointerenter", function () {
        setChromeVisible(true);
      });
      sensor.addEventListener("pointerdown", function (event) {
        event.preventDefault();
        setChromeVisible(true);
      });
      sensor.addEventListener("pointerleave", function () {
        scheduleChromeHide(500);
      });
      win.querySelectorAll(".browser-tabstrip, .browser-toolbar").forEach(function (part) {
        part.addEventListener("pointerenter", function () {
          clearTimeout(chromeTimer);
        });
        part.addEventListener("pointerleave", function () {
          scheduleChromeHide(500);
        });
        part.addEventListener("focusin", function () {
          setChromeVisible(true);
        });
        part.addEventListener("focusout", function () {
          scheduleChromeHide(250);
        });
      });
    }
    if (typeof document.addEventListener === "function")
      document.addEventListener("keydown", function (event) {
      if (!document.body.classList.contains("browser-active")) return;
      var key = String(event.key || "").toLowerCase();
      if ((event.ctrlKey || event.metaKey) && key === "l") {
        var root = $("browser-root");
        if (root && root.contains(document.activeElement)) return;
        event.preventDefault();
        setChromeVisible(true);
        var input = $("browser-address");
        if (input) {
          input.focus();
          input.select();
        }
      } else if (event.key === "Escape") {
        var active = pageWindow();
        if (active && active.classList.contains("browser-chrome-visible")) setChromeVisible(false);
      }
    });
    if (typeof window.addEventListener === "function")
      window.addEventListener("slipstreamnavigate", function (event) {
        if (!event.detail || event.detail.view !== "v-browser") setChromeVisible(false);
      });
    $("browser-form").onsubmit = function (event) {
      event.preventDefault();
      go($("browser-address").value);
    };
    $("browser-start-form").onsubmit = function (event) {
      event.preventDefault();
      go($("browser-start-input").value);
    };
    $("browser-new-tab").onclick = function () {
      newTab();
    };
    /* Proxied logins are kept in the engine's cookie jar on purpose, so leaving
       a shared profile signed in needs a deliberate exit. */
    $("browser-signout").onclick = async function () {
      if (!window.confirm(
        "Sign out of every site opened through Abyss? This clears the proxied cookies, including Google sign-ins.",
      )) return;
      try {
        var cleared = await window.SlipstreamProxy.clearSessions();
        if (cleared) {
          tabs.forEach(function (tab) {
            if (!tab.client) return;
            try { tab.client.reload(); } catch (_) {}
          });
        }
        status(cleared ? "Signed out of proxied sites." : "Proxied sign-out is only available on the Fusion engine.");
      } catch (error) {
        status(error && error.message ? error.message : "Could not clear proxied sessions.");
      }
    };
    $("browser-tabs").addEventListener("click", function (event) {
      var close = event.target.closest("[data-close-tab]");
      if (close) {
        event.stopPropagation();
        closeTab(close.dataset.closeTab);
        return;
      }
      var tab = event.target.closest("[data-tab-id]");
      if (tab) activateTab(tab.dataset.tabId);
    });
    $("browser-tabs").addEventListener("auxclick", function (event) {
      if (event.button !== 1) return;
      var tab = event.target.closest("[data-tab-id]");
      if (tab) {
        event.preventDefault();
        closeTab(tab.dataset.tabId);
      }
    });
    $("browser-tabs").addEventListener("keydown", function (event) {
      var tab = event.target.closest("[data-tab-id]");
      if (!tab) return;
      if (event.key === "Enter" || event.key === " ") {
        event.preventDefault();
        activateTab(tab.dataset.tabId);
      } else if (event.key === "Delete" || event.key === "Backspace") {
        event.preventDefault();
        closeTab(tab.dataset.tabId);
      }
    });
    $("browser-root").addEventListener("keydown", function (event) {
      if (!(event.ctrlKey || event.metaKey)) return;
      var key = String(event.key || "").toLowerCase();
      if (key === "t") {
        event.preventDefault();
        newTab();
      } else if (key === "w") {
        event.preventDefault();
        if (activeId) closeTab(activeId);
      } else if (key === "l") {
        event.preventDefault();
        setChromeVisible(true);
        $("browser-address").focus();
        $("browser-address").select();
      }
    });
    document.querySelectorAll("[data-browser-query]").forEach(function (button) {
      button.onclick = function () {
        go(button.dataset.browserQuery);
      };
    });
    $("browser-back").onclick = function () {
      step(-1);
    };
    $("browser-forward").onclick = function () {
      step(1);
    };
    $("browser-reload").onclick = function () {
      var tab = activeTab();
      if (!tab) return;
      if (tab.client) tab.client.reload();
      else if (tab.url) go(tab.url, tab);
    };
    syncEngineSelect(
      window.SlipstreamProxy.getEngine
        ? window.SlipstreamProxy.getEngine()
        : "v2",
    );
    if (standalone) {
      var engineSelect = $("browser-engine-select");
      if (engineSelect) {
        engineSelect.value = "direct";
        engineSelect.disabled = true;
        engineSelect.title = "The downloaded edition browses directly through the Abyss proxy";
      }
    } else {
      /* Direct is the null-origin fallback only; hosted editions keep the
         Service Worker engines they already offer. */
      var directOption = $("browser-engine-select")?.querySelector('option[value="direct"]');
      if (directOption) directOption.remove();
    }
    $("browser-engine-select").onchange = function () {
      return switchProxyEngine(this.value);
    };
    renderTabs();
  }

  window.UBGBrowserInit = function () {
    mount();
    setChromeVisible(false);
    var query = pendingDestination;
    pendingDestination = null;
    // Re-entering the route while a tab is already loading must not reset it.
    if (navigating) return Promise.resolve();
    if (query) {
      if (!activeTab()) {
        var tab = createTab();
        activeId = tab.id;
        renderTabs();
        refreshActive();
      }
      return go(query);
    }
    if (!tabs.length) {
      newTab();
      return Promise.resolve();
    }
    refreshActive();
    return Promise.resolve();
  };
  window.openBrowserPage = function () {
    location.hash = "browser";
  };
  window.SlipstreamBrowser = {
    go: go,
    open: open,
    destination: destination,
    switchProxyEngine: switchProxyEngine,
    newTab: newTab,
    closeTab: closeTab,
  };
})();
