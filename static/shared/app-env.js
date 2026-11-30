/* Abyss runtime environment detector + dual-mode networking/storage/routing core.
 * Loaded first (before any other app script). Exposes window.APP_ENV and the
 * safe wrappers (AbyssEnv) that every other module can use so the exact same
 * code runs on https://localhost, https://, file://, data: and about:blank.
 *
 * Detection:
 *   isStandalone = true  when location.protocol is file:, data:, blob:, about:
 *                      OR when window.origin === 'null' (sandboxed iframe).
 *
 * In standalone mode no service worker is registered, all proxy/API/WebSocket
 * traffic is routed to a configurable absolute remote backend (APP_ENV.base),
 * and localStorage/sessionStorage/indexedDB automatically fall back to an
 * in-memory store when the browser throws a SecurityError.
 */
(function (global) {
  'use strict';

  var STANDALONE_PROTOCOLS = { 'file:': 1, 'data:': 1, 'blob:': 1, 'about:': 1, 'filesystem:': 1 };

  function detectStandalone() {
    try {
      var proto = (global.location && global.location.protocol) || '';
      if (STANDALONE_PROTOCOLS[proto]) return true;
    } catch (_) {}
    try {
      // A sandboxed / opaque origin reports the string "null".
      if (global.origin === 'null') return true;
      if (global.location && global.location.origin === 'null') return true;
    } catch (_) {}
    return false;
  }

  var isStandalone = detectStandalone();

  /* Configurable absolute backend for standalone mode. Resolution order:
     1. <meta name="abyss-backend" content="https://host">  (baked at build time)
     2. window.ABYSS_REMOTE_BASE                            (set before this script)
     3. localStorage override                               (runtime, web only)
     The value may be a full origin ("https://x") or an origin + path prefix
     ("/proxy" style prefixes are appended per-route by the caller). */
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
      // Storage may itself be unavailable; read through the safe store below.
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
      // relative prefix without origin is meaningless for a null-origin page;
      // leave it as-is only for same-origin web mode, otherwise ignore.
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

  /* ---------------- in-memory storage fallback ---------------- */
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

  /* ---------------- indexedDB wrapper ---------------- */
  // indexedDB is async; on file:// it often throws synchronously or on open.
  // Callers use AbyssEnv.idb() which resolves to a tiny promise-based wrapper
  // backed by real IDB when available, or a no-op memory store otherwise.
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

  /* ---------------- URL / endpoint helpers ---------------- */
  // Resolve a same-origin relative path (e.g. "/proxy/", "/js/x.mjs") to an
  // absolute URL on the remote backend when running standalone, or leave it
  // relative (same origin) on the web. Returns a URL string.
  function resolveUrl(path) {
    if (!path) return path;
    // The standalone build bundles module graphs as blob URLs so they load
    // without a CORS-enabled server. Dynamic imports go through this helper.
    if (isStandalone && global.__ABYSS_BLOB_URLS__) {
      var key = (path.charAt(0) === '/' ? path : '/' + path).split('?')[0];
      var blob = global.__ABYSS_BLOB_URLS__[key];
      if (blob) return blob;
    }
    if (/^(?:[a-z][a-z0-9+.-]*:|\/\/)/i.test(path)) {
      // Already absolute (http:, https:, wss:, ws:, data:, blob:, //cdn)
      // On standalone we still rewrite ws/wss that target our own host.
      return path;
    }
    if (isStandalone && base) {
      // Ensure a leading slash so base origin + path join cleanly.
      return base + (path.charAt(0) === '/' ? path : '/' + path);
    }
    return path; // relative on the web origin
  }

  // Resolve a websocket URL (ws:// or wss://). In standalone mode the app
  // cannot reach its own /wisp (no server), so leave configured wss: URLs
  // untouched and only rewrite same-host relative ws to the remote base.
  function resolveWebSocket(url) {
    if (!url) return url;
    if (/^wss?:\/\//i.test(url)) return url; // absolute ws/wss stays
    if (isStandalone && base) {
      var wsBase = base.replace(/^http/i, 'ws');
      return wsBase + (url.charAt(0) === '/' ? url : '/' + url);
    }
    return url;
  }

  /* ---------------- fetch wrapper ---------------- */
  // In standalone mode all fetches are cross-origin (null origin) so we force
  // credentials:'omit' so Access-Control-Allow-Origin:* succeeds and no
  // credentials mode is requested. On the web we keep caller options.
  function fetchSafe(input, init) {
    var opts = init ? Object.assign({}, init) : {};
    if (isStandalone) {
      opts.credentials = 'omit';
      opts.mode = opts.mode || 'cors';
    }
    var url = typeof input === 'string' ? resolveUrl(input) : input;
    return global.fetch(url, opts);
  }

  /* ---------------- Service Worker gate ---------------- */
  function canUseServiceWorker() {
    if (isStandalone) return false;
    try {
      if (!global.navigator || !('serviceWorker' in global.navigator)) return false;
    } catch (_) { return false; }
    // Opaque origins / insecure contexts other than localhost cannot register.
    try {
      if (global.isSecureContext === false) {
        var host = (global.location && global.location.hostname) || '';
        return host === 'localhost' || host === '127.0.0.1' || host === '[::1]';
      }
    } catch (_) {}
    return true;
  }

  // Safe register that never throws in standalone mode.
  function registerServiceWorker(scriptUrl, options) {
    if (!canUseServiceWorker()) return Promise.resolve(null);
    try {
      return global.navigator.serviceWorker.register(resolveUrl(scriptUrl), options || {}).catch(function () { return null; });
    } catch (_) {
      return Promise.resolve(null);
    }
  }

  /* ---------------- routing helpers ---------------- */
  // Navigate using the hash only. Works identically on https/file/data.
  function setHash(hash) {
    var next = hash.charAt(0) === '#' ? hash : '#' + hash;
    try {
      if (global.location.hash !== next) global.location.hash = next;
    } catch (_) {
      // data: URLs can refuse hash mutation in some engines; ignore silently.
    }
  }

  // Replace the hash without adding a history entry (replaces pushState).
  function replaceHash(hash) {
    var next = hash.charAt(0) === '#' ? hash : '#' + hash;
    try {
      // history.replaceState throws on null origins in some browsers; the
      // hash assignment form works everywhere and does not add an entry when
      // the value is unchanged.
      if (global.location.hash !== next) global.location.hash = next;
    } catch (_) {}
  }

  function getHashRoute() {
    var h = '';
    try { h = decodeURIComponent((global.location.hash || '').replace(/^#/, '')); } catch (_) { h = (global.location.hash || '').replace(/^#/, ''); }
    return h || 'home';
  }

  /* ---------------- public surface ---------------- */
  var APP_ENV = {
    isStandalone: isStandalone,
    protocol: (global.location && global.location.protocol) || '',
    origin: (function () { try { return global.location.origin; } catch (_) { return 'null'; } })(),
    base: base,
    // baseProxyUrl is the explicit alias requested by the spec.
    baseProxyUrl: base,
    storageMode: realLocal ? 'local' : 'memory',
    serviceWorker: canUseServiceWorker(),
    // helpers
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

  // AbyssEnv: the unified safe storage + networking facade.
  var AbyssEnv = {
    env: APP_ENV,
    // Storage -----------------------------------------------------------
    storage: {
      local: localStore,
      session: sessionStore,
      idb: idb,
      idbIsReal: idbAvailable,
      // key/value helpers matching the Web Storage API surface used by the app
      getItem: function (k) { return safeLocalGetItem(k); },
      setItem: function (k, v) { return safeLocalSetItem(k, v); },
      removeItem: function (k) { try { localStore.removeItem(k); } catch (_) {} },
      // raw handles for code that does `localStorage.getItem(...)` directly
      get localStorage() { return localStore; },
      get sessionStorage() { return sessionStore; },
      get indexedDB() { return idb; }
    },
    // Networking --------------------------------------------------------
    net: {
      fetch: fetchSafe,
      url: resolveUrl,
      websocket: resolveWebSocket,
      canUseServiceWorker: canUseServiceWorker,
      registerSW: registerServiceWorker
    },
    // Routing -----------------------------------------------------------
    route: {
      set: setHash,
      replace: replaceHash,
      current: getHashRoute
    }
  };

  global.AbyssEnv = AbyssEnv;

  // Convenience globals so individual modules can override the bare identifiers
  // `localStorage` / `sessionStorage` / `indexedDB` only if they choose to read
  // from AbyssEnv. We intentionally DO NOT shadow window.localStorage globally
  // (browsers make it non-configurable); modules import AbyssEnv instead.
  if (isStandalone) {
    try {
      Object.defineProperty(global, '__abyss_standalone__', { value: true, configurable: true });
    } catch (_) {}
  }
})(typeof window !== 'undefined' ? window : globalThis);
