/* Runtime shim injected at the top of every rendered page.
 * It runs inside the sandboxed srcdoc frame, keeps navigation inside the
 * browser, and routes runtime network requests and dynamic assets back to the
 * host, which owns the Epoxy/Wisp transport. */
(function () {
  "use strict";

  var PAGE = "__PAGE_URL__";
  var seq = 0;
  var pending = new Map();
  var assetCache = new Map();
  var assetBlobs = new Set();
  var MAX_PENDING = 32;
  var RPC_TIMEOUT = 45000;
  var MAX_ASSET_CACHE = 240;

  function abs(value) {
    try { return new URL(String(value), PAGE).href; } catch (e) { return String(value); }
  }

  function post(message, transfer) {
    try { window.parent.postMessage(message, "*", transfer || []); } catch (e) {}
  }

  window.addEventListener("message", function (event) {
    var data = event.data;
    if (!data || typeof data !== "object" || data.__wispBrowser !== "result") return;
    if (!Number.isInteger(data.id) || data.id <= 0) return;
    var entry = pending.get(data.id);
    if (!entry) return;
    pending.delete(data.id);
    clearTimeout(entry.timer);
    if (data.error) { entry.reject(new Error(String(data.error))); return; }
    if (data.body != null && !(data.body instanceof ArrayBuffer)) {
      entry.reject(new Error("Malformed response body"));
      return;
    }
    entry.resolve(data);
  });

  window.addEventListener("messageerror", function () { /* drop undecodable */ });

  function rpc(type, payload, transfer) {
    return new Promise(function (resolve, reject) {
      if (pending.size >= MAX_PENDING) { reject(new Error("Too many pending requests")); return; }
      var id = ++seq;
      var timer = setTimeout(function () {
        if (!pending.has(id)) return;
        pending.delete(id);
        reject(new Error("Request timed out"));
      }, RPC_TIMEOUT);
      pending.set(id, { resolve: resolve, reject: reject, timer: timer });
      var message = { __wispBrowser: "request", id: id, type: type };
      Object.keys(payload).forEach(function (key) { message[key] = payload[key]; });
      post(message, transfer);
    });
  }

  function headerPairs(input) {
    var out = [];
    try {
      if (!input) return out;
      if (typeof input.forEach === "function" && !Array.isArray(input)) {
        input.forEach(function (value, key) { out.push([String(key), String(value)]); });
      } else if (Array.isArray(input)) {
        input.forEach(function (pair) { out.push([String(pair[0]), String(pair[1])]); });
      } else {
        Object.keys(input).forEach(function (key) { out.push([String(key), String(input[key])]); });
      }
    } catch (e) {}
    return out;
  }

  function bodyToPayload(body, payload) {
    if (body == null) return Promise.resolve();
    if (typeof body === "string") { payload.body = body; return Promise.resolve(); }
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
      return body.arrayBuffer().then(function (buffer) { payload.body = buffer; });
    }
    if (body instanceof ArrayBuffer) { payload.body = body; return Promise.resolve(); }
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
      mp4: "video/mp4", webm: "video/webm", mp3: "audio/mpeg", ogg: "audio/ogg",
      json: "application/json", html: "text/html", htm: "text/html"
    };
    return map[String(ext || "").toLowerCase()] || "application/octet-stream";
  }

  function request(url, init) {
    init = init || {};
    var payload = {
      url: abs(url),
      method: String(init.method || "GET").toUpperCase(),
      headers: headerPairs(init.headers),
      referer: PAGE
    };
    return bodyToPayload(init.body, payload).then(function () {
      var transfer = payload.body instanceof ArrayBuffer ? [payload.body] : [];
      return rpc("fetch", payload, transfer);
    }).then(function (result) {
      var body = result.body || new ArrayBuffer(0);
      return {
        status: result.status,
        statusText: result.statusText || "",
        headers: result.headers || [],
        body: body,
        mime: mimeFromHeaders(result.headers, abs(url))
      };
    });
  }
  window.__wispRequest = request;

  var realFetch = window.fetch ? window.fetch.bind(window) : null;
  function doFetch(url, options) {
    return request(url, options).then(function (result) {
      var headers = new Headers();
      (result.headers || []).forEach(function (pair) {
        try { headers.append(pair[0], pair[1]); } catch (e) {}
      });
      var empty = result.status === 204 || result.status === 304;
      return new Response(empty ? null : result.body, {
        status: result.status,
        statusText: result.statusText,
        headers: headers
      });
    });
  }
  window.fetch = function (input, init) {
    var raw = typeof input === "string" ? input : (input && input.url);
    if (!raw) {
      if (realFetch) return realFetch(input, init);
      return Promise.reject(new TypeError("Failed to fetch"));
    }
    var url = abs(raw);
    if (!/^https?:/i.test(url)) {
      if (realFetch) return realFetch(input, init);
      return Promise.reject(new TypeError("Unsupported scheme: " + url));
    }
    if (input && typeof input !== "string") {
      var options = { method: input.method, headers: {} };
      try { input.headers.forEach(function (value, key) { options.headers[key] = value; }); } catch (e) {}
      return input.arrayBuffer().then(function (buffer) {
        options.body = buffer;
        return doFetch(url, options);
      });
    }
    return doFetch(url, init || {});
  };

  /* Minimal XMLHttpRequest on top of the same transport. */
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
    this._headers = {};
    this._responseHeaders = "";
    this._aborted = false;
  }
  WispXHR.prototype.open = function (method, url) {
    this._method = String(method || "GET");
    this._url = abs(url);
    this.readyState = 1;
    this._fire();
  };
  WispXHR.prototype.setRequestHeader = function (name, value) {
    this._headers[name] = value;
  };
  WispXHR.prototype.getAllResponseHeaders = function () {
    return this._responseHeaders;
  };
  WispXHR.prototype.getResponseHeader = function (name) {
    var match = new RegExp("^" + String(name).replace(/[.*+?^${}()|[\]\\]/g, "\\$&") + ":\\s*(.*)$", "im").exec(this._responseHeaders);
    return match ? match[1] : null;
  };
  WispXHR.prototype.abort = function () {
    this._aborted = true;
    if (typeof this.onabort === "function") this.onabort();
  };
  WispXHR.prototype.addEventListener = function (type, listener) {
    if (type === "load") this.onload = listener;
    else if (type === "error") this.onerror = listener;
    else if (type === "readystatechange") this.onreadystatechange = listener;
  };
  WispXHR.prototype._fire = function () {
    if (typeof this.onreadystatechange === "function") this.onreadystatechange();
  };
  WispXHR.prototype.send = function (body) {
    var self = this;
    request(this._url, { method: this._method || "GET", headers: this._headers, body: body }).then(function (result) {
      if (self._aborted) return;
      self.status = result.status;
      self.statusText = result.statusText;
      self.responseURL = self._url;
      self._responseHeaders = (result.headers || []).map(function (pair) {
        return pair[0] + ": " + pair[1];
      }).join("\r\n");
      if (self.responseType === "arraybuffer") self.response = result.body;
      else if (self.responseType === "blob") self.response = new Blob([result.body], { type: result.mime });
      else if (self.responseType === "json") {
        try { self.response = JSON.parse(new TextDecoder().decode(result.body)); } catch (e) { self.response = null; }
      } else {
        self.responseText = new TextDecoder().decode(result.body);
        self.response = self.responseText;
      }
      self.readyState = 4;
      self._fire();
      if (typeof self.onload === "function") self.onload();
    }).catch(function (error) {
      if (self._aborted) return;
      self.status = 0;
      self.readyState = 4;
      self._fire();
      if (typeof self.onerror === "function") self.onerror(error);
    });
  };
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
      __wispBrowser: "request",
      id: ++seq,
      type: "navigate",
      url: target,
      method: method || "GET",
      body: body || ""
    });
  }
  window.__wispNavigate = navigate;
  window.__virtualLocation = {
    href: PAGE,
    pageUrl: PAGE,
    assign: function (url) { navigate(url); },
    replace: function (url) { navigate(url); }
  };

  window.open = function (url) {
    if (url) navigate(url);
    return window;
  };

  document.addEventListener("click", function (event) {
    if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    var target = event.target;
    var anchor = target && target.closest ? target.closest("a[href]") : null;
    if (!anchor) return;
    var href = anchor.getAttribute("href") || "";
    if (!href || /^(#|javascript:|mailto:|tel:|data:|blob:)/i.test(href)) return;
    var resolved = abs(href);
    if (!/^https?:/i.test(resolved)) return;
    event.preventDefault();
    navigate(resolved);
  }, true);

  document.addEventListener("submit", function (event) {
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
  }, true);

  /* Dynamic assets: fetch through the host and swap in local blob URLs. */
  function fetchAsset(url) {
    if (assetCache.has(url)) return assetCache.get(url);
    if (assetCache.size >= MAX_ASSET_CACHE) assetCache.clear();
    var promise = rpc("asset", { url: url }).then(function (result) {
      var blob = new Blob([result.body || new ArrayBuffer(0)], {
        type: result.type || "application/octet-stream"
      });
      var objectUrl = URL.createObjectURL(blob);
      assetBlobs.add(objectUrl);
      return objectUrl;
    }).catch(function () { return ""; });
    assetCache.set(url, promise);
    return promise;
  }

  function releaseAssets() {
    assetBlobs.forEach(function (url) { try { URL.revokeObjectURL(url); } catch (e) {} });
    assetBlobs.clear();
    assetCache.clear();
    pending.forEach(function (entry) { clearTimeout(entry.timer); entry.reject(new Error("Frame closed")); });
    pending.clear();
  }

  window.addEventListener("pagehide", releaseAssets);

  var ASSET_ATTRS = ["src", "href", "poster", "data-src", "data-original", "data-background"];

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
      fetchAsset(resolved).then(function (blobUrl) {
        if (blobUrl) el.setAttribute(attr, blobUrl);
      });
    });
    if (el.tagName === "IMG" || el.tagName === "SOURCE") {
      var srcset = el.getAttribute && el.getAttribute("srcset");
      if (srcset) {
        var parts = srcset.split(",").map(function (part) {
          var bits = part.trim().split(/\s+/);
          return { url: bits.shift(), descriptor: bits.join(" ") };
        });
        Promise.all(parts.map(function (part) {
          var resolved = abs(part.url);
          if (!/^https?:/i.test(resolved)) return Promise.resolve(part.url + (part.descriptor ? " " + part.descriptor : ""));
          return fetchAsset(resolved).then(function (blobUrl) {
            return (blobUrl || resolved) + (part.descriptor ? " " + part.descriptor : "");
          });
        })).then(function (list) {
          el.setAttribute("srcset", list.join(", "));
        });
      }
    }
    if (el.hasAttribute && el.hasAttribute("style")) {
      var style = el.getAttribute("style");
      var match = style && /url\((['"]?)([^)'"]+)\1\)/i.exec(style);
      if (match) {
        var styleUrl = abs(match[2]);
        if (/^https?:/i.test(styleUrl)) {
          fetchAsset(styleUrl).then(function (blobUrl) {
            if (blobUrl) el.setAttribute("style", style.replace(match[0], 'url("' + blobUrl + '")'));
          });
        }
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
          node.querySelectorAll("img,script,link,video,audio,source,[style],[data-src],[data-background]").forEach(upgradeElement);
        }
      });
    });
  });
  observer.observe(document.documentElement, {
    childList: true,
    subtree: true,
    attributes: true,
    attributeFilter: ["src", "href", "poster", "style", "srcset", "data-src", "data-background"]
  });

  /* CSSOM background changes do not mutate the style attribute. */
  try {
    var background = Object.getOwnPropertyDescriptor(CSSStyleDeclaration.prototype, "backgroundImage");
    if (background && background.set) {
      Object.defineProperty(CSSStyleDeclaration.prototype, "backgroundImage", {
        configurable: true,
        enumerable: background.enumerable,
        get: background.get,
        set: function (value) {
          var self = this;
          var match = /url\((['"]?)([^)'"]+)\1\)/i.exec(String(value));
          if (match) {
            var url = abs(match[2]);
            if (/^https?:/i.test(url)) {
              fetchAsset(url).then(function (blobUrl) {
                if (blobUrl) background.set.call(self, String(value).replace(match[0], 'url("' + blobUrl + '")'));
              });
              return;
            }
          }
          background.set.call(self, value);
        }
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
            fetchAsset(url).then(function (blobUrl) {
              if (blobUrl) setProperty.call(self, name, String(value).replace(match[0], 'url("' + blobUrl + '")'), priority);
            });
            return;
          }
        }
      }
      return setProperty.call(this, name, value, priority);
    };
  } catch (e) {}
})();
