/* Runtime-neutral URL proxy for App Store windows and widgets.
 *
 * The default public form is a path route:
 *   /api/app-proxy/<base64url(origin)>/<path>?<query>
 * Relative URLs therefore keep working because the browser resolves them
 * under the same encoded-origin path. A query form (`?url=...`) is accepted
 * for standalone/custom proxy endpoints.
 *
 * This module intentionally has no Node imports so the Node server, Vercel
 * adapter and Cloudflare Pages function can share it. Node performs an extra
 * DNS lookup before calling `proxyAppRequest`.
 */

export const APP_PROXY_PATH = "/api/app-proxy";
export const APP_PROXY_MAX_BYTES = 15 * 1024 * 1024;

const ALLOWED_PORTS = new Set(["", "80", "443", "8080", "8443"]);
const BLOCKED_HEADERS = new Set([
  "host",
  "cookie",
  "authorization",
  "proxy-authorization",
  "origin",
  "referer",
  "connection",
  "keep-alive",
  "transfer-encoding",
  "upgrade",
  "content-length",
]);

const DROP_RESPONSE_HEADERS = new Set([
  "x-frame-options",
  "content-security-policy",
  "content-security-policy-report-only",
  "x-content-type-options",
  "cross-origin-opener-policy",
  "cross-origin-embedder-policy",
  "cross-origin-resource-policy",
  "set-cookie",
  "content-length",
  "content-encoding",
  "transfer-encoding",
  "connection",
  "keep-alive",
  "strict-transport-security",
]);

function base64UrlEncode(text) {
  const bytes = new TextEncoder().encode(text);
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
}

function base64UrlDecode(value) {
  const padded = value.replace(/-/g, "+").replace(/_/g, "/") +
    "=".repeat((4 - (value.length % 4)) % 4);
  const binary = atob(padded);
  const bytes = Uint8Array.from(binary, (char) => char.charCodeAt(0));
  return new TextDecoder().decode(bytes);
}

function ipv4Number(host) {
  const parts = host.split(".");
  if (parts.length !== 4) return null;
  let value = 0;
  for (const part of parts) {
    if (!/^\d{1,3}$/.test(part)) return null;
    const octet = Number(part);
    if (octet > 255) return null;
    value = value * 256 + octet;
  }
  return value;
}

function inRange(value, start, bits) {
  const size = 2 ** (32 - bits);
  return value >= start && value < start + size;
}

function isBlockedIPv4(value) {
  return (
    inRange(value, 0x00000000, 8) ||
    inRange(value, 0x0a000000, 8) ||
    inRange(value, 0x64400000, 10) ||
    inRange(value, 0x7f000000, 8) ||
    inRange(value, 0xa9fe0000, 16) ||
    inRange(value, 0xac100000, 12) ||
    inRange(value, 0xc0a80000, 16) ||
    inRange(value, 0xc6120000, 15) ||
    inRange(value, 0xc0000000, 24) ||
    inRange(value, 0xc0000200, 24) ||
    inRange(value, 0xc6336400, 24) ||
    inRange(value, 0xcb007100, 24) ||
    inRange(value, 0xe0000000, 4) ||
    inRange(value, 0xf0000000, 4)
  );
}

export function isBlockedHost(hostname) {
  const host = String(hostname || "").trim().toLowerCase().replace(/\.$/, "");
  if (!host) return true;
  if (
    host === "localhost" ||
    host.endsWith(".localhost") ||
    host.endsWith(".local") ||
    host.endsWith(".internal") ||
    host === "metadata" ||
    host === "metadata.google.internal" ||
    host === "instance-data"
  )
    return true;

  const v4 = ipv4Number(host);
  if (v4 !== null) return isBlockedIPv4(v4);

  /* Numeric, shorthand and hex IPv4 spellings are resolved by the OS, so
     block them before a resolver can turn 0x7f000001 into loopback. */
  if (/^(?:0x[0-9a-f]+|\d+)$/i.test(host)) return true;

  if (host.includes(":")) {
    if (host === "::" || host === "::1") return true;
    if (
      host.startsWith("fc") ||
      host.startsWith("fd") ||
      host.startsWith("fe8") ||
      host.startsWith("fe9") ||
      host.startsWith("fea") ||
      host.startsWith("feb") ||
      host.startsWith("ff") ||
      host.startsWith("2001:db8") ||
      host.startsWith("2001:0") ||
      host.startsWith("64:ff9b") ||
      host.startsWith("100:") ||
      host.includes("::ffff:")
    )
      return true;
  }
  return false;
}

export class AppProxyError extends Error {
  constructor(message, status = 400) {
    super(message);
    this.name = "AppProxyError";
    this.status = status;
  }
}

export function assertProxyTarget(raw) {
  let target;
  try {
    target = raw instanceof URL ? new URL(raw.href) : new URL(String(raw));
  } catch {
    throw new AppProxyError("That is not a valid URL.", 400);
  }
  if (target.protocol !== "http:" && target.protocol !== "https:")
    throw new AppProxyError("Only http and https URLs can be proxied.", 400);
  if (target.username || target.password)
    throw new AppProxyError("URLs with embedded credentials are not allowed.", 400);
  if (isBlockedHost(target.hostname))
    throw new AppProxyError("Private, local and link-local hosts are not allowed.", 403);
  if (!ALLOWED_PORTS.has(target.port))
    throw new AppProxyError("That port is not allowed through the app proxy.", 403);
  return target;
}

export function proxyPathFor(target, proxyBase = APP_PROXY_PATH) {
  const base = String(proxyBase || APP_PROXY_PATH).replace(/\/+$/, "");
  return (
    base +
    "/" +
    base64UrlEncode(target.origin) +
    (target.pathname || "/") +
    target.search +
    target.hash
  );
}

export function targetFromAppProxy(url, proxyBase = APP_PROXY_PATH) {
  const base = String(proxyBase || APP_PROXY_PATH).replace(/\/+$/, "");
  const queryTarget = url.searchParams.get("url");
  if (url.pathname === base && queryTarget) return assertProxyTarget(queryTarget);
  if (url.pathname.startsWith(base + "/")) {
    const rest = url.pathname.slice(base.length + 1);
    const slash = rest.indexOf("/");
    const key = slash === -1 ? rest : rest.slice(0, slash);
    const path = slash === -1 ? "/" : rest.slice(slash);
    try {
      const origin = base64UrlDecode(key);
      const target = new URL(origin + path + url.search);
      return assertProxyTarget(target);
    } catch (error) {
      if (error instanceof AppProxyError) throw error;
      throw new AppProxyError("The proxied URL is malformed.", 400);
    }
  }
  throw new AppProxyError("Use /api/app-proxy/<origin>/<path> or ?url=...", 400);
}

export function proxyUrlFor(target, proxyBase = APP_PROXY_PATH) {
  return proxyPathFor(assertProxyTarget(target), proxyBase);
}

function skippable(value) {
  return /^(?:#|data:|blob:|javascript:|mailto:|tel:|about:|chrome-extension:|moz-extension:)/i.test(
    String(value || "").trim(),
  );
}

function proxied(value, base, proxyBase = APP_PROXY_PATH) {
  const raw = String(value || "").trim();
  if (!raw || skippable(raw)) return value;
  try {
    const url = new URL(raw, base);
    if (url.protocol !== "http:" && url.protocol !== "https:") return value;
    return proxyPathFor(assertProxyTarget(url), proxyBase);
  } catch {
    return value;
  }
}

function rewriteSrcset(value, base, proxyBase) {
  return String(value)
    .split(",")
    .map((candidate) => {
      const bits = candidate.trim().split(/\s+/);
      if (!bits[0]) return candidate;
      bits[0] = proxied(bits[0], base, proxyBase);
      return bits.join(" ");
    })
    .join(", ");
}

export function rewriteCss(css, base, proxyBase = APP_PROXY_PATH) {
  return String(css)
    .replace(/url\(\s*(['"]?)([^)'"]*)\1\s*\)/gi, (all, quote, value) => {
      if (!value || skippable(value)) return all;
      return "url(" + quote + proxied(value, base, proxyBase) + quote + ")";
    })
    .replace(/@import\s+(['"])([^'"]+)\1/gi, (all, quote, value) => {
      if (!value || skippable(value)) return all;
      return "@import " + quote + proxied(value, base, proxyBase) + quote;
    });
}

function proxyShim(target, proxyBase) {
  const origin = JSON.stringify(target.origin);
  const base = JSON.stringify(target.href);
  const prefix = JSON.stringify(proxyBase);
  return (
    "<script>(function(){" +
    "var ORIGIN=" + origin + ",BASE=" + base + ",PREFIX=" + prefix + ";" +
    "function fix(u){if(typeof u!=='string')return u;if(!u||/^(#|data:|blob:|javascript:|mailto:|tel:|about:)/i.test(u))return u;" +
    "try{if(u.indexOf(location.origin+PREFIX)===0)return u;var x=new URL(u,BASE);" +
    "if(x.protocol!=='http:'&&x.protocol!=='https:')return u;" +
    "return PREFIX+'/'+btoa(x.origin).replace(/\\+/g,'-').replace(/\\//g,'_').replace(/=+$/,'')+x.pathname+x.search+x.hash;}catch(e){return u;}}" +
    "window.__abyssProxyResolve=fix;" +
    "try{var f=window.fetch;window.fetch=function(i,o){try{" +
    "if(typeof i==='string')i=fix(i);else if(i&&i.url){var n=fix(i.url);if(n!==i.url)i=new Request(n,i);}" +
    "}catch(e){}return f.call(this,i,o);};}catch(e){}" +
    "try{var xo=XMLHttpRequest.prototype.open;XMLHttpRequest.prototype.open=function(m,u){var a=[].slice.call(arguments);a[1]=fix(a[1]);return xo.apply(this,a);};}catch(e){}" +
    "function hook(p,n){try{var d=Object.getOwnPropertyDescriptor(p,n);if(!d||!d.set)return;" +
    "Object.defineProperty(p,n,{configurable:true,enumerable:d.enumerable,get:d.get,set:function(v){return d.set.call(this,fix(v));}});" +
    "}catch(e){}}" +
    "[[HTMLImageElement,'src'],[HTMLScriptElement,'src'],[HTMLLinkElement,'href'],[HTMLIFrameElement,'src'],[HTMLMediaElement,'src'],[HTMLSourceElement,'src'],[HTMLAnchorElement,'href']].forEach(function(x){hook(x[0].prototype,x[1]);});" +
    "})();</script>"
  );
}

export function rewriteHtml(html, target, proxyBase = APP_PROXY_PATH) {
  let out = String(html)
    .replace(/<base\b[^>]*>/gi, "")
    .replace(/<meta\b[^>]*http-equiv\s*=\s*(['"])content-security-policy(?:-report-only)?\1[^>]*>/gi, "")
    .replace(
      /\b(href|src|action|poster|formaction|data-src|manifest)\s*=\s*("([^"]*)"|'([^']*)'|([^\s>]+))/gi,
      (all, name, quoted, doubleQuoted, singleQuoted, bare) => {
        const value = doubleQuoted ?? singleQuoted ?? bare ?? "";
        if (skippable(value)) return all;
        const rewritten = proxied(value, target, proxyBase);
        if (rewritten === value) return all;
        return name + '="' + String(rewritten).replace(/"/g, "&quot;") + '"';
      },
    )
    .replace(/\bsrcset\s*=\s*("([^"]*)"|'([^']*)')/gi, (all, quoted, doubleQuoted, singleQuoted) => {
      const value = doubleQuoted ?? singleQuoted ?? "";
      return 'srcset="' + rewriteSrcset(value, target, proxyBase).replace(/"/g, "&quot;") + '"';
    })
    .replace(/\bstyle\s*=\s*("([^"]*)"|'([^']*)')/gi, (all, quoted, doubleQuoted, singleQuoted) => {
      const value = doubleQuoted ?? singleQuoted ?? "";
      return 'style="' + rewriteCss(value, target, proxyBase).replace(/"/g, "&quot;") + '"';
    })
    .replace(/(<style\b[^>]*>)([\s\S]*?)(<\/style>)/gi, (all, open, css, close) =>
      open + rewriteCss(css, target, proxyBase) + close,
    );

  const injection =
    proxyShim(target, proxyBase) +
    '<script src="/os/os-sdk.js" data-abyss-sdk></script>';
  if (/<\/body>/i.test(out)) out = out.replace(/<\/body>/i, injection + "</body>");
  else out += injection;
  return out;
}

export function proxiedResponseHeaders(upstreamHeaders, target, proxyBase = APP_PROXY_PATH) {
  const headers = {};
  for (const [name, value] of upstreamHeaders.entries()) {
    if (DROP_RESPONSE_HEADERS.has(name.toLowerCase())) continue;
    if (name.toLowerCase() === "location") {
      try {
        headers.Location = proxyPathFor(assertProxyTarget(new URL(value, target)), proxyBase);
      } catch {
        continue;
      }
      continue;
    }
    headers[name] = value;
  }
  headers["Access-Control-Allow-Origin"] = "*";
  headers["Access-Control-Allow-Methods"] = "GET, HEAD, POST, PUT, PATCH, DELETE, OPTIONS";
  headers["Access-Control-Allow-Headers"] = "*";
  headers["Cache-Control"] = "no-store";
  headers["Vary"] = "Origin";
  headers["X-Abyss-App-Proxy"] = "1";
  return headers;
}

function safeRequestHeaders(headers) {
  const out = new Headers();
  for (const [name, value] of Object.entries(headers || {})) {
    const key = name.toLowerCase();
    if (BLOCKED_HEADERS.has(key) || key.startsWith("cf-") || key.startsWith("x-forwarded-"))
      continue;
    try {
      out.set(name, String(value));
    } catch {}
  }
  if (!out.has("accept")) out.set("Accept", "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8");
  if (!out.has("user-agent")) out.set("User-Agent", "AbyssAppProxy/1.0");
  return out;
}

export async function proxyAppRequest({
  target,
  method = "GET",
  headers = {},
  body = null,
  proxyBase = APP_PROXY_PATH,
  fetchImpl = fetch,
  maxBytes = APP_PROXY_MAX_BYTES,
}) {
  const url = assertProxyTarget(target);
  const response = await fetchImpl(url, {
    method,
    headers: safeRequestHeaders(headers),
    body: ["GET", "HEAD"].includes(String(method).toUpperCase()) ? undefined : body,
    redirect: "manual",
    signal: AbortSignal.timeout(25_000),
  });

  const outHeaders = proxiedResponseHeaders(response.headers, url, proxyBase);
  if ([301, 302, 303, 307, 308].includes(response.status) && outHeaders.Location) {
    return { status: response.status, headers: outHeaders, body: new Uint8Array(0) };
  }

  const data = new Uint8Array(await response.arrayBuffer());
  if (data.byteLength > maxBytes)
    throw new AppProxyError("The proxied response is too large.", 413);

  const contentType = String(response.headers.get("content-type") || "").toLowerCase();
  if (contentType.includes("text/html")) {
    const text = rewriteHtml(new TextDecoder().decode(data), url, proxyBase);
    return { status: response.status, headers: outHeaders, body: new TextEncoder().encode(text) };
  }
  if (contentType.includes("text/css")) {
    const text = rewriteCss(new TextDecoder().decode(data), url, proxyBase);
    return { status: response.status, headers: outHeaders, body: new TextEncoder().encode(text) };
  }
  return { status: response.status, headers: outHeaders, body: data };
}

export function appProxyErrorResponse(error) {
  const status = error instanceof AppProxyError ? error.status : 502;
  const message =
    error instanceof AppProxyError
      ? error.message
      : "The app proxy could not reach that site. Try again or open it directly.";
  return { status, headers: { "Content-Type": "application/json", "Cache-Control": "no-store" }, body: new TextEncoder().encode(JSON.stringify({ error: message })) };
}
