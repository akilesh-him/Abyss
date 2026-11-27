/* Abyss OS app SDK.
 *
 * Apps can include this file directly or rely on the app proxy injecting it:
 *   <script src="/os/os-sdk.js"></script>
 *   const os = window.OSSDK;
 *
 * Every call is a postMessage request validated by the host bridge. The SDK
 * never receives provider keys or another app's storage.
 */
(function () {
  "use strict";
  if (window.OSSDK) return;

  var pending = new Map();
  var sequence = 0;
  var initialized = false;
  var context = null;
  var listeners = new Map();
  var readyResolve;
  var readyPromise = new Promise(function (resolve) { readyResolve = resolve; });

  function post(type, payload) {
    try {
      window.parent.postMessage(Object.assign({ __abyssSdk: 1, type: type }, payload), "*");
    } catch (_) {}
  }

  function call(method, params) {
    var id = "sdk-" + (++sequence) + "-" + Math.random().toString(36).slice(2);
    return new Promise(function (resolve, reject) {
      var timer = setTimeout(function () {
        pending.delete(id);
        reject(new Error("The OS did not answer " + method + "."));
      }, 15000);
      pending.set(id, { resolve: resolve, reject: reject, timer: timer });
      post("call", { id: id, method: method, params: params || {} });
    });
  }

  function emit(type, detail) {
    var list = listeners.get(type) || [];
    for (var i = 0; i < list.length; i++) {
      try { list[i](detail); } catch (_) {}
    }
  }

  function applyTheme(theme) {
    context.theme = theme || context.theme || {};
    emit("theme", context.theme);
  }

  window.addEventListener("message", function (event) {
    var data = event.data;
    if (!data || data.__abyssHost !== 1) return;
    if (data.type === "init") {
      context = data;
      initialized = true;
      readyResolve(context);
      emit("ready", context);
      applyTheme(data.theme);
      return;
    }
    if (data.type === "theme") {
      if (!context) context = { theme: {} };
      applyTheme(data.theme);
      return;
    }
    if (data.type === "reply") {
      var request = pending.get(data.id);
      if (!request) return;
      pending.delete(data.id);
      clearTimeout(request.timer);
      if (data.ok) request.resolve(data.result);
      else request.reject(new Error(data.error || "The OS request failed."));
      return;
    }
    if (data.type === "event") emit(data.event, data.detail);
  });

  function storage() {
    return {
      get: function (key) { return call("storage.get", { key: key }); },
      set: function (key, value) { return call("storage.set", { key: key, value: value }); },
      remove: function (key) { return call("storage.remove", { key: key }); },
      keys: function () { return call("storage.keys"); },
    };
  }

  var sdk = {
    version: "1.0.0",
    ready: function () { return readyPromise; },
    context: function () { return context; },
    setTitle: function (title) { return call("setTitle", { title: title }); },
    resize: function (width, height) { return call("resize", { width: width, height: height }); },
    minimize: function () { return call("minimize"); },
    maximize: function () { return call("maximize"); },
    close: function () { return call("close"); },
    notify: function (notification) { return call("notify", notification || {}); },
    storage: storage(),
    theme: {
      get: function () { return context && context.theme ? context.theme : {}; },
      refresh: function () { return call("theme.get"); },
      onChange: function (listener) {
        listeners.set("theme", (listeners.get("theme") || []).concat(listener));
        return function () {
          listeners.set("theme", (listeners.get("theme") || []).filter(function (item) { return item !== listener; }));
        };
      },
    },
    p2p: {
      send: function (payload) { return call("p2p.send", payload || {}); },
      room: function () { return call("p2p.room"); },
    },
    chat: {
      presence: function () { return call("chat.presence"); },
      send: function (text) { return call("chat.send", { text: text }); },
    },
    media: {
      status: function () { return call("media.status"); },
    },
    clipboard: {
      writeText: function (text) { return call("clipboard.writeText", { text: text }); },
    },
    fullscreen: {
      enter: function () { return call("fullscreen.enter"); },
    },
    on: function (type, listener) {
      listeners.set(type, (listeners.get(type) || []).concat(listener));
      return function () {
        listeners.set(type, (listeners.get(type) || []).filter(function (item) { return item !== listener; }));
      };
    },
    _post: post,
  };

  window.OSSDK = sdk;
  window.AbyssOS = sdk;
  post("hello", { version: sdk.version });
})();
