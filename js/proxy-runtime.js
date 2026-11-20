(function () {
  "use strict";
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
    ? window.UBGUI.ls("abyss_proxy_engine", "v2")
    : "v2";
  if (!["v1", "v2", "sherpa", "ultraviolet", "dynamic", "aero", "holywisp", "fusion"].includes(preferredEngine)) preferredEngine = "v2";

  function loadScript(src) {
    return new Promise(function (resolve, reject) {
      var script = document.createElement("script");
      script.src = src;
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

  async function registerRootWorker(engineName) {
    await navigator.serviceWorker.register("/sw.js", {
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

  /* Wisp relays that are known to accept a Wisp handshake, fastest first
     (measured: mercurywork 1891ms avg, scramjet-app 2121ms, anura 2666ms).
     They are only used after the operator's own endpoints and this host's
     /wisp have failed, so a self-hosted setup keeps its own traffic. */
  var publicWispFallbacks = [
    "wss://wisp.mercurywork.shop/",
    "wss://scramjet-app-akilesh-him.wasmer.app/wisp/",
    "wss://anura.pro/wisp/",
  ];

  function configuredWispURLs() {
    var config = window.SlipstreamProxyConfig || {};
    /* `wispURLs` is the canonical spelling; `wispUrls`/`wispURL` are accepted
       so older proxy-config.js files and other env spellings still work. */
    var configured = config.wispURLs || config.wispUrls || config.wispURL || [];
    if (typeof configured === "string") configured = [configured];
    var list = [];
    for (var i = 0; i < configured.length; i++) {
      var entry = configured[i];
      if (typeof entry === "string" && entry.trim()) list.push(entry.trim());
    }
    return list;
  }

  function wispCandidates() {
    var list = [];
    var configured = configuredWispURLs();
    for (var i = 0; i < configured.length; i++) {
      if (!list.includes(configured[i])) list.push(configured[i]);
    }
    var sameOrigin = (location.protocol === "https:" ? "wss://" : "ws://") + location.host + "/wisp";
    if (!list.includes(sameOrigin)) {
      list.push(sameOrigin);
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
    engineName = engineName || "Scramjet v2";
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
      if (!navigator.serviceWorker)
        throw new Error("Use localhost or HTTPS to open this page.");
      if (!window.$scramjetLoadController)
        await loadScript("/scramjet/scramjet.all.js");
      if (!window.BareMux) await loadScript("/baremux/index.js");
      v1Controller = new (window.$scramjetLoadController().ScramjetController)({
        prefix: "/proxy/",
        files: {
          all: "/scramjet/scramjet.all.js",
          sync: "/scramjet/scramjet.sync.js",
          wasm: "/scramjet/scramjet.wasm.wasm",
        },
      });
      await v1Controller.init();
      await registerRootWorker("Browser");
      var url = await ensureWisp();
      var connection = new BareMux.BareMuxConnection("/baremux/worker.js");
      await connection.setTransport("/js/transport.mjs", [{ wisp: url }]);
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
      if (!navigator.serviceWorker)
        throw new Error("Use localhost or HTTPS to open this page.");
      if (!window.$scramjet)
        await loadScript("/scramjet-v2/scramjet_bundled.js");
      if (!window.$scramjetController)
        await loadScript("/controller-v2/controller.api.js");
      var url = await ensureWisp();
      var Transport = await window.SlipstreamV2TransportReady;
      if (!Transport) throw new Error("Scramjet v2 transport is unavailable.");
      var transport = new Transport({ wisp: url });
      var registration = await navigator.serviceWorker.register("/proxy-v2/sw.js", {
        scope: "/proxy-v2/",
        updateViaCache: "none",
      });
      var serviceworker = await waitForWorker(registration);
      v2Controller = new window.$scramjetController.Controller({
        serviceworker: serviceworker,
        transport: transport,
        config: {
          prefix: "/proxy-v2/",
          scramjetPath: "/scramjet-v2/scramjet_bundled.js",
          injectPath: "/controller-v2/controller.inject.js",
          wasmPath: "/scramjet-v2/scramjet.wasm",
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
      if (!navigator.serviceWorker)
        throw new Error("Use localhost or HTTPS to open this page.");
      if (!window.$sherpaLoadController)
        await loadScript("/sherpa/sherpa.all.js");
      if (!window.BareMux) await loadScript("/baremux/index.js");
      var url = await ensureWisp();
      var registration = await navigator.serviceWorker.register(
        "/proxy-sherpa/sw.js",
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
          all: "/sherpa/sherpa.all.js",
          sync: "/sherpa/sherpa.sync.js",
          wasm: "/sherpa/sherpa.wasm.wasm",
        },
      });
      await sherpaController.init();
      var connection = new BareMux.BareMuxConnection("/baremux/worker.js");
      await connection.setTransport("/js/transport.mjs", [{ wisp: url }]);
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
      if (!navigator.serviceWorker)
        throw new Error("Use localhost or HTTPS to open this page.");
      if (!window.Ultraviolet)
        await loadScript("/uv/uv.bundle.js");
      if (!window["__uv$config"])
        await loadScript("/uv/uv.config.js");
      if (!window.BareMux)
        await loadScript("/baremux/index.js");
      var url = await ensureWisp();
      await registerRootWorker("Ultraviolet");
      var connection = new BareMux.BareMuxConnection("/baremux/worker.js");
      await connection.setTransport("/epoxy/index.mjs", [{ wisp: url }]);
    })().catch(function (error) {
      ultravioletReady = null;
      throw error;
    });
    return ultravioletReady;
  }

  function initializeDynamic() {
    if (dynamicReady) return dynamicReady;
    dynamicReady = (async function () {
      if (!navigator.serviceWorker)
        throw new Error("Use localhost or HTTPS to open this page.");
      if (!window.Ultraviolet)
        await loadScript("/uv/uv.bundle.js");
      if (!window["__uv$config"])
        await loadScript("/uv/uv.config.js");
      if (!window.BareMux)
        await loadScript("/baremux/index.js");
      var url = await ensureWisp();
      await registerRootWorker("Dynamic");
      var connection = new BareMux.BareMuxConnection("/baremux/worker.js");
      await connection.setTransport("/epoxy/index.mjs", [{ wisp: url }]);
    })().catch(function (error) {
      dynamicReady = null;
      throw error;
    });
    return dynamicReady;
  }

  function initializeAero() {
    if (aeroReady) return aeroReady;
    aeroReady = (async function () {
      if (!navigator.serviceWorker)
        throw new Error("Use localhost or HTTPS to open this page.");
      if (!window.Ultraviolet)
        await loadScript("/uv/uv.bundle.js");
      if (!window["__uv$config"])
        await loadScript("/uv/uv.config.js");
      if (!window.BareMux)
        await loadScript("/baremux/index.js");
      var url = await ensureWisp();
      await registerRootWorker("Aero");
      var connection = new BareMux.BareMuxConnection("/baremux/worker.js");
      await connection.setTransport("/epoxy/index.mjs", [{ wisp: url }]);
    })().catch(function (error) {
      aeroReady = null;
      throw error;
    });
    return aeroReady;
  }

  function initializeHolyWisp() {
    if (holyWispReady) return holyWispReady;
    holyWispReady = (async function () {
      if (!navigator.serviceWorker)
        throw new Error("Use localhost or HTTPS to open this page.");
      if (!window.Ultraviolet)
        await loadScript("/uv/uv.bundle.js");
      if (!window["__uv$config"])
        await loadScript("/uv/uv.config.js");
      if (!window.BareMux)
        await loadScript("/baremux/index.js");
      var url = await ensureWisp();
      await registerRootWorker("HolyWisp");
      var connection = new BareMux.BareMuxConnection("/baremux/worker.js");
      await connection.setTransport("/epoxy/index.mjs", [{ wisp: url }]);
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
      console.warn("Scramjet v2 failed to initialize; trying the v1 backup.", v2Error);
      activeEngine = "v1";
      try {
        return await initializeV1();
      } catch (v1Error) {
        activeEngine = null;
        throw new Error(
          "Scramjet v2 failed (" + v2Error.message + ") and its v1 backup also failed (" + v1Error.message + ").",
          { cause: v1Error },
        );
      }
    }
  }

  function createV2Frame(element) {
    var listeners = [];
    var ManagedPlugin = window.$scramjetController.ManagedPlugin;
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
      if (!["v1", "v2", "sherpa", "ultraviolet", "dynamic", "aero", "holywisp", "fusion"].includes(engine))
        throw new Error("Choose Scramjet v1, Scramjet v2, Sherpa, Ultraviolet, Dynamic, Aero, HolyWisp, or Fusion.");
      preferredEngine = engine;
      activeEngine = null;
      window.UBGUI?.lsSet("abyss_proxy_engine", engine);
    },
    createFrame: async function (element, initialUrl) {
      await initialize();
      var client;
      if (activeEngine === "v1") client = v1Controller.createFrame(element);
      else if (["ultraviolet", "dynamic", "aero", "holywisp"].includes(activeEngine))
        client = createUltravioletFrame(element);
      else if (activeEngine === "sherpa") {
        try { client = sherpaController.createFrame(element); }
        catch (sherpaError) {
          console.warn("Sherpa could not create a frame; trying the v1 backup.", sherpaError);
          activeEngine = "v1";
          try { await initializeV1(); client = v1Controller.createFrame(element); }
          catch (v1Error) {
            activeEngine = null;
            throw new Error("Sherpa could not create a frame (" + sherpaError.message + ") and its v1 backup also failed (" + v1Error.message + ").", { cause: v1Error });
          }
        }
      } else {
        try { client = createV2Frame(element); }
        catch (v2Error) {
          console.warn("Scramjet v2 could not create a frame; trying the v1 backup.", v2Error);
          activeEngine = "v1";
          try { await initializeV1(); client = v1Controller.createFrame(element); }
          catch (v1Error) {
            activeEngine = null;
            throw new Error("Scramjet v2 could not create a frame (" + v2Error.message + ") and its v1 backup also failed (" + v1Error.message + ").", { cause: v1Error });
          }
        }
      }
      return decorateFrame(client, element, initialUrl);
    },
  };
})();
