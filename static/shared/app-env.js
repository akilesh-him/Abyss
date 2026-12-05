
(function (global) {
  'use strict';

  var STANDALONE_PROTOCOLS = { 'file:': 1, 'data:': 1, 'blob:': 1, 'about:': 1, 'filesystem:': 1 };

  function detectStandalone() {
    try {
      var proto = (global.location && global.location.protocol) || '';
      if (STANDALONE_PROTOCOLS[proto]) return true;
    } catch (_) {}
    try {

      if (global.origin === 'null') return true;
      if (global.location && global.location.origin === 'null') return true;
    } catch (_) {}
    return false;
  }

  var isStandalone = detectStandalone();

  var DEFAULT_BACKEND = 'https://wisp.mercurywork.shop';

  function readMetaBackend() {
    try {
      var meta = document.querySelector('meta[name="abyss-backend"]');
      if (meta && meta.content) return meta.content.trim();
    } catch (_) {}
    return '';
  }

  function readStoredBackend() {
    try {

      var v = safeLocalGetItem('abyss_remote_base');
      return v ? String(v).trim() : '';
    } catch (_) {
      return '';
    }
  }

  function normalizeBase(value) {
    if (!value) return '';
    var v = String(value).trim();
    if (!v) return '';
    if (v.charAt(0) === '/' ) {

      return isStandalone ? '' : v;
    }
    return v.replace(/\/+$/, '');
  }

  var base =
    normalizeBase(
      (global.ABYSS_REMOTE_BASE || '') ||
        readMetaBackend() ||
        readStoredBackend() ||
        DEFAULT_BACKEND
    );

  var memLocal = Object.create(null);
  var memSession = Object.create(null);

  function makeMemoryStorage(initial) {
    var data = initial || Object.create(null);
    return {
      getItem: function (k) { k = String(k); return Object.prototype.hasOwnProperty.call(data, k) ? data[k] : null; },
      setItem: function (k, v) { data[String(k)] = String(v); },
      removeItem: function (k) { delete data[String(k)]; },
      clear: function () { for (var k in data) if (Object.prototype.hasOwnProperty.call(data, k)) delete data[k]; },
      key: function (i) { var keys = Object.keys(data); return i < keys.length ? keys[i] : null; },
      get length() { return Object.keys(data).length; },
      _isMemory: true,
      _data: data
    };
  }

  function probeStorage(getter) {
    try {
      var s = getter();
      if (!s) return null;
      var k = '__abyss_probe__' + Math.random();
      s.setItem(k, '1');
      var ok = s.getItem(k) === '1';
      s.removeItem(k);
      return ok ? s : null;
    } catch (_) {
      return null;
    }
  }

  var realLocal = probeStorage(function () { return global.localStorage; });
  var realSession = probeStorage(function () { return global.sessionStorage; });

  var localStore = realLocal || makeMemoryStorage(memLocal);
  var sessionStore = realSession || makeMemoryStorage(memSession);

  function safeLocalGetItem(k) { try { return localStore.getItem(k); } catch (_) { return null; } }
  function safeLocalSetItem(k, v) { try { localStore.setItem(k, v); return true; } catch (_) { return false; } }

  function makeMemoryIDB() {
    var stores = Object.create(null);
    return {
      _isMemory: true,
      open: function (name, version) {
        name = name || 'abyss';
        stores[name] = stores[name] || { kv: Object.create(null) };
        var db = stores[name];
        return {
          objectStoreNames: { contains: function (n) { return n === 'kv' || !!db[n]; } },
          transaction: function () {
            return {
              objectStore: function () {
                return {
                  get: function (key) { return { onsuccess: null, result: db.kv[String(key)] }; },
                  put: function (val, key) { db.kv[String(key == null ? val && val.id : key)] = val; return {}; },
                  delete: function (key) { delete db.kv[String(key)]; return {}; },
                  getAll: function () { return { onsuccess: null, result: Object.keys(db.kv).map(function (k) { return db.kv[k]; }) }; }
                };
              }
            };
          },
          close: function () {}
        };
      },
      deleteDatabase: function () { delete stores[name || 'abyss']; }
    };
  }

  var realIDB = null;
  try {
    realIDB = global.indexedDB || global.webkitIndexedDB || global.mozIndexedDB || null;
  } catch (_) {}
  var idbAvailable = !!realIDB && !isStandalone;
  var idb = idbAvailable ? realIDB : makeMemoryIDB();

  function resolveUrl(path) {
    if (!path) return path;

    if (isStandalone && global.__ABYSS_BLOB_URLS__) {
      var key = (path.charAt(0) === '/' ? path : '/' + path).split('?')[0];
      var blob = global.__ABYSS_BLOB_URLS__[key];
      if (blob) return blob;
    }
    if (/^(?:[a-z][a-z0-9+.-]*:|\/\/)/i.test(path)) {

      return path;
    }
    if (isStandalone && base) {

      return base + (path.charAt(0) === '/' ? path : '/' + path);
    }
    return path;
  }

  function resolveWebSocket(url) {
    if (!url) return url;
    if (/^wss?:\/\//i.test(url)) return url;
    if (isStandalone && base) {
      var wsBase = base.replace(/^http/i, 'ws');
      return wsBase + (url.charAt(0) === '/' ? url : '/' + url);
    }
    return url;
  }

  function fetchSafe(input, init) {
    var opts = init ? Object.assign({}, init) : {};
    if (isStandalone) {
      opts.credentials = 'omit';
      opts.mode = opts.mode || 'cors';
    }
    var url = typeof input === 'string' ? resolveUrl(input) : input;
    return global.fetch(url, opts);
  }

  function canUseServiceWorker() {
    if (isStandalone) return false;
    try {
      if (!global.navigator || !('serviceWorker' in global.navigator)) return false;
    } catch (_) { return false; }

    try {
      if (global.isSecureContext === false) {
        var host = (global.location && global.location.hostname) || '';
        return host === 'localhost' || host === '127.0.0.1' || host === '[::1]';
      }
    } catch (_) {}
    return true;
  }

  function registerServiceWorker(scriptUrl, options) {
    if (!canUseServiceWorker()) return Promise.resolve(null);
    try {
      return global.navigator.serviceWorker.register(resolveUrl(scriptUrl), options || {}).catch(function () { return null; });
    } catch (_) {
      return Promise.resolve(null);
    }
  }

  function setHash(hash) {
    var next = hash.charAt(0) === '#' ? hash : '#' + hash;
    try {
      if (global.location.hash !== next) global.location.hash = next;
    } catch (_) {

    }
  }

  function replaceHash(hash) {
    var next = hash.charAt(0) === '#' ? hash : '#' + hash;
    try {

      if (global.location.hash !== next) global.location.hash = next;
    } catch (_) {}
  }

  function getHashRoute() {
    var h = '';
    try { h = decodeURIComponent((global.location.hash || '').replace(/^#/, '')); } catch (_) { h = (global.location.hash || '').replace(/^#/, ''); }
    return h || 'home';
  }

  var APP_ENV = {
    isStandalone: isStandalone,
    protocol: (global.location && global.location.protocol) || '',
    origin: (function () { try { return global.location.origin; } catch (_) { return 'null'; } })(),
    base: base,

    baseProxyUrl: base,
    storageMode: realLocal ? 'local' : 'memory',
    serviceWorker: canUseServiceWorker(),

    resolveUrl: resolveUrl,
    resolveWebSocket: resolveWebSocket,
    fetch: fetchSafe,
    setHash: setHash,
    replaceHash: replaceHash,
    getHashRoute: getHashRoute,
    registerSW: registerServiceWorker,
    canUseServiceWorker: canUseServiceWorker
  };

  global.APP_ENV = APP_ENV;

  var AbyssEnv = {
    env: APP_ENV,

    storage: {
      local: localStore,
      session: sessionStore,
      idb: idb,
      idbIsReal: idbAvailable,

      getItem: function (k) { return safeLocalGetItem(k); },
      setItem: function (k, v) { return safeLocalSetItem(k, v); },
      removeItem: function (k) { try { localStore.removeItem(k); } catch (_) {} },

      get localStorage() { return localStore; },
      get sessionStorage() { return sessionStore; },
      get indexedDB() { return idb; }
    },

    net: {
      fetch: fetchSafe,
      url: resolveUrl,
      websocket: resolveWebSocket,
      canUseServiceWorker: canUseServiceWorker,
      registerSW: registerServiceWorker
    },

    route: {
      set: setHash,
      replace: replaceHash,
      current: getHashRoute
    }
  };

  global.AbyssEnv = AbyssEnv;

  if (isStandalone) {
    try {
      Object.defineProperty(global, '__abyss_standalone__', { value: true, configurable: true });
    } catch (_) {}
  }
})(typeof window !== 'undefined' ? window : globalThis);
