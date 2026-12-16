(function () {
  "use strict";

  var APP = window.APP_ENV || { isStandalone: false, base: "", resolveUrl: function (p) { return p; }, resolveWebSocket: function (u) { return u; } };
  var standalone = !!APP.isStandalone;

  var ENGINE_NS = "$" + "scram" + "jet";

  var BARE_MUX_TRANSPORT = "/browser/epoxy-baremux.mjs";
  var v1Ready;
  var v1Controller;
  var v2Ready;
  var v2Controller;
  var v2TransportClass;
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
  if (!["v1", "v2", "sherpa", "ultraviolet", "dynamic", "aero", "holywisp", "fusion", "proxykit", "firefox", "direct"].includes(preferredEngine)) preferredEngine = "fusion";

  if (standalone) preferredEngine = "direct";

  function loadScript(src) {
    return new Promise(function (resolve, reject) {
      var script = document.createElement("script");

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

  function serviceWorkersAllowed() {
    if (standalone) return false;
    try {
      var nav =
        (typeof window !== "undefined" && window.navigator) ||
        (typeof navigator !== "undefined" ? navigator : null);
      return !!(nav && "serviceWorker" in nav && APP.canUseServiceWorker !== false);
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
      var timer = setTimeout(function () { finish(new Error("The browsing server did not respond. Check the WebSocket route.")); }, 4000);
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
        if (typeof event.data === "string") finish(new Error("The browsing endpoint returned an unexpected handshake."));
        else finish();
      };
      socket.onerror = socket.onclose = function () {
        finish(new Error("Could not connect to the browsing server. The host must route WebSocket requests."));
      };
    });
  }

  var publicWispFallbacks = [
    "wss://anura.pro/wisp/",
    "wss://wisp.mercurywork.shop/",
  ];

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

    var hostname = location.hostname || String(location.host || "").split(":")[0];
    if (!standalone && (location.protocol === "https:" || /^(localhost|127\.0\.0\.1|\[::1\])$/.test(hostname))) {
      var sameOrigin = (location.protocol === "https:" ? "wss://" : "ws://") + (location.host || hostname) + "/wisp";
      if (!list.includes(sameOrigin)) {
        list.push(sameOrigin);
      }
    }

    for (var j = 0; j < publicWispFallbacks.length; j++) {
      if (!list.includes(publicWispFallbacks[j])) list.push(publicWispFallbacks[j]);
    }
    return list;
  }

  var cachedWispURL = null;

  var failedWisps = Object.create(null);

  async function ensureWisp() {
    if (cachedWispURL) {
      if (failedWisps[cachedWispURL]) {
        cachedWispURL = null;
      } else {
        try {
          await checkWisp(cachedWispURL);
          return cachedWispURL;
        } catch (e) {
          cachedWispURL = null;
        }
      }
    }
    var candidates = wispCandidates().filter(function (url) {
      return !failedWisps[url];
    });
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
            " browsing servers (" +
            candidates.join(", ") +
            "): " +
            lastError.message,
        )
      : new Error("Could not connect to any browsing server.");
  }

  function isGoogleAuthUrl(url) {
    try {
      var host = new URL(String(url || "")).hostname.toLowerCase();
      return /(^|\.)google\.[a-z]{2,}(\.[a-z]{2,})?$/.test(host);
    } catch (_) {
      return false;
    }
  }

  function relayDropped(text) {
    return /^\s*Internal Service Worker Error:\s*Error:/i.test(text);
  }

  function searchBlocked(url, html) {
    if (!isGoogleAuthUrl(url)) return false;
    if (/\/(sorry\/index|httpservice\/retry)/i.test(String(url))) return true;
    return /httpservice\/retry|emsg=SG_REL|Please click here if you are not redirected/i.test(
      String(html || "").slice(0, 40000),
    );
  }

  function googleSearchQuery(url) {
    var parsed;
    try {
      parsed = new URL(String(url || ""));
    } catch (_) {
      return "";
    }
    if (!isGoogleAuthUrl(parsed.href)) return "";
    if (!/\/(search|sorry\/index|httpservice\/retry)/i.test(parsed.pathname)) return "";
    var query = "";
    var cont = parsed.searchParams.get("continue");
    if (cont) {
      try {
        query = new URL(cont).searchParams.get("q") || "";
      } catch (_) {}
    }

    if (!query && !/\/sorry\/index/i.test(parsed.pathname))
      query = parsed.searchParams.get("q") || "";
    query = String(query || "").trim();
    if (!query || query.length > 300) return "";
    if (/^Eg[A-Za-z0-9_-]{10,}$/.test(query)) return "";
    return query;
  }

  function searchFallbackUrl(query) {
    return "https://www.bing.com/search?q=" + encodeURIComponent(query);
  }

  var rotatingWisp = null;

  function rotateAway(retry, reason) {
    if (rotatingWisp || !cachedWispURL || !v2Controller || !v2TransportClass) return;
    var rejected = cachedWispURL;
    failedWisps[rejected] = true;
    cachedWispURL = null;
    rotatingWisp = (async function () {
      var next;
      try {
        next = await ensureWisp();
      } catch (error) {

        failedWisps = Object.create(null);
        console.warn(
          "[Slipstream] Every browsing server failed; leaving the page as it is.",
          error.message,
        );
        return;
      }
      v2Controller.setTransport(new v2TransportClass({ wisp: next }));
      console.warn(
        "[Slipstream] " +
          (reason === "google" ? "Google rejected " : "Request dropped by ") +
          rejected +
          "; switching to " +
          next +
          ".",
      );
      window.dispatchEvent(
        new CustomEvent("slipstream-wisp-changed", {
          detail: { from: rejected, to: next, reason: reason },
        }),
      );
      try {
        retry();
      } catch (error) {
        console.warn("[Slipstream] Retrying through " + next + " failed.", error);
      }
    })().finally(function () {
      rotatingWisp = null;
    });
  }

  function checkRelayFailure(element, retryUrl, retry, expected) {
    if (activeEngine !== "v2") return;
    if (expected && expected !== cachedWispURL) return;
    var google = isGoogleAuthUrl(retryUrl);
    var text = "";
    try {
      var body = element && element.contentDocument && element.contentDocument.body;
      if (!body) return;

      if (!google && body.childElementCount > 3) return;
      text = String(body.innerText || "").slice(0, 400);
    } catch (_) {
      return;
    }
    if (relayDropped(text)) {
      rotateAway(retry, "relay");
      return;
    }
    if (google && /may not be secure/i.test(text)) rotateAway(retry, "google");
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
      await connection.setTransport(APP.resolveUrl("/browser/transport.mjs"), [{ wisp: url }]);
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
      v2TransportClass = Transport;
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

  var SHERPA_STORES = [
    "config",
    "cookies",
    "redirectTrackers",
    "referrerPolicies",
    "publicSuffixList",
  ];

  function seedSherpaDatabase(rebuilt) {
    return new Promise(function (resolve) {
      var request;
      try {
        if (typeof indexedDB === "undefined") return resolve();
        request = indexedDB.open("$sherpa", 1);
      } catch (_) {
        return resolve();
      }
      request.onupgradeneeded = function () {
        var db = request.result;
        for (var i = 0; i < SHERPA_STORES.length; i++)
          if (!db.objectStoreNames.contains(SHERPA_STORES[i]))
            db.createObjectStore(SHERPA_STORES[i]);
      };
      request.onerror = function () {
        resolve();
      };
      request.onblocked = function () {
        resolve();
      };
      request.onsuccess = function () {
        var db = request.result;
        var missing = SHERPA_STORES.filter(function (name) {
          return !db.objectStoreNames.contains(name);
        });
        db.close();
        if (!missing.length || rebuilt) return resolve();
        var drop = indexedDB.deleteDatabase("$sherpa");
        drop.onsuccess = function () {
          seedSherpaDatabase(true).then(resolve);
        };
        drop.onerror = drop.onblocked = function () {
          resolve();
        };
      };
    });
  }

  function initializeSherpa() {
    if (sherpaReady) return sherpaReady;
    sherpaReady = (async function () {
      if (!serviceWorkersAllowed())
        throw new Error("Use localhost or HTTPS to open this page.");
      if (!window.$sherpaLoadController)
        await loadScript("/sherpa/sherpa.all.js");
      if (!window.BareMux) await loadScript("/baremux/index.js");
      await seedSherpaDatabase();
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
      await connection.setTransport(APP.resolveUrl("/browser/transport.mjs"), [{ wisp: url }]);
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
      await connection.setTransport(APP.resolveUrl(BARE_MUX_TRANSPORT), [{ wisp: url }]);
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
      await connection.setTransport(APP.resolveUrl(BARE_MUX_TRANSPORT), [{ wisp: url }]);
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
      await connection.setTransport(APP.resolveUrl(BARE_MUX_TRANSPORT), [{ wisp: url }]);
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
      await connection.setTransport(APP.resolveUrl(BARE_MUX_TRANSPORT), [{ wisp: url }]);
    })().catch(function (error) {
      holyWispReady = null;
      throw error;
    });
    return holyWispReady;
  }

  async function initialize() {
    if (standalone) {
      activeEngine = "direct";
      return null;
    }
    var requestedEngine = activeEngine || preferredEngine;
    async function startOne(id, label, init) {
      try {
        var ready = await init();
        activeEngine = id;
        return ready;
      } catch (error) {
        activeEngine = null;
        throw new Error(label + " could not start: " + ((error && error.message) || error), { cause: error });
      }
    }
    if (requestedEngine === "proxykit") {
      activeEngine = "proxykit";
      return null;
    }
    if (requestedEngine === "firefox") {
      activeEngine = "firefox";
      return null;
    }
    if (requestedEngine === "v1") return startOne("v1", "Scramjet v1", initializeV1);
    if (requestedEngine === "v2") return startOne("v2", "Scramjet v2", initializeV2);
    if (requestedEngine === "ultraviolet") return startOne("ultraviolet", "Ultraviolet", initializeUltraviolet);
    if (requestedEngine === "dynamic") return startOne("dynamic", "Dynamic", initializeDynamic);
    if (requestedEngine === "aero") return startOne("aero", "Aero", initializeAero);
    if (requestedEngine === "holywisp") return startOne("holywisp", "HolyWisp", initializeHolyWisp);
    if (requestedEngine === "sherpa") return startOne("sherpa", "Sherpa", initializeSherpa);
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
    activeEngine = "fusion";
    return null;
  }

  var DIRECT_BASES = (function () {
    var config = window.SlipstreamProxyConfig || {};
    var configured = config.proxyBases || config.directProxyBases || [];
    if (typeof configured === "string") configured = [configured];
    var list = [];
    for (var i = 0; i < configured.length; i++) {
      if (typeof configured[i] === "string" && /^https:\/\//i.test(configured[i]))
        list.push(configured[i].replace(/\/+$/, ""));
    }
    ["https://abyss-cc.pages.dev", "https://tardigrade-fr.pages.dev"].forEach(
      function (base) {
        if (!list.includes(base)) list.push(base);
      },
    );
    return list;
  })();
  var DIRECT_PREFIX = "/api/app-proxy/";
  var PROXYKIT_PREFIX = "/api/proxykit/proxy";
  var directBase = DIRECT_BASES[0];

  function directB64(text) {
    var bytes = new TextEncoder().encode(text);
    var binary = "";
    for (var i = 0; i < bytes.length; i++) binary += String.fromCharCode(bytes[i]);
    return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
  }

  function directB64Decode(value) {
    var padded = String(value).replace(/-/g, "+").replace(/_/g, "/");
    while (padded.length % 4) padded += "=";
    var binary = atob(padded);
    var bytes = new Uint8Array(binary.length);
    for (var i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
    return new TextDecoder().decode(bytes);
  }

  function directPath(url) {
    var parsed = new URL(String(url));
    return DIRECT_PREFIX + directB64(parsed.origin) + parsed.pathname + parsed.search;
  }

  function directUrl(url) {
    return directBase + directPath(url);
  }

  function directTarget(value) {
    var parsed;
    try {
      parsed = new URL(String(value || ""), directBase + "/");
    } catch (_) {
      return "";
    }
    if (
      parsed.pathname.indexOf(DIRECT_PREFIX) !== 0 ||
      parsed.origin !== new URL(directBase).origin
    )
      return parsed.href;
    var rest = parsed.pathname.slice(DIRECT_PREFIX.length);
    var slash = rest.indexOf("/");
    if (slash < 0) return "";
    var origin;
    try {
      origin = directB64Decode(rest.slice(0, slash));
    } catch (_) {
      return "";
    }
    if (!/^https?:\/\//i.test(origin)) return "";
    return origin + rest.slice(slash) + parsed.search + parsed.hash;
  }

  function directShim(pageUrl) {
    var base = JSON.stringify(pageUrl);
    var prefix = JSON.stringify(DIRECT_PREFIX);
    var host = JSON.stringify(directBase);
    return (
      "<script>(function(){" +
      "var BASE=" + base + ",PREFIX=" + prefix + ",HOST=" + host + ",DOC=" + JSON.stringify(directUrl(pageUrl)) + ";" +
      "function enc(t){var b=new TextEncoder().encode(t),s='';for(var i=0;i<b.length;i++)s+=String.fromCharCode(b[i]);" +
      "return btoa(s).replace(/\\+/g,'-').replace(/\\//g,'_').replace(/=+$/,'');}" +
      "function fix(u){if(typeof u!=='string'||!u||/^(#|data:|blob:|javascript:|mailto:|tel:|about:)/i.test(u))return u;" +
      "try{var x=new URL(u,BASE);if(x.protocol!=='http:'&&x.protocol!=='https:')return u;" +
      "if(x.href.indexOf(HOST+PREFIX)===0)return x.href;" +
      "return PREFIX+enc(x.origin)+x.pathname+x.search+x.hash;}catch(e){return u;}}" +
      "window.__abyssDirectResolve=fix;" +
      "try{var f=window.fetch;window.fetch=function(i,o){try{if(typeof i==='string')i=fix(i);" +
      "else if(i&&i.url){var n=fix(i.url);if(n!==i.url)i=new Request(n,i);}}catch(e){}" +
      "return f.call(this,i,o);};}catch(e){}" +
      "try{var xo=XMLHttpRequest.prototype.open;XMLHttpRequest.prototype.open=function(m,u){" +
      "var a=[].slice.call(arguments);a[1]=fix(a[1]);return xo.apply(this,a);};}catch(e){}" +
      "function hook(p,n){try{var d=Object.getOwnPropertyDescriptor(p,n);if(!d||!d.set)return;" +
      "Object.defineProperty(p,n,{configurable:true,enumerable:d.enumerable,get:d.get,set:function(v){return d.set.call(this,fix(v));}});}catch(e){}}" +
      "[[HTMLImageElement,'src'],[HTMLScriptElement,'src'],[HTMLLinkElement,'href'],[HTMLIFrameElement,'src'],[HTMLMediaElement,'src'],[HTMLSourceElement,'src'],[HTMLAnchorElement,'href']].forEach(function(x){hook(x[0].prototype,x[1]);});" +
      "document.addEventListener('click',function(e){" +
      "if(e.defaultPrevented||e.button!==0||e.metaKey||e.ctrlKey||e.shiftKey||e.altKey)return;" +
      "var a=e.target&&e.target.closest?e.target.closest('a[href]'):null;if(!a)return;" +
      "var h=a.getAttribute('href')||'';if(!h||/^(#|javascript:|mailto:|tel:)/i.test(h))return;" +
      "e.preventDefault();parent.postMessage({type:'abyss-browser',url:a.href},'*');},true);" +
      "document.addEventListener('submit',function(e){var frm=e.target;" +
      "if(!frm||String(frm.tagName||'').toUpperCase()!=='FORM')return;e.preventDefault();" +
      "var action=frm.getAttribute('action')||DOC;var method=String(frm.getAttribute('method')||'get').toLowerCase();" +
      "var url;try{url=new URL(action,document.baseURI);}catch(x){return;}" +
      "var pairs=[];try{new FormData(frm).forEach(function(v,k){if(typeof v==='string')pairs.push(encodeURIComponent(k)+'='+encodeURIComponent(v));});}catch(x){}" +
      "if(method==='post')parent.postMessage({type:'abyss-browser',url:url.href,method:'POST',body:pairs.join('&')},'*');" +
      "else{url.search=pairs.join('&');parent.postMessage({type:'abyss-browser',url:url.href},'*');}},true);" +
      "})();</script>"
    );
  }

  function directDocument(html, pageUrl, notice) {
    var out = String(html)

      .replace(/\x3cbase\b[^>]*>/gi, "")
      .replace(/<script\b[^>]*\bdata-abyss-sdk\b[^>]*>\s*<\/script>/gi, "")

      .replace(/<script>\(function\(\)\{var ORIGIN=[\s\S]*?<\/script>/i, "")
      .replace(
        /<meta\b[^>]*http-equiv\s*=\s*(["'])content-security-policy[^"']*\1[^>]*>/gi,
        "",
      );
    var injection = '<ba' + 'se href="' + directBase + '/">' + directShim(pageUrl);
    if (/<head\b[^>]*>/i.test(out))
      out = out.replace(/<head\b[^>]*>/i, function (match) {
        return match + injection;
      });
    else out = injection + out;
    if (notice) {
      var banner =
        '<div style="position:sticky;top:0;z-index:2147483647;padding:7px 12px;' +
        "font:13px/1.45 system-ui,sans-serif;background:#2a2318;color:#f0c98a;" +
        'border-bottom:1px solid #4a3a22">' +
        String(notice).replace(/[&<>"]/g, function (c) {
          return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c];
        }) +
        "</div>";
      if (/<body\b[^>]*>/i.test(out))
        out = out.replace(/<body\b[^>]*>/i, function (match) {
          return match + banner;
        });
      else out = banner + out;
    }
    return out;
  }

  function directErrorDocument(message, url) {
    var escape = function (value) {
      return String(value || "").replace(/[&<>"']/g, function (c) {
        return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
      });
    };
    return (
      '<!doctype html><meta charset="utf-8"><style>' +
      "html,body{height:100%;margin:0}body{display:flex;align-items:center;justify-content:center;" +
      "font:15px/1.6 system-ui,sans-serif;background:#141414;color:#e7e7e7;padding:32px;box-sizing:border-box}" +
      ".card{max-width:34em}.card h1{font-size:18px;margin:0 0 8px}.card p{margin:0 0 12px;color:#a9a9a9}" +
      ".card code{color:#f0a35e;word-break:break-all}</style>" +
      '<div class="card"><h1>This page could not be opened</h1><p>' + escape(message) + "</p>" +
      "<p><code>" + escape(url) + "</code></p></div>"
    );
  }

  function proxykitPath(url) {
    var parsed = new URL(String(url));
    return PROXYKIT_PREFIX + "/" + directB64(parsed.origin) + parsed.pathname + parsed.search;
  }

  function proxykitTarget(value) {
    var parsed;
    try {
      parsed = new URL(String(value || ""), location.origin + "/");
    } catch (_) {
      return "";
    }
    if (parsed.origin !== location.origin || parsed.pathname.indexOf(PROXYKIT_PREFIX + "/") !== 0)
      return parsed.href;
    var rest = parsed.pathname.slice(PROXYKIT_PREFIX.length + 1);
    var slash = rest.indexOf("/");
    if (slash < 0) return "";
    var origin;
    try {
      origin = directB64Decode(rest.slice(0, slash));
    } catch (_) {
      return "";
    }
    if (!/^https?:\/\//i.test(origin)) return "";
    return origin + rest.slice(slash) + parsed.search + parsed.hash;
  }

  function proxykitShim(pageUrl) {
    var origin = location.origin;
    var base = JSON.stringify(pageUrl);
    var prefix = JSON.stringify(origin + PROXYKIT_PREFIX);
    var host = JSON.stringify(origin);
    var doc = JSON.stringify(origin + proxykitPath(pageUrl));
    return (
      "<script>(function(){" +
      "var BASE=" + base + ",PREFIX=" + prefix + ",HOST=" + host + ",DOC=" + doc + ";" +
      "function enc(t){var b=new TextEncoder().encode(t),s='';for(var i=0;i<b.length;i++)s+=String.fromCharCode(b[i]);" +
      "return btoa(s).replace(/\\+/g,'-').replace(/\\//g,'_').replace(/=+$/,'');}" +
      "function fix(u){if(typeof u!=='string'||!u||/^(#|data:|blob:|javascript:|mailto:|tel:|about:)/i.test(u))return u;" +
      "try{var x=new URL(u,BASE);if(x.protocol!=='http:'&&x.protocol!=='https:')return u;" +
      "if(x.href.indexOf(PREFIX)===0)return x.href;" +
      "return PREFIX+enc(x.origin)+x.pathname+x.search+x.hash;}catch(e){return u;}}" +
      "window.__abyssDirectResolve=fix;" +
      "try{var f=window.fetch;window.fetch=function(i,o){try{if(typeof i==='string')i=fix(i);" +
      "else if(i&&i.url){var n=fix(i.url);if(n!==i.url)i=new Request(n,i);}}catch(e){}" +
      "return f.call(this,i,o);};}catch(e){}" +
      "try{var xo=XMLHttpRequest.prototype.open;XMLHttpRequest.prototype.open=function(m,u){" +
      "var a=[].slice.call(arguments);a[1]=fix(a[1]);return xo.apply(this,a);};}catch(e){}" +
      "function hook(p,n){try{var d=Object.getOwnPropertyDescriptor(p,n);if(!d||!d.set)return;" +
      "Object.defineProperty(p,n,{configurable:true,enumerable:d.enumerable,get:d.get,set:function(v){return d.set.call(this,fix(v));}});}catch(e){}}" +
      "[[HTMLImageElement,'src'],[HTMLScriptElement,'src'],[HTMLLinkElement,'href'],[HTMLIFrameElement,'src'],[HTMLMediaElement,'src'],[HTMLSourceElement,'src'],[HTMLAnchorElement,'href']].forEach(function(x){hook(x[0].prototype,x[1]);});" +
      "document.addEventListener('click',function(e){" +
      "if(e.defaultPrevented||e.button!==0||e.metaKey||e.ctrlKey||e.shiftKey||e.altKey)return;" +
      "var a=e.target&&e.target.closest?e.target.closest('a[href]'):null;if(!a)return;" +
      "var h=a.getAttribute('href')||'';if(!h||/^(#|javascript:|mailto:|tel:)/i.test(h))return;" +
      "e.preventDefault();parent.postMessage({type:'abyss-browser',url:a.href},'*');},true);" +
      "document.addEventListener('submit',function(e){var frm=e.target;" +
      "if(!frm||String(frm.tagName||'').toUpperCase()!=='FORM')return;e.preventDefault();" +
      "var action=frm.getAttribute('action')||DOC;var method=String(frm.getAttribute('method')||'get').toLowerCase();" +
      "var url;try{url=new URL(action,document.baseURI);}catch(x){return;}" +
      "var pairs=[];try{new FormData(frm).forEach(function(v,k){if(typeof v==='string')pairs.push(encodeURIComponent(k)+'='+encodeURIComponent(v));});}catch(x){}" +
      "if(method==='post')parent.postMessage({type:'abyss-browser',url:url.href,method:'POST',body:pairs.join('&')},'*');" +
      "else{url.search=pairs.join('&');parent.postMessage({type:'abyss-browser',url:url.href},'*');}},true);" +
      "})();</script>"
    );
  }

  function proxykitDocument(html, pageUrl, notice) {
    var out = String(html)
      .replace(/\x3cbase\b[^>]*>/gi, "")
      .replace(/<script\b[^>]*\bdata-abyss-sdk\b[^>]*>\s*<\/script>/gi, "")
      .replace(/<script>\(function\(\)\{var ORIGIN=[\s\S]*?<\/script>/i, "")
      .replace(/<meta\b[^>]*http-equiv\s*=\s*(["'])content-security-policy[^"']*\1[^>]*>/gi, "");
    var injection = '<ba' + 'se href="' + location.origin + '/">' + proxykitShim(pageUrl);
    if (/<head\b[^>]*>/i.test(out))
      out = out.replace(/<head\b[^>]*>/i, function (match) {
        return match + injection;
      });
    else out = injection + out;
    if (notice) {
      var banner =
        '<div style="position:sticky;top:0;z-index:2147483647;padding:7px 12px;' +
        "font:13px/1.45 system-ui,sans-serif;background:#3a1a10;color:#ffd0b8;" +
        'border-bottom:1px solid #6b321c">' +
        String(notice).replace(/[&<>"]/g, function (c) {
          return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c];
        }) +
        "</div>";
      if (/<body\b[^>]*>/i.test(out))
        out = out.replace(/<body\b[^>]*>/i, function (match) {
          return match + banner;
        });
      else out = banner + out;
    }
    return out;
  }

  var RETRY_STATUSES = { 429: 1, 503: 1 };

  function wait(ms) {
    return new Promise(function (resolve) { setTimeout(resolve, ms); });
  }

  async function directRequest(url, method, body, noFallback) {
    var order = [directBase];
    for (var k = 0; k < DIRECT_BASES.length; k++)
      if (DIRECT_BASES[k] !== directBase) order.push(DIRECT_BASES[k]);
    var lastError = null;
    for (var i = 0; i < order.length; i++) {
      var base = order[i];
      var attempt = 0;
      var init = {
        method: method === "POST" ? "POST" : "GET",
        credentials: "omit",
        redirect: "follow",
        headers: {
          accept: "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
        },
      };
      if (init.method === "POST") {
        init.headers["content-type"] = "application/x-www-form-urlencoded";
        init.body = typeof body === "string" ? body : "";
      }
      try {
        var response = await fetch(base + directPath(url), init);
        while (
          !response.ok &&
          RETRY_STATUSES[response.status] &&
          attempt < 2 &&
          !searchBlocked(directTarget(response.url) || url, "")
        ) {
          attempt++;
          await wait(attempt === 1 ? 700 : 1800);
          response = await fetch(base + directPath(url), init);
        }
        var type = String(response.headers.get("content-type") || "").toLowerCase();
        directBase = base;
        var landed = directTarget(response.url) || url;
        var html = type.indexOf("text/html") !== -1 ? await response.text() : "";

        if (!noFallback && searchBlocked(landed, html)) {
          var query = googleSearchQuery(url) || googleSearchQuery(landed);
          if (query) {
            var recovered = await directRequest(searchFallbackUrl(query), "GET", null, true);
            recovered.url = recovered.url || searchFallbackUrl(query);
            recovered.notice =
              "Google blocks this network, so the search ran on Bing instead.";
            return recovered;
          }
        }
        if (!response.ok) {
          var message = "";
          try {
            if (type.indexOf("json") !== -1) message = JSON.parse(html || "{}").error || "";
          } catch (_) {}
          throw new Error(message || "The page could not be loaded (HTTP " + response.status + ").");
        }
        return { url: landed, html: html };
      } catch (error) {
        lastError = error;
      }
    }
    throw lastError || new Error("The page could not be loaded.");
  }

  function createDirectFrame(element, initialUrl) {
    var listeners = [];
    var currentUrl = String(initialUrl || "");
    var generation = 0;

    element.setAttribute(
      "sandbox",
      "allow-scripts allow-forms allow-modals allow-popups allow-downloads",
    );

    function notify(url) {
      listeners.slice().forEach(function (listener) {
        listener({ url: url });
      });
    }

    var wispClient = null;
    var preferWisp = false;

    function ensureWispFrame() {
      if (wispClient) return Promise.resolve(wispClient);
      return import(APP.resolveUrl("/browser/wisp-engine.mjs")).then(function (mod) {
        if (!mod || typeof mod.createWispFrame !== "function")
          throw new Error("The Wisp fallback is unavailable.");
        var urls = wispCandidates().filter(function (url) {
          return !failedWisps[url];
        });
        if (!urls.length) urls = wispCandidates();
        wispClient = mod.createWispFrame(element, currentUrl, { wispUrls: urls });
        wispClient.addEventListener("urlchange", function (event) {
          if (!event || !event.url) return;
          currentUrl = event.url;
          notify(currentUrl);
        });
        return wispClient;
      });
    }

    async function load(url, method, body) {
      var target = String(url || "");
      if (!/^https?:\/\//i.test(target)) return;
      var mine = ++generation;
      element.setAttribute(
        "sandbox",
        "allow-scripts allow-forms allow-modals allow-popups allow-downloads",
      );
      if (preferWisp) {
        try {
          var wisp = await ensureWispFrame();
          if (mine !== generation) return;
          return wisp.go(target, method, body);
        } catch (error) {

          preferWisp = false;
        }
      }
      try {
        var result = await directRequest(target, method, body);
        if (mine !== generation) return;
        currentUrl = result.url || target;
        if (result.html) {
          element.removeAttribute("src");
          element.srcdoc = directDocument(result.html, currentUrl, result.notice);
        } else {

          element.removeAttribute("srcdoc");
          element.removeAttribute("sandbox");
          element.src = directUrl(currentUrl);
        }
        notify(currentUrl);
      } catch (error) {
        if (mine !== generation) return;
        if (standalone) {
          try {
            var fallback = await ensureWispFrame();
            if (mine !== generation) return;
            preferWisp = true;
            console.info(
              "[Slipstream] The relay could not load " + target + "; using the Wisp transport.",
            );
            return fallback.go(target, method, body);
          } catch (wispError) {
            error = wispError || error;
          }
        }
        currentUrl = target;
        element.removeAttribute("src");
        element.srcdoc = directErrorDocument(
          (error && error.message) || "The page could not be loaded.",
          target,
        );
      }
    }

    function onMessage(event) {
      if (!element.isConnected) {
        window.removeEventListener("message", onMessage);
        return;
      }
      if (event.source !== element.contentWindow) return;
      var data = event.data;
      if (!data || data.type !== "abyss-browser" || typeof data.url !== "string") return;
      var target = directTarget(data.url);
      if (!/^https?:\/\//i.test(target)) return;
      if (data.method === "POST")
        load(target, "POST", typeof data.body === "string" ? data.body : "");
      else load(target, "GET");
    }
    window.addEventListener("message", onMessage);

    return {
      go: function (url) {
        return load(String(url), "GET");
      },
      reload: function () {
        return load(currentUrl, "GET");
      },
      addEventListener: function (type, listener) {
        if (type === "urlchange") listeners.push(listener);
        else element.addEventListener(type, listener);
      },
    };
  }

  async function proxykitRequest(url, method, body) {
    var init = {
      method: method === "POST" ? "POST" : "GET",
      credentials: "omit",
      redirect: "follow",
      headers: {
        accept: "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
      },
    };
    if (init.method === "POST") {
      init.headers["content-type"] = "application/x-www-form-urlencoded";
      init.body = typeof body === "string" ? body : "";
    }
    var response;
    var attempts = init.method === "GET" ? 2 : 1;
    for (var attempt = 0; attempt < attempts; attempt++) {
      response = await fetch(proxykitPath(url), init);
      if (response.ok || attempt === attempts - 1) break;
      if (response.status !== 404 && response.status < 500) break;
      await response.text().catch(function () {});
      await new Promise(function (resolve) { setTimeout(resolve, 600); });
    }
    var type = String(response.headers.get("content-type") || "").toLowerCase();
    var isHtml = type.indexOf("text/html") !== -1;
    var textBody = isHtml || !response.ok ? await response.text() : "";
    var landed = proxykitTarget(response.url) || url;
    if (!response.ok) {
      var message = "";
      try {
        if (type.indexOf("json") !== -1) message = JSON.parse(textBody || "{}").error || "";
        else if (/not found/i.test(textBody.slice(0, 120))) message = "Not found.";
      } catch (_) {}
      throw new Error(message || "The page could not be loaded (HTTP " + response.status + ").");
    }
    return { url: landed, html: isHtml ? textBody : "" };
  }

  /* Google search pages need client-side scripts that the Cloud fetch mode
     cannot run, so a Google search uses Bing instead. */
  function proxykitSearchTarget(value) {
    var parsed;
    try { parsed = new URL(String(value || "")); } catch (_) { return null; }
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") return null;
    if (/^(www\.)?google\.[a-z.]+$/i.test(parsed.hostname) && parsed.pathname === "/search") {
      var query = parsed.searchParams.get("q") || "";
      if (!query) return null;
      return { url: "https://www.bing.com/search?q=" + encodeURIComponent(query), notice: "Google search does not work in Cloud mode. This search ran on Bing instead." };
    }
    return null;
  }

  function createProxyKitFrame(element, initialUrl) {
    var listeners = [];
    var currentUrl = String(initialUrl || "");
    var generation = 0;

    element.setAttribute(
      "sandbox",
      "allow-scripts allow-forms allow-modals allow-popups allow-downloads",
    );

    function notify(url) {
      listeners.slice().forEach(function (listener) {
        listener({ url: url });
      });
    }

    async function load(url, method, body) {
      var target = String(url || "");
      if (!/^https?:\/\//i.test(target)) return;
      var notice = "";
      if (method !== "POST") {
        var swapped = proxykitSearchTarget(target);
        if (swapped) {
          target = swapped.url;
          notice = swapped.notice;
        }
      }
      var mine = ++generation;
      element.setAttribute(
        "sandbox",
        "allow-scripts allow-forms allow-modals allow-popups allow-downloads",
      );
      try {
        var result = await proxykitRequest(target, method, body);
        if (mine !== generation) return;
        currentUrl = result.url || target;
        if (result.html) {
          element.removeAttribute("src");
          element.srcdoc = proxykitDocument(result.html, currentUrl, notice || result.notice);
        } else {
          element.removeAttribute("srcdoc");
          element.removeAttribute("sandbox");
          element.src = location.origin + proxykitPath(currentUrl);
        }
        notify(currentUrl);
      } catch (error) {
        if (mine !== generation) return;
        currentUrl = target;
        element.removeAttribute("src");
        element.srcdoc = directErrorDocument(
          (error && error.message) || "The page could not be loaded.",
          target,
        );
      }
    }

    function onMessage(event) {
      if (!element.isConnected) {
        window.removeEventListener("message", onMessage);
        return;
      }
      if (event.source !== element.contentWindow) return;
      var data = event.data;
      if (!data || data.type !== "abyss-browser" || typeof data.url !== "string") return;
      var target = proxykitTarget(data.url);
      if (!/^https?:\/\//i.test(target)) return;
      if (data.method === "POST")
        load(target, "POST", typeof data.body === "string" ? data.body : "");
      else load(target, "GET");
    }
    window.addEventListener("message", onMessage);

    return {
      go: function (url) {
        return load(String(url), "GET");
      },
      reload: function () {
        return load(currentUrl, "GET");
      },
      addEventListener: function (type, listener) {
        if (type === "urlchange") listeners.push(listener);
        else element.addEventListener(type, listener);
      },
    };
  }

  function createV2Frame(element) {
    var listeners = [];
    var frame = null;
    var lastSafeUrl = "";
    var ManagedPlugin = window[ENGINE_NS + "Controller"].ManagedPlugin;

    function noteUrl(url) {
      url = String(url || "");
      if (!url) return;

      if (isGoogleAuthUrl(url) && /\/signin\/rejected/i.test(url)) {
        if (lastSafeUrl) rotateAway(function () { frame.go(lastSafeUrl); }, "google");
        return;
      }

      if (isGoogleAuthUrl(url) && /\/(sorry\/index|httpservice\/retry)/i.test(url)) {
        var blockedQuery = googleSearchQuery(url);
        if (blockedQuery) {
          lastSafeUrl = searchFallbackUrl(blockedQuery);
          frame.go(lastSafeUrl);
          return;
        }
      }
      lastSafeUrl = url;
      var expected = cachedWispURL;
      var attempts = 0;
      clearInterval(element.__slipstreamWispCheck);
      element.__slipstreamWispCheck = setInterval(function () {
        if (++attempts > 6) {
          clearInterval(element.__slipstreamWispCheck);
          element.__slipstreamWispCheck = null;
          return;
        }
        checkRelayFailure(element, lastSafeUrl, function () { frame.go(lastSafeUrl); }, expected);
      }, 1500);
    }
    element.addEventListener("load", function () {
      if (lastSafeUrl)
        checkRelayFailure(element, lastSafeUrl, function () { frame.go(lastSafeUrl); }, cachedWispURL);
    });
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
          noteUrl(context.client.url.href);
          this.tap(context.client.hooks.lifecycle.navigate, (_, props) => {
            listeners.slice().forEach(function (listener) {
              listener({ url: props.url });
            });
            noteUrl(props.url);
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

          var bridge = context.window.parent && context.window.parent.SlipstreamPopupBridge;
          if (bridge && typeof bridge.installWindow === "function")
            bridge.installWindow(
              context.window,
              function () { return context.client.url.href; },
              function (url) { return context.client.unrewriteUrl(url); },
              frame.element
            );
        });
      }
    }
    frame = v2Controller.createFrame(element, {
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

    clearSessions: async function () {
      if (!v2Controller || !v2Controller.cookieJar) return false;
      v2Controller.cookieJar.clear();
      if (typeof v2Controller.propagateCookieSync === "function") {
        try {
          await v2Controller.propagateCookieSync([], { clear: true });
        } catch (error) {
          console.warn("[Slipstream] Could not clear proxied cookies in other tabs.", error);
        }
      }
      if (typeof v2Controller.persistCookies === "function") {
        try {
          await v2Controller.persistCookies();
        } catch (error) {

          console.warn("[Slipstream] Could not persist the cleared cookie jar.", error);
        }
      }
      return true;
    },
    setEngine: function (engine) {
      if (standalone && engine !== "direct")
        throw new Error(
          "The downloaded edition browses directly; the other engines need a hosted origin with Service Workers.",
        );
      if (!["v1", "v2", "sherpa", "ultraviolet", "dynamic", "aero", "holywisp", "fusion", "proxykit", "firefox", "direct"].includes(engine))
        throw new Error("Choose a browser mode.");
      preferredEngine = engine;
      activeEngine = null;
      window.UBGUI?.lsSet("abyss_proxy_engine", engine);
      try {
        window.dispatchEvent(new CustomEvent("slipstream-engine-changed", { detail: { engine: engine } }));
      } catch (_) {}
    },
    createFrame: async function (element, initialUrl) {
      await initialize();
      var client;
      var currentEng = activeEngine || preferredEngine;

      if (currentEng === "direct") {
        client = createDirectFrame(element, initialUrl);
        return decorateFrame(client, element, initialUrl);
      }

      if (currentEng === "proxykit") {
        client = createProxyKitFrame(element, initialUrl);
        return decorateFrame(client, element, initialUrl);
      }

      if (currentEng === "firefox") {
        throw new Error("Firefox opens in its own view. Pick another mode to browse here.");
      }

      function frameFor(engineName) {
        if (engineName === "v1") {
          if (!v1Controller) throw new Error("Scramjet v1 is not ready.");
          return v1Controller.createFrame(element);
        }
        if (engineName === "v2") {
          if (!v2Controller) throw new Error("Scramjet v2 is not ready.");
          return createV2Frame(element);
        }
        if (["ultraviolet", "dynamic", "aero", "holywisp"].includes(engineName)) {
          if (!window["__uv$config"]) throw new Error("Ultraviolet is not ready.");
          return createUltravioletFrame(element);
        }
        if (engineName === "sherpa") {
          if (!sherpaController) throw new Error("Sherpa is not ready.");
          return sherpaController.createFrame(element);
        }
        throw new Error("The selected browser mode is not available.");
      }

      /* A chosen mode must use that engine only. Automatic Fusion is the only
         mode that may move to another transport when one fails. */
      if (preferredEngine !== "fusion") {
        try {
          client = frameFor(currentEng);
        } catch (error) {
          throw new Error(
            currentEng + " could not open this page: " + ((error && error.message) || error),
            { cause: error },
          );
        }
        if (!client) throw new Error(currentEng + " did not open a page frame.");
        return decorateFrame(client, element, initialUrl);
      }

      console.warn("[Omni-Fusion Engine] Routing request across available proxy transports...");
      try { client = frameFor(currentEng); } catch (error) { console.warn("[Omni-Fusion] " + currentEng + " frame failed, trying the next transport...", error); }

      if (!client) {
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
      if (!client) throw new Error("No browser mode could open this page.");
      return decorateFrame(client, element, initialUrl);
    },
  };
})();
