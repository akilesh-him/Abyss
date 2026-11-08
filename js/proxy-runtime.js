(function () {
  "use strict";
  var v1Ready;
  var v1Controller;
  var v2Ready;
  var v2Controller;
  var sherpaReady;
  var sherpaController;
  var activeEngine;
  var preferredEngine = window.UBGUI
    ? window.UBGUI.ls("tardigrade_proxy_engine", "v2")
    : "v2";
  if (!["v1", "v2", "sherpa"].includes(preferredEngine)) preferredEngine = "v2";

  function loadScript(src) {
    return new Promise(function (resolve, reject) {
      var script = document.createElement("script");
      script.src = src;
      script.onload = resolve;
      script.onerror = function () {
        script.remove();
        reject(
          new Error("Could not load the browser engine. Retry to reconnect."),
        );
      };
      document.head.appendChild(script);
    });
  }

  function wispURL() {
    return window.SlipstreamProxyConfig?.wispURL ||
      (location.protocol === "https:" ? "wss://" : "ws://") + location.host + "/wisp";
  }

  function checkWisp(url) {
    return new Promise(function (resolve, reject) {
      var socket = new WebSocket(url);
      var timer = setTimeout(function () { finish(new Error("The browsing server did not respond. Check the Wisp backend and WebSocket routing.")); }, 10000);
      function finish(error) {
        clearTimeout(timer);
        socket.onmessage = socket.onerror = socket.onclose = null;
        socket.close();
        if (error) reject(error);
        else resolve();
      }
      socket.onmessage = function (event) {
        if (typeof event.data === "string") finish(new Error("The browsing endpoint returned an invalid Wisp handshake."));
        else finish();
      };
      socket.onerror = socket.onclose = function () {
        finish(new Error("Could not connect to the browsing server. The host must route WebSocket requests to Wisp."));
      };
    });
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
      await navigator.serviceWorker.register("/sw.js", {
        scope: "/",
        updateViaCache: "none",
      });
      if (
        !navigator.serviceWorker.controller ||
        !navigator.serviceWorker.controller.scriptURL.endsWith("/sw.js")
      ) {
        await new Promise(function (resolve, reject) {
          var timer = setTimeout(function () {
            navigator.serviceWorker.removeEventListener(
              "controllerchange",
              changed,
            );
            reject(
              new Error("Browser setup timed out. Reload Tardigrade to retry."),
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
      var url = wispURL();
      await checkWisp(url);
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
      var url = wispURL();
      await checkWisp(url);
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
      var url = wispURL();
      await checkWisp(url);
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

  async function initialize() {
    var requestedEngine = activeEngine || preferredEngine;
    if (requestedEngine === "v1") {
      activeEngine = "v1";
      return initializeV1();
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
        super("tardigrade-url-watcher", []);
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

    var frame = v2Controller.createFrame(element, {
      plugins: [new UrlWatcher()],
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

  window.SlipstreamProxy = {
    getEngine: function () {
      return activeEngine || preferredEngine;
    },
    setEngine: function (engine) {
      if (!["v1", "v2", "sherpa"].includes(engine))
        throw new Error("Choose Scramjet v1, Scramjet v2, or Sherpa.");
      preferredEngine = engine;
      activeEngine = null;
      window.UBGUI?.lsSet("tardigrade_proxy_engine", engine);
    },
    createFrame: async function (element) {
      await initialize();
      if (activeEngine === "v1") return v1Controller.createFrame(element);
      if (activeEngine === "sherpa") {
        try {
          return sherpaController.createFrame(element);
        } catch (sherpaError) {
          console.warn("Sherpa could not create a frame; trying the v1 backup.", sherpaError);
          activeEngine = "v1";
          try {
            await initializeV1();
            return v1Controller.createFrame(element);
          } catch (v1Error) {
            activeEngine = null;
            throw new Error(
              "Sherpa could not create a frame (" + sherpaError.message + ") and its v1 backup also failed (" + v1Error.message + ").",
              { cause: v1Error },
            );
          }
        }
      }
      try {
        return createV2Frame(element);
      } catch (v2Error) {
        console.warn("Scramjet v2 could not create a frame; trying the v1 backup.", v2Error);
        activeEngine = "v1";
        try {
          await initializeV1();
          return v1Controller.createFrame(element);
        } catch (v1Error) {
          activeEngine = null;
          throw new Error(
            "Scramjet v2 could not create a frame (" + v2Error.message + ") and its v1 backup also failed (" + v1Error.message + ").",
            { cause: v1Error },
          );
        }
      }
    },
  };
})();
