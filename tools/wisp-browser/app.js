/* Wisp Browser — single-file app logic.
 * Transport: Epoxy (libcurl WASM, Base64-inlined at build time) over Wisp.
 * Rendering: HTML is fetched, every visual asset is tunnelled and rewritten to
 * a local blob URL, then the page is rendered in a sandboxed srcdoc frame.
 * No Service Worker, no local server, no /api/app-proxy. */

const EPOXY_SOURCE_B64 = "__EPOXY_SOURCE_B64__";
const BOOTSTRAP_SOURCE_B64 = "__BOOTSTRAP_SOURCE_B64__";

const els = {
  wisp: document.getElementById("wisp"),
  connect: document.getElementById("connect"),
  address: document.getElementById("address"),
  go: document.getElementById("go"),
  back: document.getElementById("back"),
  forward: document.getElementById("forward"),
  reload: document.getElementById("reload"),
  status: document.getElementById("status"),
  frame: document.getElementById("frame"),
  welcome: document.getElementById("welcome"),
  welcomeForm: document.getElementById("welcome-form"),
  welcomeUrl: document.getElementById("welcome-url"),
  drawer: document.getElementById("drawer"),
  drawerStats: document.getElementById("stats"),
  log: document.getElementById("log"),
  logs: document.getElementById("logs"),
  logsClose: document.getElementById("logs-close")
};

const state = {
  transport: null,
  transportPromise: null,
  wispUrl: readSetting("abyss-wisp-url", "wss://anura.pro/wisp/"),
  pageUrl: "",
  history: [],
  historyPos: -1,
  jar: new Map(),
  assets: new Map(),
  cssStack: new Set(),
  loadToken: 0,
  stats: { requests: 0, assets: 0, failed: 0, bytes: 0, started: 0 }
};

const MIME_BY_EXT = {
  html: "text/html", htm: "text/html", css: "text/css",
  js: "text/javascript", mjs: "text/javascript",
  png: "image/png", jpg: "image/jpeg", jpeg: "image/jpeg", gif: "image/gif",
  webp: "image/webp", avif: "image/avif", svg: "image/svg+xml", ico: "image/x-icon",
  bmp: "image/bmp", apng: "image/apng",
  woff: "font/woff", woff2: "font/woff2", ttf: "font/ttf", otf: "font/otf", eot: "application/vnd.ms-fontobject",
  mp4: "video/mp4", webm: "video/webm", ogv: "video/ogg", mp3: "audio/mpeg", ogg: "audio/ogg", wav: "audio/wav", m4a: "audio/mp4",
  json: "application/json", xml: "application/xml", pdf: "application/pdf",
  txt: "text/plain", wasm: "application/wasm", zip: "application/zip"
};

/* ---------------------------------------------------------------- utilities */

function readSetting(key, fallback) {
  try {
    const value = localStorage.getItem(key);
    return value || fallback;
  } catch (error) {
    return fallback;
  }
}

function writeSetting(key, value) {
  try { localStorage.setItem(key, value); } catch (error) {}
}

function b64ToBytes(text) {
  const binary = atob(text);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

function setStatus(text, kind) {
  els.status.textContent = text;
  els.status.className = kind || "";
}

function log(message, kind) {
  const line = document.createElement("div");
  if (kind) line.className = kind;
  const time = new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", second: "2-digit" });
  const stamp = document.createElement("time");
  stamp.textContent = time;
  line.append(stamp, document.createTextNode(message));
  els.log.append(line);
  while (els.log.childElementCount > 400) els.log.firstElementChild.remove();
  els.log.scrollTop = els.log.scrollHeight;
}

function updateStats() {
  const mb = (state.stats.bytes / 1048576).toFixed(1);
  els.drawerStats.textContent =
    `${state.stats.requests} requests · ${state.stats.assets} assets · ` +
    `${state.stats.failed} failed · ${mb} MB · wisp: ${state.transport ? "connected" : "idle"}`;
}

function updateNav() {
  els.back.disabled = state.historyPos <= 0;
  els.forward.disabled = state.historyPos >= state.history.length - 1;
  els.reload.disabled = !state.pageUrl;
}

function hostLabel(url) {
  try { return new URL(url).host; } catch (error) { return url; }
}

function absolute(value, base) {
  try { return new URL(String(value), base).href; } catch (error) { return String(value); }
}

function skipUrl(value) {
  return /^(?:#|data:|blob:|javascript:|mailto:|tel:|about:|chrome-extension:|moz-extension:)/i.test(String(value || "").trim());
}

function normalizeWisp(value) {
  let url = String(value || "").trim();
  if (!url) return "";
  if (!/^wss?:\/\//i.test(url)) return "";
  if (!url.endsWith("/")) url += "/";
  return url;
}

function destination(value) {
  const query = String(value || "").trim();
  if (!query) return "";
  if (/^https?:\/\//i.test(query)) return query;
  if (/^[\w-]+(?:\.[\w-]+)+(?:[:\/].*)?$/.test(query)) return "https://" + query;
  return "https://lite.duckduckgo.com/lite/?q=" + encodeURIComponent(query);
}

function mapPool(items, limit, worker) {
  const queue = items.slice();
  const runners = [];
  for (let i = 0; i < Math.min(limit, queue.length); i++) {
    runners.push((async () => {
      while (queue.length) await worker(queue.shift());
    })());
  }
  return Promise.all(runners);
}

function withTimeout(promise, ms, label) {
  let timer;
  return Promise.race([
    promise,
    new Promise((resolve, reject) => {
      timer = setTimeout(() => reject(new Error(label || "Request timed out")), ms);
    })
  ]).finally(() => clearTimeout(timer));
}

/* The page frame is a unique opaque origin, so it cannot read blob: URLs
   created by the controller. Initial assets therefore travel as data: URLs;
   assets fetched later by the shim are blob: URLs created inside the frame. */
const MAX_DATA_URL_BYTES = 2.5 * 1024 * 1024;

function bytesToDataUrl(bytes, mime) {
  let binary = "";
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode.apply(null, bytes.subarray(i, i + chunk));
  }
  return "data:" + (mime || "application/octet-stream") + ";base64," + btoa(binary);
}

/* One global limit for every Wisp stream. CSS rewriting recurses, so a
   per-stage pool alone can still fan out into dozens of simultaneous TLS
   streams and stall the WASM socket. */
const NET_LIMIT = 4;
let activeNet = 0;
const netQueue = [];

function withNetSlot(task) {
  return new Promise((resolve, reject) => {
    const run = () => {
      activeNet++;
      Promise.resolve().then(task).then(resolve, reject).finally(() => {
        activeNet--;
        const next = netQueue.shift();
        if (next) next();
      });
    };
    if (activeNet < NET_LIMIT) run();
    else netQueue.push(run);
  });
}

function mimeFor(url, headerMime, kind) {
  const header = String(headerMime || "").split(";")[0].trim().toLowerCase();
  if (header && header !== "application/octet-stream") return header;
  const ext = (String(url).split("#")[0].split("?")[0].match(/\.([a-z0-9]+)$/i) || [])[1];
  if (ext && MIME_BY_EXT[ext.toLowerCase()]) return MIME_BY_EXT[ext.toLowerCase()];
  if (kind === "css") return "text/css";
  if (kind === "script") return "text/javascript";
  if (kind === "image") return "image/*";
  if (kind === "font") return "font/woff2";
  return "application/octet-stream";
}

function acceptFor(kind) {
  if (kind === "html") return "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8";
  if (kind === "css") return "text/css,*/*;q=0.1";
  if (kind === "image") return "image/avif,image/webp,image/apng,image/svg+xml,image/*,*/*;q=0.8";
  if (kind === "script") return "*/*";
  return "*/*";
}

/* ------------------------------------------------------------------- cookies */

function cookieHosts(hostname) {
  const parts = String(hostname).split(".");
  const hosts = [];
  for (let i = 0; i < parts.length - 1; i++) hosts.push(parts.slice(i).join("."));
  return hosts;
}

function cookieHeaderFor(url) {
  let hostname;
  try { hostname = new URL(url).hostname; } catch (error) { return ""; }
  const pairs = [];
  for (const host of cookieHosts(hostname)) {
    const jar = state.jar.get(host);
    if (!jar) continue;
    for (const [name, value] of jar) pairs.push(name + "=" + value);
  }
  return pairs.join("; ");
}

function storeCookies(url, headers) {
  let hostname;
  try { hostname = new URL(url).hostname; } catch (error) { return; }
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
    if (!state.jar.has(host)) state.jar.set(host, new Map());
    state.jar.get(host).set(name, value);
  }
}

/* ----------------------------------------------------------------- transport */

function resetTransport() {
  state.transport = null;
  state.transportPromise = null;
  updateStats();
}

async function getTransport() {
  if (state.transportPromise) return state.transportPromise;
  state.transportPromise = (async () => {
    const wisp = normalizeWisp(state.wispUrl);
    if (!wisp) throw new Error("Enter a wss:// Wisp server URL first.");
    setStatus("starting transport…");
    const source = new TextDecoder().decode(b64ToBytes(EPOXY_SOURCE_B64));
    const moduleUrl = URL.createObjectURL(new Blob([source], { type: "text/javascript" }));
    let module;
    try {
      module = await import(moduleUrl);
    } finally {
      URL.revokeObjectURL(moduleUrl);
    }
    const EpoxyTransport = module.default;
    const transport = new EpoxyTransport({ wisp: wisp });
    await withTimeout(transport.init(), 20000, "TLS transport did not initialise");
    state.transport = transport;
    log("transport ready · " + wisp, "ok");
    updateStats();
    setStatus("ready", "ok");
    return transport;
  })().catch((error) => {
    state.transport = null;
    state.transportPromise = null;
    setStatus("transport error", "err");
    log("transport: " + error.message, "error");
    throw error;
  });
  return state.transportPromise;
}

function headerValue(headers, name) {
  const wanted = String(name).toLowerCase();
  for (const pair of headers || []) {
    if (String(pair[0]).toLowerCase() === wanted) return String(pair[1]);
  }
  return "";
}

async function wispRequest(url, options = {}) {
  return withNetSlot(() => wispRequestInner(url, options));
}

const MAX_REQUEST_BODY = 2 * 1024 * 1024;
const MAX_HEADER_COUNT = 40;
const HEADER_NAME = /^[a-z0-9!#$%&'*+.^_`|~-]+$/i;

function safeHttpUrl(value) {
  if (typeof value !== "string" || !value || value.length > 8192) return null;
  let parsed;
  try { parsed = new URL(value); } catch (error) { return null; }
  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") return null;
  if (parsed.username || parsed.password) return null;
  return parsed;
}

function sanitizeHeaders(input) {
  const out = [];
  for (const pair of Array.isArray(input) ? input : []) {
    if (out.length >= MAX_HEADER_COUNT) break;
    if (!Array.isArray(pair) || pair.length < 2) continue;
    const name = String(pair[0]);
    const value = String(pair[1]);
    if (!HEADER_NAME.test(name) || name.length > 64) continue;
    if (value.length > 4096 || /[\r\n\0]/.test(value)) continue;
    out.push([name, value]);
  }
  return out;
}

async function wispRequestInner(url, options = {}) {
  if (!safeHttpUrl(url)) throw new Error("Refused non-HTTP(S) URL");
  const transport = await getTransport();
  const method = String(options.method || "GET").toUpperCase();
  const headers = [
    ["user-agent", navigator.userAgent],
    ["accept", options.accept || "*/*"],
    ["accept-language", "en-US,en;q=0.9"]
  ];
  const cookie = cookieHeaderFor(url);
  if (cookie) headers.push(["cookie", cookie]);
  if (safeHttpUrl(options.referer)) headers.push(["referer", options.referer]);
  for (const pair of sanitizeHeaders(options.headers)) headers.push([pair[0].toLowerCase(), pair[1]]);

  let body = options.body == null ? null : options.body;
  if (typeof body === "string") body = new TextEncoder().encode(body);
  if (body && body.byteLength > MAX_REQUEST_BODY) throw new Error("Request body too large");

  const started = performance.now();
  let response = await withTimeout(
    transport.request(new URL(url), method, body, headers),
    60000,
    "Request to " + hostLabel(url) + " timed out"
  );
  let bytes = new Uint8Array(await withTimeout(
    new Response(response.body).arrayBuffer(),
    45000,
    "Response body from " + hostLabel(url) + " timed out"
  ));
  let status = response.status;
  let responseHeaders = response.headers;
  let currentUrl = url;
  storeCookies(currentUrl, responseHeaders);

  let hops = 0;
  while (status >= 300 && status < 400 && hops < 6) {
    const location = headerValue(responseHeaders, "location");
    if (!location) break;
    hops++;
    currentUrl = absolute(location, currentUrl);
    const nextMethod = status === 307 || status === 308 ? method : "GET";
    response = await withTimeout(
      transport.request(new URL(currentUrl), nextMethod, nextMethod === "GET" ? null : body, headers),
      60000,
      "Redirect to " + hostLabel(currentUrl) + " timed out"
    );
    responseHeaders = response.headers;
    status = response.status;
    bytes = new Uint8Array(await withTimeout(
      new Response(response.body).arrayBuffer(),
      45000,
      "Redirect body from " + hostLabel(currentUrl) + " timed out"
    ));
    storeCookies(currentUrl, responseHeaders);
  }

  state.stats.requests++;
  state.stats.bytes += bytes.length;
  state.stats.started = started;
  updateStats();

  return {
    url: currentUrl,
    status,
    statusText: response.statusText || "",
    headers: responseHeaders,
    bytes,
    mime: headerValue(responseHeaders, "content-type").split(";")[0].trim().toLowerCase(),
    elapsed: Math.round(performance.now() - started)
  };
}

/* -------------------------------------------------------------------- assets */

function asset(url, kind) {
  const key = url;
  if (state.assets.has(key)) return state.assets.get(key);
  const promise = (async () => {
    if (state.cssStack.has(key)) return url;
    /* Media streams are left to the browser: tunnelling a video through a
       single WebSocket would download the whole file into JS memory. */
    if (/\.(?:mp4|webm|ogv|mov|m4v|mp3|m4a|aac|ogg|oga|wav|flac)(?:$|[?#])/i.test(url)) return url;
    if (state.assets.size > 220 || state.stats.bytes > 60 * 1024 * 1024) return url;
    try {
      const response = await withTimeout(
        wispRequest(url, { accept: acceptFor(kind), referer: state.pageUrl }),
        25000,
        "Asset timed out after 25s"
      );
      if (response.status >= 400) throw new Error("HTTP " + response.status);
      let mime = mimeFor(url, response.mime, kind);
      let bytes = response.bytes;
      if (kind === "css" || mime === "text/css") {
        state.cssStack.add(key);
        try {
          const text = new TextDecoder().decode(bytes);
          const rewritten = await rewriteCss(text, response.url);
          bytes = new TextEncoder().encode(rewritten);
          mime = "text/css";
        } finally {
          state.cssStack.delete(key);
        }
      }
      if (bytes.length > MAX_DATA_URL_BYTES) {
        log("asset too large to inline (" + Math.round(bytes.length / 1024) + " KB), leaving remote: " + url, "warn");
        return url;
      }
      state.stats.assets++;
      updateStats();
      return bytesToDataUrl(bytes, mime);
    } catch (error) {
      state.stats.failed++;
      updateStats();
      log("asset failed: " + url + " (" + error.message + ")", "warn");
      return "";
    }
  })();
  state.assets.set(key, promise);
  return promise;
}

function rewriteCss(css, baseUrl) {
  return (async () => {
    const IMPORT_RE = /@import\s+(?:url\(\s*(['"]?)([^)'"]+)\1\s*\)|(['"])([^'"]+)\3)([^;]*);/gi;
    const URL_RE = /url\(\s*(['"]?)([^)'"]+)\1\s*\)/gi;

    const imports = [];
    String(css).replace(IMPORT_RE, (match, q1, u1, q2, u2) => {
      const raw = u1 || u2;
      if (raw && !skipUrl(raw)) imports.push(raw);
      return match;
    });

    const importMap = new Map();
    await mapPool([...new Set(imports)], 5, async (raw) => {
      const url = absolute(raw, baseUrl);
      if (state.cssStack.has(url)) return;
      const blob = await asset(url, "css");
      if (blob) importMap.set(raw, blob);
    });

    let output = String(css).replace(IMPORT_RE, (match, q1, u1, q2, u2, tail) => {
      const raw = u1 || u2;
      const blob = importMap.get(raw);
      if (!blob) return match;
      return '@import url("' + blob + '")' + (tail && tail.trim() ? " " + tail.trim() : "") + ";";
    });

    const urls = [];
    output.replace(URL_RE, (match, quote, raw) => {
      if (raw && !skipUrl(raw)) urls.push(raw);
      return match;
    });

    const urlMap = new Map();
    await mapPool([...new Set(urls)], 8, async (raw) => {
      const url = absolute(raw, baseUrl);
      if (!/^https?:/i.test(url)) return;
      const blob = await asset(url, "asset");
      if (blob) urlMap.set(raw, blob);
    });

    output = output.replace(URL_RE, (match, quote, raw) => {
      if (!raw || skipUrl(raw)) return match;
      const blob = urlMap.get(raw);
      return blob ? 'url("' + blob + '")' : match;
    });

    return output;
  })();
}

/* ---------------------------------------------------------------- page build */

function labelJob(label, fn) {
  fn.label = label;
  return fn;
}

function rewriteSrcset(element, attribute, kind) {
  const value = element.getAttribute(attribute);
  if (!value) return null;
  const candidates = value.split(",").map((part) => {
    const bits = part.trim().split(/\s+/);
    return { url: bits.shift(), descriptor: bits.join(" ") };
  }).filter((candidate) => candidate.url);

  return labelJob(element.getAttribute(attribute) || attribute, async () => {
    const rewritten = await Promise.all(candidates.map(async (candidate) => {
      if (skipUrl(candidate.url)) return candidate;
      const url = absolute(candidate.url, state.pageUrl);
      if (!/^https?:/i.test(url)) return candidate;
      const blob = await asset(url, kind);
      return { url: blob || url, descriptor: candidate.descriptor };
    }));
    const best = rewritten.slice().sort((a, b) => {
      const da = parseFloat(a.descriptor) || 1;
      const db = parseFloat(b.descriptor) || 1;
      return db - da;
    })[0];
    const tag = String(element.tagName || "").toLowerCase();
    if (best && tag === "img" && best.url) element.setAttribute("src", best.url);
    element.removeAttribute(attribute);
    if (tag === "img") element.removeAttribute("sizes");
  });
}

async function buildDocument(pageUrl, html) {
  const doc = new DOMParser().parseFromString(html, "text/html");
  if (!doc.documentElement) return "";
  if (!doc.head) {
    const head = doc.createElement("head");
    doc.documentElement.insertBefore(head, doc.documentElement.firstChild);
  }
  if (!doc.body) doc.documentElement.append(doc.createElement("body"));

  for (const meta of [...doc.querySelectorAll("meta[http-equiv]")]) {
    const equiv = String(meta.getAttribute("http-equiv") || "").toLowerCase();
    if (equiv === "content-security-policy" || equiv === "content-security-policy-report-only" ||
        equiv === "x-frame-options" || equiv === "refresh") {
      meta.remove();
    }
  }
  /* Untrusted page scripts are not executed. They run at the proxied origin
     with APIs we only partially emulate, which can wedge the renderer; the
     trusted shim injected after this pass is the only script allowed to run. */
  for (const script of doc.querySelectorAll("script")) script.remove();
  /* Every URL is resolved against the captured page URL already, and CSP
     forbids a page-controlled base, so drop the tag instead of letting the
     parser retarget relative URLs. */
  for (const base of doc.querySelectorAll("base")) base.remove();

  const head = doc.head || doc.documentElement;
  const shim = doc.createElement("script");
  shim.textContent = new TextDecoder()
    .decode(b64ToBytes(BOOTSTRAP_SOURCE_B64))
    .split('"__PAGE_URL__"')
    .join(JSON.stringify(pageUrl));
  head.prepend(shim);

  const jobs = [];

  function rewriteAssetAttribute(element, attribute, kind) {
    const raw = element.getAttribute(attribute);
    if (!raw || skipUrl(raw)) return;
    const url = absolute(raw, pageUrl);
    if (!/^https?:/i.test(url)) return;
    jobs.push(labelJob(url, async () => {
      const blob = await asset(url, kind);
      element.setAttribute(attribute, blob || url);
    }));
  }

  for (const link of doc.querySelectorAll("link[href]")) {
    const rel = String(link.getAttribute("rel") || "").toLowerCase();
    const as = String(link.getAttribute("as") || "").toLowerCase();
    if (rel.includes("stylesheet")) rewriteAssetAttribute(link, "href", "css");
    else if (rel.includes("icon") || rel.includes("apple-touch-icon") || rel.includes("mask-icon")) rewriteAssetAttribute(link, "href", "image");
    else if (rel.includes("preload") || rel.includes("prefetch")) {
      if (as === "style") rewriteAssetAttribute(link, "href", "css");
      else if (as === "script") rewriteAssetAttribute(link, "href", "script");
      else if (as === "font") rewriteAssetAttribute(link, "href", "font");
      else if (as === "image") rewriteAssetAttribute(link, "href", "image");
    }
    link.removeAttribute("integrity");
    link.removeAttribute("crossorigin");
  }

  for (const script of doc.querySelectorAll("script[src]")) {
    rewriteAssetAttribute(script, "src", "script");
    script.removeAttribute("integrity");
    script.removeAttribute("crossorigin");
  }

  for (const image of doc.querySelectorAll("img")) {
    for (const attribute of ["src", "data-src", "data-original", "data-lazy-src"]) {
      rewriteAssetAttribute(image, attribute, "image");
    }
    for (const attribute of ["srcset", "data-srcset"]) {
      const job = rewriteSrcset(image, attribute, "image");
      if (job) jobs.push(job);
    }
    image.removeAttribute("loading");
    image.removeAttribute("decoding");
    image.removeAttribute("fetchpriority");
    const lazy = image.getAttribute("data-src") || image.getAttribute("data-original");
    if (lazy && !skipUrl(lazy)) {
      const url = absolute(lazy, pageUrl);
      if (/^https?:/i.test(url)) {
        jobs.push(labelJob(url, async () => {
          const blob = await asset(url, "image");
          if (blob) image.setAttribute("src", blob);
        }));
      }
    }
  }

  function absolutizeMedia(element) {
    for (const attribute of ["src", "srcset"]) {
      const raw = element.getAttribute(attribute);
      if (!raw) continue;
      const resolved = absolute(raw, pageUrl);
      if (/^https?:/i.test(resolved)) element.setAttribute(attribute, resolved);
    }
  }

  for (const source of doc.querySelectorAll("source")) {
    const parent = source.parentElement ? String(source.parentElement.tagName || "").toLowerCase() : "";
    if (parent === "video" || parent === "audio") {
      absolutizeMedia(source);
      continue;
    }
    rewriteAssetAttribute(source, "src", "image");
    const job = rewriteSrcset(source, "srcset", "image");
    if (job) jobs.push(job);
  }

  for (const video of doc.querySelectorAll("video")) {
    absolutizeMedia(video);
    video.setAttribute("preload", "none");
    rewriteAssetAttribute(video, "poster", "image");
  }
  for (const audio of doc.querySelectorAll("audio")) {
    absolutizeMedia(audio);
    audio.setAttribute("preload", "none");
  }
  for (const track of doc.querySelectorAll("track")) absolutizeMedia(track);
  for (const input of doc.querySelectorAll('input[type="image"][src]')) rewriteAssetAttribute(input, "src", "image");
  for (const image of doc.querySelectorAll("svg image")) {
    rewriteAssetAttribute(image, "href", "image");
    rewriteAssetAttribute(image, "xlink:href", "image");
  }

  for (const element of doc.querySelectorAll("[style]")) {
    const style = element.getAttribute("style");
    if (!style || !/url\s*\(/i.test(style)) continue;
    jobs.push(labelJob("inline style", async () => {
      element.setAttribute("style", await rewriteCss(style, pageUrl));
    }));
  }
  for (const style of doc.querySelectorAll("style")) {
    const text = style.textContent || "";
    if (!/url\s*\(|@import/i.test(text)) continue;
    jobs.push(labelJob("style block", async () => {
      style.textContent = await rewriteCss(text, pageUrl);
    }));
  }

  for (const anchor of doc.querySelectorAll("a[href]")) {
    const href = anchor.getAttribute("href");
    if (!href || skipUrl(href)) continue;
    const url = absolute(href, pageUrl);
    if (/^https?:/i.test(url)) anchor.setAttribute("href", url);
    anchor.removeAttribute("ping");
  }
  for (const form of doc.querySelectorAll("form")) {
    const action = form.getAttribute("action") || pageUrl;
    const url = absolute(action, pageUrl);
    if (/^https?:/i.test(url)) form.setAttribute("action", url);
  }

  if (jobs.length) {
    log("tunnelling " + jobs.length + " resources…");
    let completed = 0;
    setStatus("assets 0/" + jobs.length);
    await mapPool(jobs, 3, async (job) => {
      setStatus("assets " + completed + "/" + jobs.length + " · " + String(job.label || "").slice(0, 52));
      try {
        await job();
      } catch (error) {
        log("resource job failed: " + error.message, "warn");
      }
      completed++;
      setStatus("assets " + completed + "/" + jobs.length);
    });
    log("resources complete: " + completed + "/" + jobs.length, "ok");
  }

  return "<!doctype html>" + doc.documentElement.outerHTML;
}

/* ----------------------------------------------------------------- rendering */

function setAddress(value) {
  els.address.value = value || "";
}

function showWelcome(visible) {
  els.welcome.hidden = !visible;
  els.frame.hidden = visible;
}

function setFrame(html) {
  showWelcome(false);
  els.frame.removeAttribute("src");
  els.frame.srcdoc = html;
  log("frame html " + Math.round(html.length / 1024) + " KB · srcdoc " + Math.round((els.frame.srcdoc || "").length / 1024) + " KB");
}

function escapeHtml(value) {
  return String(value).replace(/[&<>"']/g, (character) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
  }[character]));
}

function errorDocument(url, message) {
  return '<!doctype html><meta charset="utf-8"><style>' +
    'html,body{height:100%;margin:0}body{display:flex;align-items:center;justify-content:center;' +
    'font:15px/1.6 system-ui,sans-serif;background:#141414;color:#e7e7e7;padding:32px;box-sizing:border-box}' +
    '.card{max-width:36em}.card h1{font-size:18px;margin:0 0 10px}.card p{margin:0 0 10px;color:#a9a9a9}' +
    'code{color:#f0a35e;word-break:break-all}</style>' +
    '<div class="card"><h1>This page could not be opened</h1><p>' + escapeHtml(message) + '</p>' +
    '<p><code>' + escapeHtml(url) + '</code></p></div>';
}

function pushHistory(url) {
  if (state.history[state.historyPos] === url) return;
  state.history = state.history.slice(0, state.historyPos + 1);
  state.history.push(url);
  state.historyPos = state.history.length - 1;
  updateNav();
}

async function render(url, options = {}) {
  const target = destination(url);
  if (!target) return;
  const token = ++state.loadToken;
  state.assets.clear();
  state.cssStack.clear();
  state.pageUrl = target;
  setAddress(target);
  showWelcome(false);
  setStatus("loading " + hostLabel(target));
  log("navigate " + target);

  try {
    const response = await wispRequest(target, {
      method: options.method || "GET",
      body: options.body,
      accept: acceptFor("html")
    });
    if (token !== state.loadToken) return;
    if (response.status >= 400) throw new Error("HTTP " + response.status + " " + response.statusText);
    state.pageUrl = response.url;
    setAddress(response.url);
    if (options.push !== false) pushHistory(response.url);
    updateNav();

    const mime = response.mime;
    if (mime && !mime.includes("html") && mime !== "text/plain" && !mime.includes("xml")) {
      if (mime.startsWith("image/")) {
        const blob = bytesToDataUrl(response.bytes, mime);
        setFrame('<!doctype html><style>html,body{margin:0;height:100%;background:#111}' +
          'body{display:flex;align-items:center;justify-content:center}img{max-width:100%;max-height:100%}</style>' +
          '<img src="' + blob + '">');
      } else if (mime === "application/pdf") {
        const blob = bytesToDataUrl(response.bytes, mime);
        setFrame('<!doctype html><style>html,body{margin:0;height:100%}embed{width:100%;height:100%;border:0}</style>' +
          '<embed type="application/pdf" src="' + blob + '">');
      } else {
        const text = new TextDecoder().decode(response.bytes.slice(0, 400000));
        setFrame('<!doctype html><meta charset="utf-8"><style>body{margin:0;padding:18px;background:#141414;color:#e7e7e7;' +
          'font:13px/1.6 ui-monospace,Consolas,monospace;white-space:pre-wrap;word-break:break-word}</style>' + escapeHtml(text));
      }
      setStatus("ready", "ok");
      return;
    }

    const html = new TextDecoder("utf-8").decode(response.bytes);
    const started = performance.now();
    const documentHtml = await buildDocument(response.url, html);
    if (token !== state.loadToken) return;
    setFrame(documentHtml);
    setStatus("ready", "ok");
    log("rendered " + response.url + " · " + Math.round(performance.now() - started) + " ms render · " +
      response.elapsed + " ms fetch", "ok");
  } catch (error) {
    if (token !== state.loadToken) return;
    log("page failed: " + error.message, "error");
    setStatus("error", "err");
    setAddress(target);
    setFrame(errorDocument(target, error.message || String(error)));
  }
}

/* ------------------------------------------------------- iframe RPC bridge */

function frameWindow() {
  try { return els.frame.contentWindow; } catch (error) { return null; }
}

/* Everything below crosses from the sandboxed page (untrusted) into the
   controller (trusted). Validate shape, size and scheme before it reaches the
   transport, and cap outstanding work so a page cannot exhaust memory. */
const RPC_MAX_BODY = 2 * 1024 * 1024;
const RPC_MAX_RESULT = 32 * 1024 * 1024;
const RPC_MAX_PENDING = 24;
const RPC_TTL = 45000;
const pendingRpc = new Map();

function rpcReply(source, message, transfer) {
  try { source.postMessage(message, "*", transfer || []); } catch (error) { /* frame gone */ }
}

function rpcValidId(value) {
  return Number.isInteger(value) && value > 0 && value < 2147483647;
}

function rpcBody(value) {
  if (value == null) return "";
  if (typeof value === "string") return value.length <= RPC_MAX_BODY ? value : null;
  if (value instanceof ArrayBuffer) return value.byteLength <= RPC_MAX_BODY ? value : null;
  return null;
}

window.addEventListener("message", (event) => {
  const data = event.data;
  if (!data || typeof data !== "object" || data.__wispBrowser !== "request") return;
  const source = frameWindow();
  if (!source || event.source !== source) return;

  const id = data.id;
  if (!rpcValidId(id) || pendingRpc.has(id)) return;
  if (pendingRpc.size >= RPC_MAX_PENDING) {
    rpcReply(source, { __wispBrowser: "result", id, error: "Too many pending requests" });
    return;
  }

  const url = safeHttpUrl(data.url);
  if (!url) {
    rpcReply(source, { __wispBrowser: "result", id, error: "Only http(s) URLs are allowed" });
    return;
  }

  const method = data.method === "POST" || data.method === "HEAD" ? data.method : "GET";
  const body = data.type === "navigate" && method === "GET" ? "" : rpcBody(data.body);
  if (body === null) {
    rpcReply(source, { __wispBrowser: "result", id, error: "Request body too large" });
    return;
  }

  if (data.type === "navigate") {
    render(url.href, { method, body: typeof body === "string" ? body : "" });
    return;
  }

  if (data.type !== "fetch" && data.type !== "asset") {
    rpcReply(source, { __wispBrowser: "result", id, error: "Unsupported request type" });
    return;
  }

  const expiry = setTimeout(() => {
    pendingRpc.delete(id);
    rpcReply(source, { __wispBrowser: "result", id, error: "Request timed out" });
  }, RPC_TTL);
  pendingRpc.set(id, expiry);
  const settle = () => {
    const timer = pendingRpc.get(id);
    if (timer) clearTimeout(timer);
    pendingRpc.delete(id);
  };

  wispRequest(url.href, {
    method,
    body,
    headers: sanitizeHeaders(data.headers),
    accept: headerValue(data.headers, "accept") || "*/*",
    referer: safeHttpUrl(data.referer) ? data.referer : ""
  }).then((response) => {
    if (response.bytes.length > RPC_MAX_RESULT) throw new Error("Response exceeds the 32 MB frame limit");
    const transfer = response.bytes.slice().buffer;
    rpcReply(source, {
      __wispBrowser: "result",
      id,
      status: response.status,
      statusText: response.statusText,
      type: data.type === "asset" ? mimeFor(url.href, response.mime, "asset") : response.mime,
      headers: response.headers.map((pair) => [pair[0], String(pair[1])]),
      body: transfer
    }, [transfer]);
  }).catch((error) => {
    rpcReply(source, { __wispBrowser: "result", id, error: String(error.message || error) });
  }).finally(settle);
});

window.addEventListener("messageerror", () => {
  log("dropped an unreadable cross-frame message", "warn");
});

/* ----------------------------------------------------------------------- UI */

els.address.value = "";
els.wisp.value = state.wispUrl;

els.connect.addEventListener("click", async () => {
  const wisp = normalizeWisp(els.wisp.value);
  if (!wisp) {
    setStatus("invalid wisp url", "err");
    log("Wisp URL must start with wss:// (or ws://localhost).", "error");
    return;
  }
  state.wispUrl = wisp;
  writeSetting("abyss-wisp-url", wisp);
  els.wisp.value = wisp;
  resetTransport();
  try {
    await getTransport();
    log("connected to " + wisp, "ok");
  } catch (error) {
    setStatus("connect failed", "err");
  }
});

els.go.addEventListener("click", () => render(els.address.value));
els.address.addEventListener("keydown", (event) => {
  if (event.key === "Enter") {
    event.preventDefault();
    render(els.address.value);
  }
});
els.welcomeForm.addEventListener("submit", (event) => {
  event.preventDefault();
  render(els.welcomeUrl.value);
});
els.back.addEventListener("click", () => {
  if (state.historyPos <= 0) return;
  state.historyPos--;
  render(state.history[state.historyPos], { push: false });
});
els.forward.addEventListener("click", () => {
  if (state.historyPos >= state.history.length - 1) return;
  state.historyPos++;
  render(state.history[state.historyPos], { push: false });
});
els.reload.addEventListener("click", () => {
  if (state.pageUrl) render(state.pageUrl, { push: false });
});
els.logs.addEventListener("click", () => {
  els.drawer.classList.toggle("open");
  updateStats();
});
els.logsClose.addEventListener("click", () => els.drawer.classList.remove("open"));

els.frame.addEventListener("load", () => {
  updateNav();
});

updateStats();
updateNav();
showWelcome(true);
els.welcomeUrl.focus();
log("ready · transport loads on first navigation", "ok");
