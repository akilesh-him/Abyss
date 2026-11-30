/* Wisp fallback engine for the browser's standalone (null-origin) edition.
 *
 * The downloaded build cannot register a Service Worker, so its normal path is
 * the site's /api/app-proxy relay. When that relay is throttled (Google answers
 * a whole relay with HTTP 429, which is what a rate-limited search looked like)
 * there is still a working transport: Epoxy's libcurl WASM over a Wisp
 * WebSocket. This module fetches the page and every visible asset through it,
 * then renders the rewritten document in a sandboxed srcdoc frame.
 *
 * No Service Worker, no local server, no /api/app-proxy. Epoxy's WASM is
 * Base64-inlined inside /epoxy/index.mjs, so the only network it needs is the
 * Wisp WebSocket itself.
 */

const APP = window.APP_ENV || {
  resolveUrl: function (path) {
    return path;
  },
};

/* ---------------------------------------------------------------- utilities */

const MIME_BY_EXT = {
  html: "text/html", htm: "text/html", xhtml: "application/xhtml+xml",
  css: "text/css", js: "text/javascript", mjs: "text/javascript",
  png: "image/png", jpg: "image/jpeg", jpeg: "image/jpeg", gif: "image/gif",
  webp: "image/webp", avif: "image/avif", svg: "image/svg+xml", ico: "image/x-icon",
  bmp: "image/bmp", apng: "image/apng",
  woff: "font/woff", woff2: "font/woff2", ttf: "font/ttf", otf: "font/otf",
  eot: "application/vnd.ms-fontobject",
  mp4: "video/mp4", webm: "video/webm", ogv: "video/ogg",
  mp3: "audio/mpeg", ogg: "audio/ogg", wav: "audio/wav", m4a: "audio/mp4",
  json: "application/json", xml: "application/xml", pdf: "application/pdf",
  txt: "text/plain", wasm: "application/wasm", zip: "application/zip",
};

function absolute(value, base) {
  try {
    return new URL(String(value), base || undefined).href;
  } catch (_) {
    return String(value);
  }
}

function skipUrl(value) {
  return /^(?:#|data:|blob:|javascript:|mailto:|tel:|about:|chrome-extension:|moz-extension:)/i.test(
    String(value || "").trim(),
  );
}

function withTimeout(promise, ms, label) {
  let timer;
  return Promise.race([
    promise,
    new Promise(function (resolve, reject) {
      timer = setTimeout(function () {
        reject(new Error(label || "Request timed out"));
      }, ms);
    }),
  ]).finally(function () {
    clearTimeout(timer);
  });
}

function mapPool(items, limit, worker) {
  const queue = items.slice();
  const runners = [];
  for (let i = 0; i < Math.min(limit, queue.length); i++) {
    runners.push(
      (async function () {
        while (queue.length) await worker(queue.shift());
      })(),
    );
  }
  return Promise.all(runners);
}

function escapeHtml(value) {
  return String(value == null ? "" : value).replace(/[&<>"']/g, function (c) {
    return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
  });
}

function decodeText(bytes) {
  return new TextDecoder("utf-8", { fatal: false }).decode(bytes);
}

/* Google answers datacenter egress IPs with /sorry/index or the SearchGuard
   "Please click here if you are not redirected" page. That verdict is IP-based,
   so no transport change helps; the query is handed to DuckDuckGo Lite, which
   serves plain HTML the tunnelling shim already handles. */
function isGoogleHost(url) {
  try {
    return /(^|\.)google\.[a-z]{2,}(\.[a-z]{2,})?$/.test(
      new URL(String(url)).hostname.toLowerCase(),
    );
  } catch (_) {
    return false;
  }
}

function searchBlocked(url, html) {
  if (!isGoogleHost(url)) return false;
  if (/\/(sorry\/index|httpservice\/retry)/i.test(String(url))) return true;
  /* The interstitial carries a /httpservice/retry/enablejs link whatever its
     wording, which is more reliable than matching the localized sentence. */
  return /httpservice\/retry|emsg=SG_REL|Please click here if you are not redirected/i.test(
    String(html || "").slice(0, 40000),
  );
}

function googleSearchQuery(url) {
  let parsed;
  try {
    parsed = new URL(String(url));
  } catch (_) {
    return "";
  }
  if (!isGoogleHost(parsed.href)) return "";
  if (!/\/(search|sorry\/index|httpservice\/retry)/i.test(parsed.pathname)) return "";
  let query = "";
  const cont = parsed.searchParams.get("continue");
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

/* Bing renders results server-side and still answers the relays, where
   DuckDuckGo has started challenging the same address. */
function searchFallbackUrl(query) {
  return "https://www.bing.com/search?q=" + encodeURIComponent(query);
}

/* The frame is a unique opaque origin, so it cannot read blob: URLs created
   here. Initial assets therefore travel as data: URLs. */
const MAX_DATA_BYTES = 2.5 * 1024 * 1024;

function bytesToDataUrl(bytes, mime) {
  let binary = "";
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode.apply(null, bytes.subarray(i, i + chunk));
  }
  return "data:" + (mime || "application/octet-stream") + ";base64," + btoa(binary);
}

function mimeFor(url, headerMime, kind) {
  const header = String(headerMime || "").split(";")[0].trim().toLowerCase();
  if (header && header !== "application/octet-stream") return header;
  const ext = (String(url).split("#")[0].split("?")[0].match(/\.([a-z0-9]+)$/i) || [])[1];
  if (ext && MIME_BY_EXT[ext.toLowerCase()]) return MIME_BY_EXT[ext.toLowerCase()];
  if (kind === "css") return "text/css";
  if (kind === "script") return "text/javascript";
  if (kind === "image") return "image/png";
  if (kind === "font") return "font/woff2";
  return "application/octet-stream";
}

function acceptFor(kind) {
  if (kind === "html")
    return "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8";
  if (kind === "css") return "text/css,*/*;q=0.1";
  if (kind === "image")
    return "image/avif,image/webp,image/apng,image/svg+xml,image/*,*/*;q=0.8";
  return "*/*";
}

/* One global limit for every Wisp stream. CSS rewriting recurses, so a
   per-stage pool alone can still fan out into dozens of simultaneous TLS
   streams and stall the WASM socket. */
const NET_LIMIT = 4;
let activeNet = 0;
const netQueue = [];

function withNetSlot(task) {
  return new Promise(function (resolve, reject) {
    const run = function () {
      activeNet++;
      Promise.resolve()
        .then(task)
        .then(resolve, reject)
        .finally(function () {
          activeNet--;
          const next = netQueue.shift();
          if (next) next();
        });
    };
    if (activeNet < NET_LIMIT) run();
    else netQueue.push(run);
  });
}

/* --------------------------------------------------------------- transport */

/* Epoxy is a 1.7 MB module (the libcurl WASM is Base64-inlined inside it). On
   the web it is the same-origin /epoxy/index.mjs. The standalone build cannot
   carry it: standalone.html is already close to the 25 MiB per-asset limit of
   the host that serves the download. There it is fetched as text from a
   CORS-enabled copy of the site and imported from a blob URL instead. */
const EPOXY_SOURCES = [
  "https://abyss-cc.pages.dev/epoxy/index.mjs",
  "https://tardigrade-fr.pages.dev/epoxy/index.mjs",
];

let epoxyPromise = null;

function epoxyExport(mod) {
  return mod.default || mod.EpoxyTransport;
}

async function fetchEpoxyModule(url) {
  const response = await fetch(url, { mode: "cors", credentials: "omit" });
  if (!response.ok) throw new Error("HTTP " + response.status);
  const source = await response.text();
  const blobUrl = URL.createObjectURL(new Blob([source], { type: "text/javascript" }));
  try {
    return await import(blobUrl);
  } finally {
    URL.revokeObjectURL(blobUrl);
  }
}

function loadEpoxy() {
  if (epoxyPromise) return epoxyPromise;
  epoxyPromise = (async function () {
    const blobs = window.__ABYSS_BLOB_URLS__;
    if (blobs && blobs["/epoxy/index.mjs"])
      return epoxyExport(await import(blobs["/epoxy/index.mjs"]));
    if (!APP.isStandalone)
      return epoxyExport(await import(APP.resolveUrl("/epoxy/index.mjs")));
    let lastError = null;
    for (const url of EPOXY_SOURCES) {
      try {
        return epoxyExport(await fetchEpoxyModule(url));
      } catch (error) {
        lastError = error;
      }
    }
    throw new Error(
      "The TLS engine could not be loaded" + (lastError ? " (" + lastError.message + ")" : "") + ".",
    );
  })().catch(function (error) {
    epoxyPromise = null;
    throw error;
  });
  return epoxyPromise;
}

let transportUrl = "";
let transportPromise = null;

function transportFor(wispUrl) {
  if (transportPromise && transportUrl === wispUrl) return transportPromise;
  transportUrl = wispUrl;
  transportPromise = (async function () {
    const Epoxy = await loadEpoxy();
    const instance = new Epoxy({ wisp: wispUrl });
    await withTimeout(instance.init(), 20000, "The TLS engine did not start");
    return instance;
  })().catch(function (error) {
    transportPromise = null;
    transportUrl = "";
    throw error;
  });
  return transportPromise;
}

async function connect(candidates) {
  if (!candidates || !candidates.length) throw new Error("No Wisp relay is available.");
  let lastError = null;
  for (let i = 0; i < candidates.length; i++) {
    try {
      return await transportFor(candidates[i]);
    } catch (error) {
      lastError = error;
    }
  }
  throw lastError || new Error("Could not reach a Wisp relay.");
}

function headerValue(headers, name) {
  const wanted = String(name).toLowerCase();
  for (const pair of headers || []) {
    if (String(pair[0]).toLowerCase() === wanted) return String(pair[1]);
  }
  return "";
}

/* ------------------------------------------------------------------ cookies */

function cookieHosts(hostname) {
  const parts = String(hostname).split(".");
  const hosts = [];
  for (let i = 0; i < parts.length - 1; i++) hosts.push(parts.slice(i).join("."));
  return hosts;
}

function cookieHeaderFor(jar, url) {
  let hostname;
  try {
    hostname = new URL(url).hostname;
  } catch (_) {
    return "";
  }
  const pairs = [];
  for (const host of cookieHosts(hostname)) {
    const entries = jar.get(host);
    if (!entries) continue;
    for (const [name, value] of entries) pairs.push(name + "=" + value);
  }
  return pairs.join("; ");
}

function storeCookies(jar, url, headers) {
  let hostname;
  try {
    hostname = new URL(url).hostname;
  } catch (_) {
    return;
  }
  for (const pair of headers || []) {
    if (String(pair[0]).toLowerCase() !== "set-cookie") continue;
    const raw = String(pair[1] || "");
    const first = raw.split(";")[0];
    const eq = first.indexOf("=");
    if (eq <= 0) continue;
    const name = first.slice(0, eq).trim();
    const value = first.slice(eq + 1).trim();
    if (!name) continue;
    const attrs = raw.toLowerCase();
    if (/;\s*max-age=0(?:;|$)/.test(attrs)) continue;
    const domainMatch = /;\s*domain=\.?([^;]+)/.exec(attrs);
    const host = domainMatch ? domainMatch[1].trim() : hostname;
    if (!jar.has(host)) jar.set(host, new Map());
    jar.get(host).set(name, value);
  }
}

/* ------------------------------------------------------------- frame shim */

/* Serialized with toString() and injected at the top of the rendered document.
 * It runs inside the sandboxed srcdoc frame, keeps navigation inside the
 * browser, and routes runtime requests and dynamic assets back to the tab,
 * which owns the Wisp transport. */
function frameShim(PAGE) {
  var seq = 0;
  var pending = new Map();
  var assetCache = new Map();
  var assetUrls = new Set();
  var MAX_PENDING = 32;
  var RPC_TIMEOUT = 45000;
  var MAX_ASSET_CACHE = 240;

  function abs(value) {
    try {
      return new URL(String(value), PAGE).href;
    } catch (e) {
      return String(value);
    }
  }

  function post(message, transfer) {
    try {
      window.parent.postMessage(message, "*", transfer || []);
    } catch (e) {}
  }

  window.addEventListener("message", function (event) {
    var data = event.data;
    if (!data || typeof data !== "object" || data.__abyssWisp !== "result") return;
    if (!Number.isInteger(data.id) || data.id <= 0) return;
    var entry = pending.get(data.id);
    if (!entry) return;
    pending.delete(data.id);
    clearTimeout(entry.timer);
    if (data.error) {
      entry.reject(new Error(String(data.error)));
      return;
    }
    if (data.body != null && !(data.body instanceof ArrayBuffer)) {
      entry.reject(new Error("Malformed response body"));
      return;
    }
    entry.resolve(data);
  });

  function rpc(type, payload, transfer) {
    return new Promise(function (resolve, reject) {
      if (pending.size >= MAX_PENDING) {
        reject(new Error("Too many pending requests"));
        return;
      }
      var id = ++seq;
      var timer = setTimeout(function () {
        if (!pending.has(id)) return;
        pending.delete(id);
        reject(new Error("Request timed out"));
      }, RPC_TIMEOUT);
      pending.set(id, { resolve: resolve, reject: reject, timer: timer });
      var message = { __abyssWisp: "request", id: id, type: type };
      Object.keys(payload).forEach(function (key) {
        message[key] = payload[key];
      });
      post(message, transfer);
    });
  }

  function headerPairs(input) {
    var out = [];
    try {
      if (!input) return out;
      if (typeof input.forEach === "function" && !Array.isArray(input)) {
        input.forEach(function (value, key) {
          out.push([String(key), String(value)]);
        });
      } else if (Array.isArray(input)) {
        input.forEach(function (pair) {
          out.push([String(pair[0]), String(pair[1])]);
        });
      } else {
        Object.keys(input).forEach(function (key) {
          out.push([String(key), String(input[key])]);
        });
      }
    } catch (e) {}
    return out;
  }

  function bodyToPayload(body, payload) {
    if (body == null) return Promise.resolve();
    if (typeof body === "string") {
      payload.body = body;
      return Promise.resolve();
    }
    if (typeof URLSearchParams !== "undefined" && body instanceof URLSearchParams) {
      payload.body = body.toString();
      payload.headers.push(["content-type", "application/x-www-form-urlencoded"]);
      return Promise.resolve();
    }
    if (typeof FormData !== "undefined" && body instanceof FormData) {
      payload.body = new URLSearchParams(body).toString();
      payload.headers.push(["content-type", "application/x-www-form-urlencoded"]);
      return Promise.resolve();
    }
    if (typeof Blob !== "undefined" && body instanceof Blob) {
      return body.arrayBuffer().then(function (buffer) {
        payload.body = buffer;
      });
    }
    if (body instanceof ArrayBuffer) {
      payload.body = body;
      return Promise.resolve();
    }
    if (ArrayBuffer.isView(body)) {
      payload.body = body.buffer.slice(body.byteOffset, body.byteOffset + body.byteLength);
      return Promise.resolve();
    }
    payload.body = String(body);
    return Promise.resolve();
  }

  function mimeFromHeaders(headers, url) {
    var found = "";
    (headers || []).forEach(function (pair) {
      if (String(pair[0]).toLowerCase() === "content-type") found = String(pair[1]);
    });
    if (found) return found.split(";")[0].trim();
    var ext = (String(url).split("#")[0].split("?")[0].match(/\.([a-z0-9]+)$/i) || [])[1];
    var map = {
      png: "image/png", jpg: "image/jpeg", jpeg: "image/jpeg", gif: "image/gif",
      webp: "image/webp", avif: "image/avif", svg: "image/svg+xml", ico: "image/x-icon",
      css: "text/css", js: "text/javascript", mjs: "text/javascript",
      woff: "font/woff", woff2: "font/woff2", ttf: "font/ttf", otf: "font/otf",
      json: "application/json",
    };
    return map[String(ext || "").toLowerCase()] || "application/octet-stream";
  }

  function request(url, init) {
    init = init || {};
    var payload = {
      url: abs(url),
      method: String(init.method || "GET").toUpperCase(),
      headers: headerPairs(init.headers),
      referer: PAGE,
    };
    return bodyToPayload(init.body, payload)
      .then(function () {
        var transfer = payload.body instanceof ArrayBuffer ? [payload.body] : [];
        return rpc("fetch", payload, transfer);
      })
      .then(function (result) {
        return {
          status: result.status,
          statusText: result.statusText || "",
          headers: result.headers || [],
          body: result.body || new ArrayBuffer(0),
          mime: mimeFromHeaders(result.headers, abs(url)),
          url: result.url,
        };
      });
  }

  window.__abyssWispRequest = request;

  function doFetch(url, options) {
    return request(url, options).then(function (result) {
      var headers = new Headers();
      (result.headers || []).forEach(function (pair) {
        try {
          headers.append(pair[0], pair[1]);
        } catch (e) {}
      });
      var empty = result.status === 204 || result.status === 304;
      return new Response(empty ? null : result.body, {
        status: result.status,
        statusText: result.statusText,
        headers: headers,
      });
    });
  }

  var nativeFetch = window.fetch ? window.fetch.bind(window) : null;

  window.fetch = function (input, init) {
    var raw = typeof input === "string" ? input : input && input.url;
    if (!raw) {
      if (nativeFetch) return nativeFetch(input, init);
      return Promise.reject(new TypeError("Failed to fetch"));
    }
    if (input && typeof input !== "string") {
      var options = { method: input.method, headers: {} };
      try {
        input.headers.forEach(function (value, key) {
          options.headers[key] = value;
        });
      } catch (e) {}
      return input.arrayBuffer().then(function (buffer) {
        options.body = buffer;
        return doFetch(raw, options);
      });
    }
    return doFetch(raw, init || {});
  };

  function WispXHR() {
    this.readyState = 0;
    this.status = 0;
    this.statusText = "";
    this.response = null;
    this.responseText = "";
    this.responseType = "";
    this.responseURL = "";
    this.withCredentials = false;
    this.onreadystatechange = null;
    this.onload = null;
    this.onerror = null;
    this.onabort = null;
    this.ontimeout = null;
    this.onprogress = null;
    this._responseHeaders = "";
  }

  WispXHR.prototype.open = function (method, url) {
    this._method = String(method || "GET");
    this._url = abs(url);
    this.readyState = 1;
    this._fire();
  };

  WispXHR.prototype.setRequestHeader = function () {};

  WispXHR.prototype.getAllResponseHeaders = function () {
    return this._responseHeaders;
  };

  WispXHR.prototype.getResponseHeader = function (name) {
    var wanted = String(name).toLowerCase();
    var lines = String(this._responseHeaders || "").split("\r\n");
    for (var i = 0; i < lines.length; i++) {
      var at = lines[i].indexOf(":");
      if (at < 0) continue;
      if (lines[i].slice(0, at).toLowerCase() === wanted) return lines[i].slice(at + 1).trim();
    }
    return null;
  };

  WispXHR.prototype._fire = function () {
    if (typeof this.onreadystatechange === "function") {
      try {
        this.onreadystatechange();
      } catch (e) {}
    }
  };

  WispXHR.prototype.send = function (body) {
    var self = this;
    request(this._url, { method: this._method, body: body })
      .then(function (result) {
        self.status = result.status;
        self.statusText = result.statusText;
        self.responseURL = result.url || self._url;
        self._responseHeaders = (result.headers || [])
          .map(function (pair) {
            return pair[0] + ": " + pair[1];
          })
          .join("\r\n");
        if (self.responseType === "arraybuffer" || self.responseType === "blob") {
          self.response = self.responseType === "blob" ? new Blob([result.body]) : result.body;
          self.responseText = "";
        } else {
          self.responseText = new TextDecoder().decode(new Uint8Array(result.body));
          self.response = self.responseText;
        }
        self.readyState = 4;
        self._fire();
        if (typeof self.onload === "function") self.onload();
      })
      .catch(function (error) {
        self.status = 0;
        self.readyState = 4;
        self._fire();
        if (typeof self.onerror === "function") self.onerror(error);
      });
  };

  WispXHR.prototype.abort = function () {};

  window.XMLHttpRequest = WispXHR;

  if (navigator.sendBeacon) {
    navigator.sendBeacon = function (url, data) {
      request(url, { method: "POST", body: data }).catch(function () {});
      return true;
    };
  }

  function navigate(url, method, body) {
    var target = abs(url);
    if (!/^https?:/i.test(target)) return;
    post({
      __abyssWisp: "request",
      id: ++seq,
      type: "navigate",
      url: target,
      method: method || "GET",
      body: body || "",
    });
  }

  window.__abyssWispNavigate = navigate;
  window.__virtualLocation = {
    href: PAGE,
    pageUrl: PAGE,
    assign: function (url) {
      navigate(url);
    },
    replace: function (url) {
      navigate(url);
    },
  };

  window.open = function (url) {
    if (url) navigate(url);
    return window;
  };

  document.addEventListener(
    "click",
    function (event) {
      if (event.defaultPrevented || event.button !== 0) return;
      if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      var target = event.target;
      var anchor = target && target.closest ? target.closest("a[href]") : null;
      if (!anchor) return;
      var href = anchor.getAttribute("href") || "";
      if (!href || /^(#|javascript:|mailto:|tel:|data:|blob:)/i.test(href)) return;
      var resolved = abs(href);
      if (!/^https?:/i.test(resolved)) return;
      event.preventDefault();
      navigate(resolved);
    },
    true,
  );

  document.addEventListener(
    "submit",
    function (event) {
      var form = event.target;
      if (!form || String(form.tagName || "").toUpperCase() !== "FORM") return;
      event.preventDefault();
      var action = form.getAttribute("action") || PAGE;
      var method = String(form.getAttribute("method") || "GET").toUpperCase();
      var params = new URLSearchParams();
      try {
        new FormData(form).forEach(function (value, key) {
          if (typeof value === "string") params.append(key, value);
        });
      } catch (e) {}
      if (method === "POST") {
        navigate(action, "POST", params.toString());
      } else {
        var url = new URL(abs(action));
        url.search = params.toString();
        navigate(url.href);
      }
    },
    true,
  );

  /* Dynamic assets: fetch through the tab and swap in the returned data URL. */
  function fetchAsset(url) {
    if (assetCache.has(url)) return assetCache.get(url);
    if (assetCache.size >= MAX_ASSET_CACHE) assetCache.clear();
    var promise = rpc("asset", { url: url })
      .then(function (result) {
        if (!result.url) return "";
        assetUrls.add(result.url);
        return result.url;
      })
      .catch(function () {
        return "";
      });
    assetCache.set(url, promise);
    return promise;
  }

  window.addEventListener("pagehide", function () {
    assetUrls.clear();
    assetCache.clear();
  });

  var ASSET_ATTRS = ["src", "href", "poster", "data-src", "data-original", "data-background"];

  /* Setting an element's source starts the browser's own request before the
     MutationObserver below could rewrite it, so a page rendering a loader or an
     advertisement would reach the site directly from the user's address. The
     property setters therefore wait for the tunnelled data URL first. The CSP
     in the document is the backstop for anything that slips past (setAttribute,
     CSSOM-only APIs, constructs we do not model).

     A failed tunnel must leave the element untouched: the document CSP forbids
     https: subresources anyway, so the direct URL could never render — it would
     only tell the site the user's address, defeating the proxy. */
  function hookSource(proto, name) {
    var desc = Object.getOwnPropertyDescriptor(proto, name);
    if (!desc || !desc.set || !desc.get) return;
    Object.defineProperty(proto, name, {
      configurable: true,
      enumerable: desc.enumerable,
      get: desc.get,
      set: function (value) {
        var raw = String(value);
        if (!raw || /^(?:#|data:|blob:|javascript:|about:)/i.test(raw)) {
          desc.set.call(this, raw);
          return;
        }
        var url = abs(raw);
        if (!/^https?:/i.test(url)) {
          desc.set.call(this, raw);
          return;
        }
        var element = this;
        fetchAsset(url).then(
          function (dataUrl) {
            if (dataUrl) desc.set.call(element, dataUrl);
          },
          function () {},
        );
      },
    });
  }

  try {
    hookSource(HTMLImageElement.prototype, "src");
    hookSource(HTMLScriptElement.prototype, "src");
    hookSource(HTMLLinkElement.prototype, "href");
    hookSource(HTMLSourceElement.prototype, "src");
    hookSource(HTMLInputElement.prototype, "src");
  } catch (e) {}

  /* Script-driven navigation must stay inside the proxied frame. `assign` and
     `replace` are writable on Location.prototype even though `location` itself
     is an exotic object; `location.href = ...` cannot be intercepted, which is
     why the frame never gets a same-origin document that could act on it. */
  try {
    ["assign", "replace"].forEach(function (name) {
      Object.defineProperty(Location.prototype, name, {
        configurable: true,
        writable: true,
        value: function (url) {
          navigate(url);
        },
      });
    });
  } catch (e) {}

  function upgradeElement(el) {
    if (!el || el.nodeType !== 1) return;
    var tag = String(el.tagName || "").toUpperCase();
    if (tag === "A") return;
    ASSET_ATTRS.forEach(function (attr) {
      if (!el.hasAttribute || !el.hasAttribute(attr)) return;
      var raw = el.getAttribute(attr);
      if (!raw) return;
      var resolved = abs(raw);
      if (!/^https?:/i.test(resolved)) return;
      fetchAsset(resolved).then(function (dataUrl) {
        if (dataUrl) el.setAttribute(attr, dataUrl);
      });
    });
    if (tag === "IMG" || tag === "SOURCE") {
      var srcset = el.getAttribute && el.getAttribute("srcset");
      if (srcset) {
        var parts = srcset.split(",").map(function (part) {
          var bits = part.trim().split(/\s+/);
          return { url: bits.shift(), descriptor: bits.join(" ") };
        });
        Promise.all(
          parts.map(function (part) {
            var resolved = abs(part.url);
            if (!/^https?:/i.test(resolved))
              return Promise.resolve(part.url + (part.descriptor ? " " + part.descriptor : ""));
            return fetchAsset(resolved).then(function (dataUrl) {
              return dataUrl ? dataUrl + (part.descriptor ? " " + part.descriptor : "") : "";
            });
          }),
        ).then(function (list) {
          var kept = list.filter(function (entry) {
            return entry;
          });
          if (kept.length) el.setAttribute("srcset", kept.join(", "));
          else el.removeAttribute("srcset");
        });
      }
    }
  }

  var observer = new MutationObserver(function (records) {
    records.forEach(function (record) {
      if (record.type === "attributes") {
        upgradeElement(record.target);
        return;
      }
      Array.prototype.forEach.call(record.addedNodes, function (node) {
        if (node.nodeType !== 1) return;
        upgradeElement(node);
        if (node.querySelectorAll) {
          node
            .querySelectorAll("img,script,link,video,audio,source,[data-src],[data-background]")
            .forEach(upgradeElement);
        }
      });
    });
  });
  observer.observe(document.documentElement, {
    childList: true,
    subtree: true,
    attributes: true,
    attributeFilter: ["src", "href", "poster", "srcset", "data-src", "data-background"],
  });

  try {
    var backgroundImage = Object.getOwnPropertyDescriptor(
      CSSStyleDeclaration.prototype,
      "backgroundImage",
    );
    if (backgroundImage && backgroundImage.set) {
      Object.defineProperty(CSSStyleDeclaration.prototype, "backgroundImage", {
        configurable: true,
        enumerable: backgroundImage.enumerable,
        get: backgroundImage.get,
        set: function (value) {
          var self = this;
          var match = /url\((['"]?)([^)'"]+)\1\)/i.exec(String(value));
          if (match) {
            var url = abs(match[2]);
            if (/^https?:/i.test(url)) {
              fetchAsset(url).then(function (dataUrl) {
                if (dataUrl)
                  backgroundImage.set.call(self, String(value).replace(match[0], 'url("' + dataUrl + '")'));
              });
              return;
            }
          }
          backgroundImage.set.call(self, value);
        },
      });
    }
  } catch (e) {}

  try {
    var setProperty = CSSStyleDeclaration.prototype.setProperty;
    CSSStyleDeclaration.prototype.setProperty = function (name, value, priority) {
      var self = this;
      if (/^background(-image)?$/i.test(String(name)) && value) {
        var match = /url\((['"]?)([^)'"]+)\1\)/i.exec(String(value));
        if (match) {
          var url = abs(match[2]);
          if (/^https?:/i.test(url)) {
            fetchAsset(url).then(function (dataUrl) {
              if (dataUrl)
                setProperty.call(
                  self,
                  name,
                  String(value).replace(match[0], 'url("' + dataUrl + '")'),
                  priority,
                );
            });
            return;
          }
        }
      }
      return setProperty.call(this, name, value, priority);
    };
  } catch (e) {}
}

function errorDocument(url, message) {
  return (
    '<!doctype html><meta charset="utf-8"><style>' +
    "html,body{height:100%;margin:0}body{display:flex;align-items:center;justify-content:center;" +
    "font:15px/1.6 system-ui,sans-serif;background:#141414;color:#e7e7e7;padding:32px;box-sizing:border-box}" +
    ".card{max-width:34em}.card h1{font-size:18px;margin:0 0 8px}.card p{margin:0 0 12px;color:#a9a9a9}" +
    ".card code{color:#f0a35e;word-break:break-all}</style>" +
    '<div class="card"><h1>This page could not be opened</h1><p>' +
    escapeHtml(message) +
    "</p><p><code>" +
    escapeHtml(url) +
    "</code></p></div>"
  );
}

/* ------------------------------------------------------------- frame client */

export function createWispFrame(element, initialUrl, options) {
  options = options || {};
  const listeners = [];
  const jar = new Map();
  const assets = new Map();
  const cssStack = new Set();
  const candidates = (Array.isArray(options.wispUrls) ? options.wispUrls : []).filter(function (url) {
    return typeof url === "string" && /^wss?:\/\//i.test(url);
  });

  let pageUrl = String(initialUrl || "");
  let currentUrl = pageUrl;
  let generation = 0;
  let active = true;
  let assetCount = 0;

  element.setAttribute(
    "sandbox",
    "allow-scripts allow-forms allow-modals allow-popups allow-downloads",
  );

  function notify(url) {
    listeners.slice().forEach(function (listener) {
      try {
        listener({ url: url });
      } catch (_) {}
    });
  }

  /* --------------------------------------------------------------- requests */

  async function request(url, opts) {
    opts = opts || {};
    if (!/^https?:\/\//i.test(url)) throw new Error("Refused a non-HTTP URL.");
    const transport = await connect(candidates);
    let method = String(opts.method || "GET").toUpperCase();
    const headers = [
      ["user-agent", navigator.userAgent],
      ["accept", opts.accept || "*/*"],
      ["accept-language", "en-US,en;q=0.9"],
    ];
    const cookie = cookieHeaderFor(jar, url);
    if (cookie) headers.push(["cookie", cookie]);
    if (opts.referer) headers.push(["referer", opts.referer]);
    if (Array.isArray(opts.headers)) {
      for (const pair of opts.headers) {
        if (!Array.isArray(pair) || pair.length < 2) continue;
        const name = String(pair[0]);
        const value = String(pair[1]);
        if (!/^[a-z0-9!#$%&'*+.^_`|~-]+$/i.test(name) || name.length > 64) continue;
        if (value.length > 4096 || /[\r\n\0]/.test(value)) continue;
        headers.push([name.toLowerCase(), value]);
      }
    }

    let body = opts.body == null ? null : opts.body;
    if (typeof body === "string") body = new TextEncoder().encode(body);
    if (body && body.byteLength > 2 * 1024 * 1024) throw new Error("Request body too large.");

    let response = await withNetSlot(function () {
      return withTimeout(
        transport.request(new URL(url), method, body, headers),
        60000,
        "The request to " + hostOf(url) + " timed out",
      );
    });
    let bytes = new Uint8Array(
      await withTimeout(
        new Response(response.body).arrayBuffer(),
        45000,
        "The response from " + hostOf(url) + " timed out",
      ),
    );
    let status = response.status;
    let responseHeaders = response.headers;
    let finalUrl = url;
    storeCookies(jar, finalUrl, responseHeaders);

    let hops = 0;
    while (status >= 300 && status < 400 && hops < 6) {
      const location = headerValue(responseHeaders, "location");
      if (!location) break;
      hops++;
      finalUrl = absolute(location, finalUrl);
      const nextMethod = status === 307 || status === 308 ? method : "GET";
      response = await withNetSlot(function () {
        return withTimeout(
          transport.request(
            new URL(finalUrl),
            nextMethod,
            nextMethod === "GET" ? null : body,
            headers,
          ),
          60000,
          "The redirect to " + hostOf(finalUrl) + " timed out",
        );
      });
      responseHeaders = response.headers;
      status = response.status;
      bytes = new Uint8Array(
        await withTimeout(new Response(response.body).arrayBuffer(), 45000, "The redirect timed out"),
      );
      storeCookies(jar, finalUrl, responseHeaders);
      method = nextMethod;
    }

    return {
      url: finalUrl,
      status: status,
      statusText: response.statusText || "",
      headers: responseHeaders,
      bytes: bytes,
      mime: headerValue(responseHeaders, "content-type").split(";")[0].trim().toLowerCase(),
    };
  }

  function hostOf(url) {
    try {
      return new URL(url).host;
    } catch (_) {
      return url;
    }
  }

  /* ----------------------------------------------------------------- assets */

  function asset(url, kind) {
    if (assets.has(url)) return assets.get(url);
    const promise = (async function () {
      /* Video/audio would download a whole stream into JS memory; leave those
         pointing at the real URL and let the media element try. */
      if (/\.(?:mp4|webm|ogv|mov|m4v|mp3|m4a|aac|ogg|oga|wav|flac)(?:$|[?#])/i.test(url)) return url;
      if (assets.size > 260 || assetCount > 400) return url;
      if (cssStack.has(url)) return url;
      try {
        const response = await withTimeout(
          request(url, { accept: acceptFor(kind), referer: pageUrl }),
          25000,
          "An asset timed out",
        );
        if (response.status >= 400) throw new Error("HTTP " + response.status);
        let mime = mimeFor(url, response.mime, kind);
        let bytes = response.bytes;
        if (kind === "css" || mime === "text/css") {
          cssStack.add(url);
          try {
            const text = decodeText(bytes);
            bytes = new TextEncoder().encode(await rewriteCss(text, response.url));
            mime = "text/css";
          } finally {
            cssStack.delete(url);
          }
        }
        if (bytes.length > MAX_DATA_BYTES) return url;
        assetCount++;
        return bytesToDataUrl(bytes, mime);
      } catch (_) {
        return "";
      }
    })();
    assets.set(url, promise);
    return promise;
  }

  async function rewriteCss(css, baseUrl) {
    const IMPORT_RE = /@import\s+(?:url\(\s*(['"]?)([^)'"]+)\1\s*\)|(['"])([^'"]+)\3)([^;]*);/gi;
    const URL_RE = /url\(\s*(['"]?)([^)'"]+)\1\s*\)/gi;

    const imports = [];
    String(css).replace(IMPORT_RE, function (match, q1, u1, q2, u2) {
      const raw = u1 || u2;
      if (raw && !skipUrl(raw)) imports.push(raw);
      return match;
    });

    const importMap = new Map();
    await mapPool([...new Set(imports)], 5, async function (raw) {
      const url = absolute(raw, baseUrl);
      if (cssStack.has(url)) return;
      const value = await asset(url, "css");
      if (value) importMap.set(raw, value);
    });

    let output = String(css).replace(IMPORT_RE, function (match, q1, u1, q2, u2, tail) {
      const raw = u1 || u2;
      const value = importMap.get(raw);
      if (!value) return match;
      return '@import url("' + value + '")' + (tail && tail.trim() ? " " + tail.trim() : "") + ";";
    });

    const urls = [];
    output.replace(URL_RE, function (match, quote, raw) {
      if (raw && !skipUrl(raw)) urls.push(raw);
      return match;
    });

    const urlMap = new Map();
    await mapPool([...new Set(urls)], 8, async function (raw) {
      const url = absolute(raw, baseUrl);
      if (!/^https?:\/\//i.test(url)) return;
      const value = await asset(url, "asset");
      if (value) urlMap.set(raw, value);
    });

    return output.replace(URL_RE, function (match, quote, raw) {
      if (!raw || skipUrl(raw)) return match;
      const value = urlMap.get(raw);
      return value ? 'url("' + value + '")' : match;
    });
  }

  /* ------------------------------------------------------------ page render */

  function rewriteSrcset(element, attribute, kind, page) {
    const value = element.getAttribute(attribute);
    if (!value) return null;
    const parsed = value
      .split(",")
      .map(function (part) {
        const bits = part.trim().split(/\s+/);
        return { url: bits.shift(), descriptor: bits.join(" ") };
      })
      .filter(function (candidate) {
        return candidate.url;
      });

    return async function () {
      const rewritten = await Promise.all(
        parsed.map(async function (candidate) {
          if (skipUrl(candidate.url)) return candidate;
          const url = absolute(candidate.url, page);
          if (!/^https?:\/\//i.test(url)) return candidate;
          const dataUrl = await asset(url, kind);
          return { url: dataUrl, descriptor: candidate.descriptor };
        }),
      );
      const best = rewritten.slice().sort(function (a, b) {
        return (parseFloat(b.descriptor) || 1) - (parseFloat(a.descriptor) || 1);
      })[0];
      const tag = String(element.tagName || "").toLowerCase();
      if (best && best.url && tag === "img") element.setAttribute("src", best.url);
      element.removeAttribute(attribute);
      if (tag === "img") element.removeAttribute("sizes");
    };
  }

  async function buildDocument(page, html, notice) {
    const doc = new DOMParser().parseFromString(String(html), "text/html");
    if (!doc.documentElement) return "";
    if (!doc.head) {
      const head = doc.createElement("head");
      doc.documentElement.insertBefore(head, doc.documentElement.firstChild);
    }
    if (!doc.body) doc.documentElement.append(doc.createElement("body"));

    /* A page-controlled CSP or refresh would fight the tunnelled resources. */
    for (const meta of [...doc.querySelectorAll("meta[http-equiv]")]) {
      const equiv = String(meta.getAttribute("http-equiv") || "").toLowerCase();
      if (
        equiv === "content-security-policy" ||
        equiv === "content-security-policy-report-only" ||
        equiv === "x-frame-options" ||
        equiv === "refresh"
      ) {
        meta.remove();
      }
    }
    for (const base of doc.querySelectorAll("base")) base.remove();

    /* Every subresource is already a data: URL; anything the page adds later
       must come back through the shim as well. Without this, one missed
       rewrite (a lazy loader, an ad script, a picture element) would connect
       to the site straight from the user's address. */
    const csp = doc.createElement("meta");
    csp.setAttribute("http-equiv", "Content-Security-Policy");
    csp.setAttribute(
      "content",
      "default-src 'none'; script-src 'unsafe-inline' 'unsafe-eval' data: blob:; " +
        "style-src 'unsafe-inline' data:; img-src data: blob:; font-src data:; " +
        "media-src data: blob:; connect-src 'none'; frame-src 'none'; child-src 'none'; " +
        "object-src 'none'; form-action 'none'; base-uri 'none'",
    );
    const referrer = doc.createElement("meta");
    referrer.setAttribute("name", "referrer");
    referrer.setAttribute("content", "no-referrer");
    doc.head.append(csp, referrer);

    const shim = doc.createElement("script");
    shim.textContent =
      "(" + frameShim.toString() + ")(" + JSON.stringify(page) + ");";
    (doc.head || doc.documentElement).prepend(shim);

    const jobs = [];

    function rewriteAttribute(node, attribute, kind) {
      const raw = node.getAttribute(attribute);
      if (!raw || skipUrl(raw)) return;
      const url = absolute(raw, page);
      if (!/^https?:\/\//i.test(url)) return;
      jobs.push(async function () {
        const dataUrl = await asset(url, kind);
        if (dataUrl) node.setAttribute(attribute, dataUrl);
      });
    }

    for (const link of doc.querySelectorAll("link[href]")) {
      const rel = String(link.getAttribute("rel") || "").toLowerCase();
      const as = String(link.getAttribute("as") || "").toLowerCase();
      if (rel.includes("stylesheet")) rewriteAttribute(link, "href", "css");
      else if (/(icon|preload|prefetch|manifest)/.test(rel)) {
        if (as === "style") rewriteAttribute(link, "href", "css");
        else if (as === "script") rewriteAttribute(link, "href", "script");
        else if (as === "font") rewriteAttribute(link, "href", "font");
        else if (as === "image") rewriteAttribute(link, "href", "image");
        else if (rel.includes("icon")) rewriteAttribute(link, "href", "image");
      }
      link.removeAttribute("integrity");
      link.removeAttribute("crossorigin");
    }

    for (const script of doc.querySelectorAll("script[src]")) {
      rewriteAttribute(script, "src", "script");
      script.removeAttribute("integrity");
      script.removeAttribute("crossorigin");
    }

    for (const image of doc.querySelectorAll("img")) {
      for (const attribute of ["src", "data-src", "data-original", "data-lazy-src"]) {
        rewriteAttribute(image, attribute, "image");
      }
      for (const attribute of ["srcset", "data-srcset"]) {
        const job = rewriteSrcset(image, attribute, "image", page);
        if (job) jobs.push(job);
      }
      image.removeAttribute("loading");
      image.removeAttribute("decoding");
      image.removeAttribute("fetchpriority");
    }

    for (const source of doc.querySelectorAll("source")) {
      const parent = source.parentElement
        ? String(source.parentElement.tagName || "").toLowerCase()
        : "";
      if (parent === "video" || parent === "audio") {
        for (const attribute of ["src", "srcset"]) {
          const raw = source.getAttribute(attribute);
          if (!raw) continue;
          const url = absolute(raw, page);
          if (/^https?:\/\//i.test(url)) source.setAttribute(attribute, url);
        }
        continue;
      }
      rewriteAttribute(source, "src", "image");
      const job = rewriteSrcset(source, "srcset", "image", page);
      if (job) jobs.push(job);
    }

    for (const video of doc.querySelectorAll("video")) {
      for (const attribute of ["src", "poster"]) {
        const raw = video.getAttribute(attribute);
        if (!raw) continue;
        const url = absolute(raw, page);
        if (!/^https?:\/\//i.test(url)) continue;
        if (attribute === "poster") rewriteAttribute(video, "poster", "image");
        else video.setAttribute("src", url);
      }
      video.setAttribute("preload", "none");
    }
    for (const audio of doc.querySelectorAll("audio")) {
      const raw = audio.getAttribute("src");
      const url = raw ? absolute(raw, page) : "";
      if (/^https?:\/\//i.test(url)) audio.setAttribute("src", url);
      audio.setAttribute("preload", "none");
    }

    for (const input of doc.querySelectorAll('input[type="image"][src]')) {
      rewriteAttribute(input, "src", "image");
    }
    for (const image of doc.querySelectorAll("svg image")) {
      rewriteAttribute(image, "href", "image");
      rewriteAttribute(image, "xlink:href", "image");
    }

    for (const element of doc.querySelectorAll("[style]")) {
      const style = element.getAttribute("style");
      if (!style || !/url\s*\(/i.test(style)) continue;
      jobs.push(async function () {
        element.setAttribute("style", await rewriteCss(style, page));
      });
    }
    for (const style of doc.querySelectorAll("style")) {
      const text = style.textContent || "";
      if (!/url\s*\(|@import/i.test(text)) continue;
      jobs.push(async function () {
        style.textContent = await rewriteCss(text, page);
      });
    }

    /* A framed page cannot be tunnelled as a document of its own, and letting
       it load directly would leak the request; CSP blocks it, and removing the
       source keeps the console quiet. */
    for (const node of doc.querySelectorAll("iframe[src], frame[src], object[data], embed[src]")) {
      node.removeAttribute("src");
      node.removeAttribute("data");
    }

    for (const anchor of doc.querySelectorAll("a[href]")) {
      const href = anchor.getAttribute("href");
      if (!href || skipUrl(href)) continue;
      const url = absolute(href, page);
      if (/^https?:\/\//i.test(url)) anchor.setAttribute("href", url);
      anchor.removeAttribute("ping");
    }
    for (const form of doc.querySelectorAll("form")) {
      const url = absolute(form.getAttribute("action") || page, page);
      if (/^https?:\/\//i.test(url)) form.setAttribute("action", url);
    }

    if (jobs.length) {
      await mapPool(jobs, 3, async function (job) {
        try {
          await job();
        } catch (_) {}
      });
    }

    if (notice && doc.body) {
      const banner = doc.createElement("div");
      banner.setAttribute(
        "style",
        "position:sticky;top:0;z-index:2147483647;padding:7px 12px;" +
          "font:13px/1.45 system-ui,sans-serif;background:#2a2318;color:#f0c98a;" +
          "border-bottom:1px solid #4a3a22",
      );
      banner.textContent = notice;
      doc.body.insertBefore(banner, doc.body.firstChild);
    }

    return "<!doctype html>" + doc.documentElement.outerHTML;
  }

  function plainDocument(page, result) {
    if (/^image\//i.test(result.mime)) {
      return (
        '<!doctype html><meta charset="utf-8"><style>html,body{margin:0;height:100%;background:#141414}' +
        "body{display:flex;align-items:center;justify-content:center}img{max-width:100%;max-height:100%}</style>" +
        '<img alt="" src="' +
        bytesToDataUrl(result.bytes, result.mime) +
        '">'
      );
    }
    return (
      '<!doctype html><meta charset="utf-8"><style>html,body{margin:0;height:100%;background:#141414;color:#e7e7e7}' +
      "pre{margin:0;padding:20px;white-space:pre-wrap;word-break:break-word;font:13px/1.6 ui-monospace,monospace}</style><pre>" +
      escapeHtml(decodeText(result.bytes).slice(0, 400000)) +
      "</pre>"
    );
  }

  async function render(target, method, body) {
    const mine = ++generation;
    const url = absolute(target, pageUrl || target);
    if (!/^https?:\/\//i.test(url)) return;
    try {
      let result = await request(url, {
        method: method === "POST" ? "POST" : "GET",
        body: body,
        accept: acceptFor("html"),
        referer: pageUrl && pageUrl !== url ? pageUrl : "",
      });
      if (!element.isConnected || mine !== generation) return;
      let notice = "";
      const landed = result.url || url;
      if (
        searchBlocked(
          landed,
          result.bytes.length < 400000 ? decodeText(result.bytes) : "",
        )
      ) {
        const query = googleSearchQuery(url) || googleSearchQuery(landed);
        if (query) {
          result = await request(searchFallbackUrl(query), {
            method: "GET",
            accept: acceptFor("html"),
            referer: "",
          });
          if (!element.isConnected || mine !== generation) return;
          notice = "Google blocks this network, so the search ran on Bing instead.";
        }
      }
      pageUrl = result.url || url;
      currentUrl = pageUrl;

      const isHtml = !result.mime || result.mime.indexOf("html") !== -1 || result.mime.indexOf("xml") !== -1;
      let html;
      if (!isHtml) {
        html = plainDocument(pageUrl, result);
      } else if (result.status >= 400 && !result.bytes.length) {
        html = errorDocument(pageUrl, "The page could not be loaded (HTTP " + result.status + ").");
      } else {
        html = await buildDocument(pageUrl, decodeText(result.bytes), notice);
      }
      if (!element.isConnected || mine !== generation) return;
      element.removeAttribute("src");
      element.srcdoc = html || errorDocument(pageUrl, "The page returned no content.");
      notify(currentUrl);
    } catch (error) {
      if (!element.isConnected || mine !== generation) return;
      currentUrl = url;
      element.removeAttribute("src");
      element.srcdoc = errorDocument(
        url,
        (error && error.message) || "The page could not be loaded.",
      );
      notify(currentUrl);
    }
  }

  /* ------------------------------------------------------ frame RPC replies */

  function reply(message, transfer) {
    if (!element.isConnected) return;
    try {
      if (element.contentWindow) element.contentWindow.postMessage(message, "*", transfer || []);
    } catch (_) {}
  }

  async function onMessage(event) {
    if (!active || !element.isConnected) {
      if (!element.isConnected) window.removeEventListener("message", onMessage);
      return;
    }
    if (event.source !== element.contentWindow) return;
    const data = event.data;
    if (!data || typeof data !== "object" || data.__abyssWisp !== "request") return;

    if (data.type === "navigate") {
      if (data.url && /^https?:\/\//i.test(String(data.url)))
        render(String(data.url), data.method, typeof data.body === "string" ? data.body : "");
      return;
    }

    if (!Number.isInteger(data.id) || data.id <= 0) return;
    const base = { __abyssWisp: "result", id: data.id };

    try {
      if (data.type === "fetch") {
        const result = await request(String(data.url), {
          method: data.method,
          body: data.body,
          headers: Array.isArray(data.headers) ? data.headers : [],
          referer: pageUrl,
        });
        reply(
          Object.assign(base, {
            status: result.status,
            statusText: result.statusText,
            headers: result.headers,
            body: result.bytes.buffer,
            url: result.url,
            type: result.mime,
          }),
          [result.bytes.buffer],
        );
        return;
      }
      if (data.type === "asset") {
        const value = /^https?:\/\//i.test(String(data.url || ""))
          ? await asset(String(data.url), "asset")
          : "";
        reply(Object.assign(base, { url: value }));
        return;
      }
      reply(Object.assign(base, { error: "Unsupported request type" }));
    } catch (error) {
      reply(Object.assign(base, { error: (error && error.message) || "Request failed" }));
    }
  }

  window.addEventListener("message", onMessage);

  return {
    go: function (url, method, body) {
      return render(url, method, body);
    },
    reload: function () {
      return render(currentUrl, "GET");
    },
    unrewriteUrl: function (url) {
      return url;
    },
    addEventListener: function (type, listener) {
      if (type === "urlchange") listeners.push(listener);
      else element.addEventListener(type, listener);
    },
    destroy: function () {
      active = false;
      generation++;
      window.removeEventListener("message", onMessage);
    },
  };
}
