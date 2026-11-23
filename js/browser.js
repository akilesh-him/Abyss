(function () {
  "use strict";

  var frame;
  var mounted = false;
  var history = new window.SlipstreamFrameHistory();
  var initializing;
  var frameGeneration = 0;
  var pendingDestination = null;
  var $ = function (id) {
    return document.getElementById(id);
  };

  function destination(value) {
    var query = String(value || "").trim();
    if (!query) return "https://www.google.com/";
    if (/^https?:\/\//i.test(query)) return new URL(query).href;
    if (/^[\w-]+(?:\.[\w-]+)+(?:[:/].*)?$/.test(query))
      return "https://" + query;
    return "https://www.google.com/search?q=" + encodeURIComponent(query);
  }

  function status(text) {
    $("browser-status").textContent = text;
  }

  function record(url) {
    history.visit(url);
    updateNavigation();
  }

  function updateNavigation() {
    $("browser-back").disabled = !history.canBack;
    $("browser-forward").disabled = !history.canForward;
  }

  function updateProxyEngine() {
    var select = $("browser-engine-select");
    if (select && window.SlipstreamProxy.getEngine)
      select.value = window.SlipstreamProxy.getEngine();
  }

  function proxyEngineLabel(engine) {
    if (engine === "firefox") return "Firefox WASM";
    if (engine === "sherpa") return "Sherpa";
    if (engine === "ultraviolet") return "Ultraviolet";
    return "Fusion Hybrid";
  }

  async function initializeFrame(initialUrl) {
    if (frame) return frame;
    if (initializing) return initializing;
    var generation = frameGeneration;
    var element = $("ubgb-frame");
    initializing = window.SlipstreamProxy.createFrame(element, initialUrl)
      .then(function (client) {
        if (generation !== frameGeneration) return null;
        frame = client;
        frame.addEventListener("urlchange", function (event) {
          if (generation !== frameGeneration) return;
          if (!event.url) return;
          $("browser-address").value = String(event.url);
          $("browser-welcome").hidden = true;
          $("ubgb-frame").hidden = false;
          record(String(event.url));
        });
        element.onload = function () {
          if (generation !== frameGeneration) return;
          status("");
        };
        updateProxyEngine();
        return frame;
      })
      .catch(function (error) {
        if (generation === frameGeneration) {
          initializing = null;
          updateProxyEngine();
        }
        throw error;
      });
    return initializing;
  }

  async function go(value) {
    mount();
    var generation = frameGeneration;
    location.hash = "browser";
    try {
      var url = destination(value);
      $("browser-address").value = url;
      status("Connecting…");
      var client = await initializeFrame(url);
      if (!client || generation !== frameGeneration) return;
      $("browser-welcome").hidden = true;
      $("ubgb-frame").hidden = false;
      record(url);
      client.go(url);
    } catch (error) {
      if (generation !== frameGeneration) return;
      status(error.message);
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
    var url = $("browser-address").value.trim();
    frameGeneration++;
    frame = null;
    initializing = null;
    var previous = $("ubgb-frame");
    var replacement = previous.cloneNode(false);
    replacement.removeAttribute("src");
    previous.replaceWith(replacement);
    if (!url) {
      replacement.hidden = true;
      $("browser-welcome").hidden = false;
      status("Selected " + proxyEngineLabel(engine) + ".");
      return;
    }
    replacement.hidden = false;
    $("browser-welcome").hidden = true;
    status("Switching to " + proxyEngineLabel(engine) + "…");
    await go(url);
  }

  function showNewTab() {
    $("browser-address").value = "";
    $("browser-status").textContent = "";
    $("browser-welcome").hidden = false;
    $("ubgb-frame").hidden = true;
    updateNavigation();
    $("browser-start-input").focus();
  }

  function open(value) {
    var query = String(value || "").trim();
    if (location.hash === "#browser") {
      if (query) go(query);
      else showNewTab();
      return;
    }
    pendingDestination = query;
    location.hash = "browser";
  }

  function step(direction) {
    var url = history.move(direction);
    if (!frame || !url) return;
    $("browser-address").value = url;
    $("browser-welcome").hidden = true;
    $("ubgb-frame").hidden = false;
    frame.go(url);
    updateNavigation();
  }

  function mount() {
    if (mounted) return;
    mounted = true;
    $("browser-root").innerHTML = `
      <div class="ubgb-win">
        <div class="browser-tabstrip">
          <div class="browser-tab" aria-current="page"><span class="browser-tab-mark" aria-hidden="true">◉</span><span>New Tab</span></div>
          <button id="browser-new-tab" type="button" aria-label="New tab" title="New tab">+</button>
        </div>
        <div class="browser-toolbar">
          <a class="browser-exit" href="#home" aria-label="Exit Browser">×</a>
          <button id="browser-back" aria-label="Back" disabled>←</button>
          <button id="browser-forward" aria-label="Forward" disabled>→</button>
          <button id="browser-reload" aria-label="Reload page">↻</button>
          <form id="browser-form">
            <input id="browser-address" aria-label="Search Google or enter a URL" placeholder="Search Google or enter a URL" autocomplete="off"/>
            <button type="submit" aria-label="Go">↗</button>
          </form>
          <div class="browser-engine-badge" title="Proxy Engine Selector" style="display:flex;align-items:center;gap:6px;padding:6px 12px;background:rgba(255,255,255,0.06);border:1px solid var(--edge);border-radius:10px;font-size:12px;font-weight:500;color:var(--text);">
            <span style="color:var(--accent);">⚡</span>
            <select id="browser-engine-select" style="background:transparent;color:inherit;border:none;outline:none;cursor:pointer;font-weight:600;" aria-label="Browser proxy engine">
              <option value="fusion">Fusion Hybrid</option>
              <option value="ultraviolet">Ultraviolet</option>
              <option value="sherpa">Sherpa</option>
              <option value="firefox">Firefox WASM</option>
            </select>
          </div>
        </div>
        <div class="browser-status" id="browser-status" role="status"></div>
        <div class="browser-welcome" id="browser-welcome">
          <div class="browser-startpage">
            <h1 class="browser-wordmark" aria-label="Abyss Search">Abyss</h1>
            <form class="browser-start-form" id="browser-start-form" role="search">
              <span class="browser-start-search-icon" aria-hidden="true">⌕</span>
              <input id="browser-start-input" type="search" aria-label="Search Google or enter a website" placeholder="Search Google or enter a website" autocomplete="off">
              <button type="submit" aria-label="Search">↵</button>
            </form>
            <div class="browser-prompt-chips" aria-label="Suggested searches">
              <button type="button" data-browser-query="latest technology news">◎ <span>Explore what's new</span></button>
              <button type="button" data-browser-query="learn something interesting">◇ <span>Help me learn</span></button>
              <button type="button" data-browser-query="creative ideas">✎ <span>Brainstorm</span></button>
            </div>
            <div class="browser-shortcuts">
              <a href="#home"><span aria-hidden="true">✦</span><small>Webdesk</small></a>
              <button id="browser-add-shortcut" type="button" aria-label="Focus search"><span aria-hidden="true">+</span><small>Add shortcut</small></button>
            </div>
          </div>
        </div>
        <iframe id="ubgb-frame" title="Abyss Browser" allow="fullscreen; autoplay; clipboard-write; encrypted-media" hidden></iframe>
      </div>`;
    $("browser-form").onsubmit = function (event) {
      event.preventDefault();
      go($("browser-address").value);
    };
    $("browser-start-form").onsubmit = function (event) {
      event.preventDefault();
      go($("browser-start-input").value);
    };
    $("browser-new-tab").onclick = showNewTab;
    $("browser-add-shortcut").onclick = function () {
      $("browser-start-input").focus();
    };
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
      if (frame) frame.reload();
      else go($("browser-address").value);
    };
    $("browser-engine-select").value = window.SlipstreamProxy.getEngine
      ? window.SlipstreamProxy.getEngine()
      : "v2";
    $("browser-engine-select").onchange = function () {
      return switchProxyEngine(this.value);
    };
  }

  window.UBGBrowserInit = function () {
    mount();
    var query = pendingDestination;
    pendingDestination = null;
    if (query === null || !query) {
      showNewTab();
      return Promise.resolve();
    }
    return go(query);
  };
  window.openBrowserPage = function () {
    location.hash = "browser";
  };
  window.SlipstreamBrowser = {
    go: go,
    open: open,
    destination: destination,
    switchProxyEngine: switchProxyEngine,
  };
})();
