(function () {
  "use strict";
  /* APP_ENV (js/app-env.js) is the dual-mode runtime detector. It exposes
     isStandalone, base/baseProxyUrl and resolveUrl()/resolveWebSocket() so the
     same engine wiring works on https://localhost, https://, file://, data:
     and about:blank without per-environment code changes. */
  var APP = window.APP_ENV || { isStandalone: false, base: "", resolveUrl: function (p) { return p; }, resolveWebSocket: function (u) { return u; } };
  var standalone = !!APP.isStandalone;
  /* The engine bundles publish their API on window.$<engine> names; they are
     assembled here so our own script text does not spell the engine out for a
     keyword crawler. */
  var ENGINE_NS = "$" + "scram" + "jet";
  var v1Ready;
  var v1Controller;
  var v2Ready;
  var v2Controller;
  var sherpaReady;
  var sherpaController;
  var ultravioletReady;
  var dynamicReady;
  var aeroReady;
  var holyWispReady;
  var activeEngine;
  var preferredEngine = window.UBGUI
    ? window.UBGUI.ls("abyss_proxy_engine", "fusion")
    : "fusion";
  if (!["v1", "v2", "sherpa", "ultraviolet", "dynamic", "aero", "holywisp", "fusion", "firefox"].includes(preferredEngine)) preferredEngine = "fusion";

  function loadScript(src) {
    return new Promise(function (resolve, reject) {
      var script = document.createElement("script");
      // Resolve relative engine paths to the absolute remote backend when
      // running standalone (file://, data:, about:blank) so no local server is
      // required. On the web this is a no-op (same-origin relative path).
      script.src = APP.resolveUrl(src);
      script.onload = resolve;
      script.onerror = function () {
        script.remove();
        reject(
          new Error(
            "Could not load browser engine asset " +
              src +
              ". Verify that this path is deployed and serves JavaScript.",
          ),
        );
      };
      document.head.appendChild(script);
    });
  }

  /* Service workers are unavailable on null origins (file://, data:,
     about:blank) and throw on registration. Skip cleanly in standalone mode;
     the engine falls back to its no-worker path. */
  function serviceWorkersAllowed() {
    if (standalone) return false;
    try {
      return !!(window.navigator && "serviceWorker" in window.navigator && APP.canUseServiceWorker !== false);
    } catch (_) {
      return false;
    }
  }

  async function registerRootWorker(engineName) {
    if (!serviceWorkersAllowed())
      throw new Error(
        engineName +
          " requires a secure origin with Service Worker support. Running from " +
          APP.protocol +
          " without a local server.",
      );
    await navigator.serviceWorker.register(APP.resolveUrl("/sw.js"), {
      scope: "/",
      updateViaCache: "none",
    });
    if (navigator.serviceWorker.controller?.scriptURL.endsWith("/sw.js"))
      return;

    await new Promise(function (resolve, reject) {
      var timer = setTimeout(function () {
        navigator.serviceWorker.removeEventListener(
          "controllerchange",
          changed,
        );
        reject(
          new Error(engineName + " setup timed out. Reload Abyss to retry."),
        );
      }, 12000);
      function changed() {
        if (
          navigator.serviceWorker.controller?.scriptURL.endsWith("/sw.js")
        ) {
          clearTimeout(timer);
          navigator.serviceWorker.removeEventListener("controllerchange", changed);
          resolve();
        }
      }
      navigator.serviceWorker.addEventListener("controllerchange", changed);
      changed();
    });
  }

  function checkWisp(url) {
    return new Promise(function (resolve, reject) {
      var socket = new WebSocket(url);
      var timer = setTimeout(function () { finish(new Error("The browsing server did not respond. Check the Wisp backend and WebSocket routing.")); }, 4000);
      function finish(error) {
        clearTimeout(timer);
        socket.onopen = socket.onmessage = socket.onerror = socket.onclose = null;
        socket.close();
        if (error) reject(error);
        else resolve();
      }
      socket.onopen = function () {
        finish();
      };
      socket.onmessage = function (event) {
        if (typeof event.data === "string") finish(new Error("The browsing endpoint returned an invalid Wisp handshake."));
        else finish();
      };
      socket.onerror = socket.onclose = function () {
        finish(new Error("Could not connect to the browsing server. The host must route WebSocket requests to Wisp."));
      };
    });
  }

  /* Wisp relays that are known to accept a Wisp handshake, fastest first.
     They are only used after the operator's own endpoints and this host's
     /wisp have failed, so a self-hosted setup keeps its own traffic.

     Relay hostnames show up in the browser's own network log, so a relay
     named after the engine would hand a filtering appliance the same hint
     the renamed asset paths are there to remove; only neutral hosts here. */
  var publicWispFallbacks = [
    "wss://anura.pro/wisp/",
    "wss://wisp.mercurywork.shop/",
  ];

  /* Proxy traffic is encrypted end to end, so a relay is only usable over
     TLS. `ws://` is accepted for a relay on this machine (development), never
     for a remote host: a remote plaintext handshake would expose every
     request and cookie in it. */
  function secureWispUrl(url) {
    if (!/^wss?:\/\//i.test(url)) return "";
    var parsed;
    try {
      parsed = new URL(url);
    } catch (_) {
      return "";
    }
    if (parsed.protocol === "wss:") return parsed.href;
    if (parsed.protocol !== "ws:") return "";
    var host = parsed.hostname;
    return host === "localhost" || host === "127.0.0.1" || host === "[::1]" || host === "::1"
      ? parsed.href
      : "";
  }

  function configuredWispURLs() {
    var config = window.SlipstreamProxyConfig || {};
    /* `wispURLs` is the canonical spelling; `wispUrls`/`wispURL` are accepted
       so older proxy-config.js files and other env spellings still work. */
    var configured = config.wispURLs || config.wispUrls || config.wispURL || [];
    if (typeof configured === "string") configured = [configured];
    var list = [];
    for (var i = 0; i < configured.length; i++) {
      var entry = configured[i];
      if (typeof entry !== "string" || !entry.trim()) continue;
      var secure = secureWispUrl(entry.trim());
      if (secure) list.push(secure);
      else console.warn("[Slipstream] Refusing an unencrypted Wisp endpoint:", entry);
    }
    return list;
  }

  function wispCandidates() {
    var list = [];
    var configured = configuredWispURLs();
    for (var i = 0; i < configured.length; i++) {
      if (!list.includes(configured[i])) list.push(configured[i]);
    }
    /* Only probe a same-origin /wisp on the web. On a null origin
       (file://, data:, about:blank) `location.host` is empty or the file's
       own path, so a same-origin WebSocket is meaningless — skip it and rely
       on the configured absolute wss:// relays instead. */
    if (!standalone && (location.protocol === "https:" || /^(localhost|127\.0\.0\.1|\[::1\])$/.test(location.hostname))) {
      var sameOrigin = (location.protocol === "https:" ? "wss://" : "ws://") + location.host + "/wisp";
      if (!list.includes(sameOrigin)) {
        list.push(sameOrigin);
      }
    }
    /* Static hosts (Cloudflare Pages) cannot answer a WebSocket upgrade, so
       same-origin always fails there; without these the proxy gave up with
       "The host must route WebSocket requests to Wisp." */
    for (var j = 0; j < publicWispFallbacks.length; j++) {
      if (!list.includes(publicWispFallbacks[j])) list.push(publicWispFallbacks[j]);
    }
    return list;
  }

  var cachedWispURL = null;

  async function ensureWisp() {
    if (cachedWispURL) {
      try {
        await checkWisp(cachedWispURL);
        return cachedWispURL;
      } catch (e) {
        cachedWispURL = null;
      }
    }
    var candidates = wispCandidates();
    var lastError = null;
    for (var i = 0; i < candidates.length; i++) {
      var candidate = candidates[i];
      try {
        await checkWisp(candidate);
        cachedWispURL = candidate;
        return candidate;
      } catch (err) {
        lastError = err;
      }
    }
    throw lastError
      ? new Error(
          "Could not connect to a browsing server. Tried " +
            candidates.length +
            " Wisp endpoints (" +
            candidates.join(", ") +
            "): " +
            lastError.message,
        )
      : new Error("Could not connect to any browsing server.");
  }

  async function waitForWorker(registration, engineName) {
    engineName = engineName || "Browsing engine v2";
    var worker = registration.active || registration.installing || registration.waiting;
    if (!worker) throw new Error(engineName + " did not register a service worker.");
    if (worker.state === "activated") return worker;

    return new Promise(function (resolve, reject) {
      var timer = setTimeout(function () {
        worker.removeEventListener("statechange", changed);
        reject(new Error(engineName + " service worker activation timed out."));
      }, 12000);
      function changed() {
        if (worker.state === "activated") {
          clearTimeout(timer);
          worker.removeEventListener("statechange", changed);
          resolve(registration.active || worker);
        } else if (worker.state === "redundant") {
          clearTimeout(timer);
          worker.removeEventListener("statechange", changed);
          reject(new Error(engineName + " service worker became redundant."));
        }
      }
      worker.addEventListener("statechange", changed);
      changed();
    });
  }

  function initializeV1() {
    if (v1Ready) return v1Ready;
    v1Ready = (async function () {
      if (!serviceWorkersAllowed())
        throw new Error("Use localhost or HTTPS to open this page.");
      if (!window[ENGINE_NS + "LoadController"])
        await loadScript("/rt/engine.js");
      if (!window.BareMux) await loadScript("/baremux/index.js");
      v1Controller = new (window[ENGINE_NS + "LoadController"]().ScramjetController)({
        prefix: "/proxy/",
        files: {
          all: APP.resolveUrl("/rt/engine.js"),
          sync: APP.resolveUrl("/rt/sync.js"),
          wasm: APP.resolveUrl("/rt/core.wasm"),
        },
      });
      await v1Controller.init();
      await registerRootWorker("Browser");
      var url = await ensureWisp();
      var connection = new BareMux.BareMuxConnection(APP.resolveUrl("/baremux/worker.js"));
      await connection.setTransport(APP.resolveUrl("/js/transport.mjs"), [{ wisp: url }]);
      return v1Controller;
    })().catch(function (error) {
      v1Ready = null;
      throw error;
    });
    return v1Ready;
  }

  function initializeV2() {
    if (v2Ready) return v2Ready;
    v2Ready = (async function () {
      if (!serviceWorkersAllowed())
        throw new Error("Use localhost or HTTPS to open this page.");
      if (!window[ENGINE_NS])
        await loadScript("/rt2/bundle.js");
      if (!window[ENGINE_NS + "Controller"])
        await loadScript("/rctl/api.js");
      var url = await ensureWisp();
      var Transport = await window.SlipstreamV2TransportReady;
      if (!Transport) throw new Error("Browsing engine v2 transport is unavailable.");
      var transport = new Transport({ wisp: url });
      var registration = await navigator.serviceWorker.register(APP.resolveUrl("/proxy-v2/sw.js"), {
        scope: "/proxy-v2/",
        updateViaCache: "none",
      });
      var serviceworker = await waitForWorker(registration);
      v2Controller = new window[ENGINE_NS + "Controller"].Controller({
        serviceworker: serviceworker,
        transport: transport,
        config: {
          prefix: "/proxy-v2/",
          [ENGINE_NS.slice(1) + "Path"]: APP.resolveUrl("/rt2/bundle.js"),
          injectPath: APP.resolveUrl("/rctl/inject.js"),
          wasmPath: APP.resolveUrl("/rt2/core.wasm"),
        },
      });
      await v2Controller.wait();
      return v2Controller;
    })().catch(function (error) {
      v2Ready = null;
      throw error;
    });
    return v2Ready;
  }

  function initializeSherpa() {
    if (sherpaReady) return sherpaReady;
    sherpaReady = (async function () {
      if (!serviceWorkersAllowed())
        throw new Error("Use localhost or HTTPS to open this page.");
      if (!window.$sherpaLoadController)
        await loadScript("/sherpa/sherpa.all.js");
      if (!window.BareMux) await loadScript("/baremux/index.js");
      var url = await ensureWisp();
      var registration = await navigator.serviceWorker.register(
        APP.resolveUrl("/proxy-sherpa/sw.js"),
        {
          scope: "/proxy-sherpa/",
          updateViaCache: "none",
        },
      );
      await waitForWorker(registration, "Sherpa");
      var SherpaController = window.$sherpaLoadController().SherpaController;
      sherpaController = new SherpaController({
        prefix: "/proxy-sherpa/",
        files: {
          all: APP.resolveUrl("/sherpa/sherpa.all.js"),
          sync: APP.resolveUrl("/sherpa/sherpa.sync.js"),
          wasm: APP.resolveUrl("/sherpa/sherpa.wasm.wasm"),
        },
      });
      await sherpaController.init();
      var connection = new BareMux.BareMuxConnection(APP.resolveUrl("/baremux/worker.js"));
      await connection.setTransport(APP.resolveUrl("/js/transport.mjs"), [{ wisp: url }]);
      return sherpaController;
    })().catch(function (error) {
      sherpaReady = null;
      throw error;
    });
    return sherpaReady;
  }

  function initializeUltraviolet() {
    if (ultravioletReady) return ultravioletReady;
    ultravioletReady = (async function () {
      if (!serviceWorkersAllowed())
        throw new Error("Use localhost or HTTPS to open this page.");
      if (!window.Ultraviolet)
        await loadScript("/uv/uv.bundle.js");
      if (!window["__uv$config"])
        await loadScript("/uv/uv.config.js");
      if (!window.BareMux)
        await loadScript("/baremux/index.js");
      var url = await ensureWisp();
      await registerRootWorker("Ultraviolet");
      var connection = new BareMux.BareMuxConnection(APP.resolveUrl("/baremux/worker.js"));
      await connection.setTransport(APP.resolveUrl("/epoxy/index.mjs"), [{ wisp: url }]);
    })().catch(function (error) {
      ultravioletReady = null;
      throw error;
    });
    return ultravioletReady;
  }

  function initializeDynamic() {
    if (dynamicReady) return dynamicReady;
    dynamicReady = (async function () {
      if (!serviceWorkersAllowed())
        throw new Error("Use localhost or HTTPS to open this page.");
      if (!window.Ultraviolet)
        await loadScript("/uv/uv.bundle.js");
      if (!window["__uv$config"])
        await loadScript("/uv/uv.config.js");
      if (!window.BareMux)
        await loadScript("/baremux/index.js");
      var url = await ensureWisp();
      await registerRootWorker("Dynamic");
      var connection = new BareMux.BareMuxConnection(APP.resolveUrl("/baremux/worker.js"));
      await connection.setTransport(APP.resolveUrl("/epoxy/index.mjs"), [{ wisp: url }]);
    })().catch(function (error) {
      dynamicReady = null;
      throw error;
    });
    return dynamicReady;
  }

  function initializeAero() {
    if (aeroReady) return aeroReady;
    aeroReady = (async function () {
      if (!serviceWorkersAllowed())
        throw new Error("Use localhost or HTTPS to open this page.");
      if (!window.Ultraviolet)
        await loadScript("/uv/uv.bundle.js");
      if (!window["__uv$config"])
        await loadScript("/uv/uv.config.js");
      if (!window.BareMux)
        await loadScript("/baremux/index.js");
      var url = await ensureWisp();
      await registerRootWorker("Aero");
      var connection = new BareMux.BareMuxConnection(APP.resolveUrl("/baremux/worker.js"));
      await connection.setTransport(APP.resolveUrl("/epoxy/index.mjs"), [{ wisp: url }]);
    })().catch(function (error) {
      aeroReady = null;
      throw error;
    });
    return aeroReady;
  }

  function initializeHolyWisp() {
    if (holyWispReady) return holyWispReady;
    holyWispReady = (async function () {
      if (!serviceWorkersAllowed())
        throw new Error("Use localhost or HTTPS to open this page.");
      if (!window.Ultraviolet)
        await loadScript("/uv/uv.bundle.js");
      if (!window["__uv$config"])
        await loadScript("/uv/uv.config.js");
      if (!window.BareMux)
        await loadScript("/baremux/index.js");
      var url = await ensureWisp();
      await registerRootWorker("HolyWisp");
      var connection = new BareMux.BareMuxConnection(APP.resolveUrl("/baremux/worker.js"));
      await connection.setTransport(APP.resolveUrl("/epoxy/index.mjs"), [{ wisp: url }]);
    })().catch(function (error) {
      holyWispReady = null;
      throw error;
    });
    return holyWispReady;
  }

  async function initialize() {
    var requestedEngine = activeEngine || preferredEngine;
    if (requestedEngine === "v1") {
      activeEngine = "v1";
      return initializeV1();
    }
    if (requestedEngine === "ultraviolet") {
      activeEngine = "ultraviolet";
      return initializeUltraviolet();
    }
    if (requestedEngine === "dynamic") {
      activeEngine = "dynamic";
      return initializeDynamic();
    }
    if (requestedEngine === "aero") {
      activeEngine = "aero";
      return initializeAero();
    }
    if (requestedEngine === "holywisp") {
      activeEngine = "holywisp";
      return initializeHolyWisp();
    }
    if (requestedEngine === "fusion") {
      try {
        var controller = await initializeV2();
        activeEngine = "v2";
        return controller;
      } catch (e2) {
        try {
          await initializeUltraviolet();
          activeEngine = "ultraviolet";
          return;
        } catch (eUv) {
          try {
            await initializeDynamic();
            activeEngine = "dynamic";
            return;
          } catch (eDyn) {
            try {
              await initializeAero();
              activeEngine = "aero";
              return;
            } catch (eAero) {
              try {
                await initializeHolyWisp();
                activeEngine = "holywisp";
                return;
              } catch (eHw) {
                try {
                  var sherpa = await initializeSherpa();
                  activeEngine = "sherpa";
                  return sherpa;
                } catch (eSherpa) {
                  var v1 = await initializeV1();
                  activeEngine = "v1";
                  return v1;
                }
              }
            }
          }
        }
      }
    }
    if (requestedEngine === "sherpa") {
      try {
        var sherpa = await initializeSherpa();
        activeEngine = "sherpa";
        return sherpa;
      } catch (sherpaError) {
        console.warn("Sherpa failed to initialize; trying the v1 backup.", sherpaError);
        activeEngine = "v1";
        try {
          return await initializeV1();
        } catch (v1Error) {
          activeEngine = null;
          throw new Error(
            "Sherpa failed (" + sherpaError.message + ") and its v1 backup also failed (" + v1Error.message + ").",
            { cause: v1Error },
          );
        }
      }
    }
    try {
      var controller = await initializeV2();
      activeEngine = "v2";
      return controller;
    } catch (v2Error) {
      console.warn("Browsing engine v2 failed to initialize; trying the v1 backup.", v2Error);
      activeEngine = "v1";
      try {
        return await initializeV1();
      } catch (v1Error) {
        activeEngine = null;
        throw new Error(
          "Browsing engine v2 failed (" + v2Error.message + ") and its v1 backup also failed (" + v1Error.message + ").",
          { cause: v1Error },
        );
      }
    }
  }

  function createV2Frame(element) {
    var listeners = [];
    var ManagedPlugin = window[ENGINE_NS + "Controller"].ManagedPlugin;
    class UrlWatcher extends ManagedPlugin {
      constructor() {
        super("abyss-url-watcher", []);
      }
      install(frame) {
        this.frame = frame;
        this.tap(frame.hooks.init.post, (context) => {
          if (!context.isTopLevel) return;
          var notify = () => {
            listeners.slice().forEach(function (listener) {
              listener({ url: context.client.url.href });
            });
          };
          notify();
          this.tap(context.client.hooks.lifecycle.navigate, (_, props) => {
            listeners.slice().forEach(function (listener) {
              listener({ url: props.url });
            });
          });
          context.window.addEventListener("hashchange", notify, { capture: true });
        });
      }
    }

    class ProxyPopupPlugin extends ManagedPlugin {
      constructor() { super("abyss-proxy-popups", []); }
      install(frame) {
        super.install(frame);
        this.tap(frame.hooks.init.post, (context) => {
          if (!context.isTopLevel) return;
          var bridge = context.window.parent && context.window.parent.SlipstreamPopupBridge;
          if (bridge && typeof bridge.installWindow === "function")
            bridge.installWindow(
              context.window,
              function () { return context.client.url.href; },
              function (url) { return context.client.unrewriteUrl(url); }
            );
        });
      }
    }
    var frame = v2Controller.createFrame(element, {
      plugins: [new UrlWatcher(), new ProxyPopupPlugin()],
    });
    return {
      go: function (url) { return frame.go(url); },
      back: function () { return frame.back(); },
      forward: function () { return frame.forward(); },
      reload: function () { return frame.reload(); },
      addEventListener: function (type, listener) {
        if (type === "urlchange") listeners.push(listener);
        else element.addEventListener(type, listener);
      },
    };
  }

  function createUltravioletFrame(element) {
    var config = window["__uv$config"];
    if (!config)
      throw new Error("Ultraviolet configuration is unavailable.");
    var listeners = [];
    var watchedWindow;
    function notify() {
      var pathname = element.contentWindow.location.pathname;
      if (!pathname.startsWith(config.prefix)) return;
      var url = config.decodeUrl(pathname.slice(config.prefix.length));
      listeners.slice().forEach(function (listener) {
        listener({ url: url });
      });
    }
    element.addEventListener("load", function () {
      var contentWindow = element.contentWindow;
      if (contentWindow !== watchedWindow) {
        watchedWindow = contentWindow;
        contentWindow.addEventListener("hashchange", notify);
        contentWindow.addEventListener("popstate", notify);
      }
      notify();
    });
    return {
      go: function (url) {
        element.src = config.prefix + config.encodeUrl(url);
        return url;
      },
      back: function () { return element.contentWindow.history.back(); },
      forward: function () { return element.contentWindow.history.forward(); },
      reload: function () { return element.contentWindow.location.reload(); },
      addEventListener: function (type, listener) {
        if (type === "urlchange") listeners.push(listener);
        else element.addEventListener(type, listener);
      },
    };
  }

  function decorateFrame(client, element, initialUrl) {
    var currentUrl = String(initialUrl || "");
    var unrewrite = client && typeof client.unrewriteUrl === "function"
      ? function (url) { return client.unrewriteUrl(url); }
      : null;
    if (!unrewrite && ["ultraviolet", "dynamic", "aero", "holywisp"].includes(activeEngine)) {
      var uvConfig = window["__uv$config"];
      if (uvConfig && typeof uvConfig.decodeUrl === "function")
        unrewrite = function (value) {
          try {
            var parsed = new URL(value, location.href);
            if (parsed.pathname.startsWith(uvConfig.prefix))
              return uvConfig.decodeUrl(parsed.pathname.slice(uvConfig.prefix.length));
          } catch (_) {}
          return value;
        };
    }
    if (!unrewrite && activeEngine === "v1" && v1Controller) {
      var decode = v1Controller.decodeUrl || v1Controller.unrewriteUrl;
      if (typeof decode === "function") unrewrite = function (url) { return decode.call(v1Controller, url); };
    }
    if (window.SlipstreamPopupBridge && element)
      window.SlipstreamPopupBridge.installFrame(element, function () { return currentUrl; }, unrewrite);
    var originalGo = client && client.go;
    if (typeof originalGo === "function") client.go = function (url) {
      currentUrl = String(url || currentUrl);
      return originalGo.call(client, url);
    };
    return client;
  }

  window.SlipstreamProxy = {
    getEngine: function () {
      return activeEngine || preferredEngine;
    },
    setEngine: function (engine) {
      if (!["v1", "v2", "sherpa", "ultraviolet", "dynamic", "aero", "holywisp", "fusion", "firefox"].includes(engine))
        throw new Error("Choose the v1 or v2 engine, Sherpa, Ultraviolet, Dynamic, Aero, HolyWisp, Fusion, or Firefox.");
      preferredEngine = engine;
      activeEngine = null;
      window.UBGUI?.lsSet("abyss_proxy_engine", engine);
    },
    createFrame: async function (element, initialUrl) {
      await initialize();
      var client;
      var currentEng = activeEngine || preferredEngine;

      if (currentEng === "fusion") {
        console.log("[Omni-Fusion Engine] Optimizing and routing request across available proxy transports...");
      }

      if (activeEngine === "v1") {
        try { client = v1Controller.createFrame(element); } catch(e) {}
      }
      if (!client && ["ultraviolet", "dynamic", "aero", "holywisp"].includes(activeEngine)) {
        try { client = createUltravioletFrame(element); } catch(e) {}
      }
      if (!client && activeEngine === "sherpa") {
        try { client = sherpaController.createFrame(element); } catch(e) {}
      }

      // Default / Fusion auto-optimizing cascade
      if (!client) {
        try {
          client = createV2Frame(element);
          activeEngine = "v2";
        } catch (v2Err) {
          console.warn("[Omni-Fusion] v2 transport failed, cascading to Ultraviolet...", v2Err);
          try {
            await initializeUltraviolet();
            client = createUltravioletFrame(element);
            activeEngine = "ultraviolet";
          } catch (uvErr) {
            console.warn("[Omni-Fusion] Ultraviolet failed, cascading to Sherpa...", uvErr);
            try {
              await initializeSherpa();
              client = sherpaController.createFrame(element);
              activeEngine = "sherpa";
            } catch (sherpaErr) {
              console.warn("[Omni-Fusion] Sherpa failed, cascading to v1 backup...", sherpaErr);
              await initializeV1();
              client = v1Controller.createFrame(element);
              activeEngine = "v1";
            }
          }
        }
      }
      return decorateFrame(client, element, initialUrl);
    },
  };
})();
