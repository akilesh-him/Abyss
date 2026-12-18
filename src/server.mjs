import providerCatalog from '../static/shared/provider-catalog.json' with { type: 'json' };
import { aiPolicy } from "../static/ai/ai-policy.mjs";
import http from "node:http";
import { mkdir, readFile, stat, writeFile } from "node:fs/promises";
import { createReadStream, existsSync } from "node:fs";
import { Readable } from "node:stream";
import { dirname, join, resolve, extname, sep } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { server as wisp } from "@mercuryworkshop/wisp-js/server";
import { answer, availableModels, resolveModel, validateMessages } from "./ai-service.mjs";
import { getAIAccountAccess } from "./ai-account-access.mjs";
import { serveAppProxy, serveProxyKitProxy } from "./app-proxy.mjs";
import { getVMList, bulkCreateVMs, updateVMStatus, deleteVM, bulkDeleteVMs, ensureDesktopVM, getVMForUser, reapOrphanDockerVMs } from "./vm-service.mjs";
import { handleVMWebSocketUpgrade } from "./vm-ws-proxy.mjs";
import { isDesktopsSandboxEnabled, environmentPayload, inspectEnvironment, buildPlan, startApply, getJob } from "./desktops-sandbox.mjs";
import { setupMultiplayerWebSocketProxy, isMultiplayerWebSocketPath, handleMultiplayerWebSocketUpgrade } from "./multiplayer-server.mjs";
import { allowedOrigin, parsePublicOrigins, parseWispUrls } from "./server-origins.mjs";
import { createCipheriv, createDecipheriv, randomBytes, timingSafeEqual } from "node:crypto";
import {
  listOwnerExperiences,
  searchExperiences,
  webportUrl,
} from "./roblox-cloud.mjs";
import { createHyperbeamSession, endHyperbeamSession, hyperbeamStatus } from "./hyperbeam.mjs";
import { upstreamWispOptions } from "./server/upstream-proxy.mjs";
const here = dirname(fileURLToPath(import.meta.url));
/* Where the site's files are. In the repository that is static/. A packaged
   deployment (the Wasmer Edge bundle, Docker images built from dist/) ships the
   built site instead, flattened next to the entrypoint, so fall back to dist/
   and finally to the entrypoint's own folder rather than serving nothing. */
const root =
  [resolve(here, "..", "static"), resolve(here, "..", "dist"), resolve(here, "dist"), here].find(
    (candidate) => existsSync(join(candidate, "index.html")),
  ) ?? resolve(here, "..", "static");
/* The engine bundles and proxy assets only ever exist in the build output. */
const distRoot =
  [resolve(here, "..", "dist"), resolve(here, "dist"), here].find((candidate) =>
    existsSync(join(candidate, "rt")),
  ) ?? resolve(here, "..", "dist");
const mime = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".mjs": "text/javascript; charset=utf-8",
  ".css": "text/css",
  ".json": "application/json",
  ".md": "text/markdown; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".webp": "image/webp",
  ".wasm": "application/wasm",
  ".woff2": "font/woff2",
  ".webm": "video/webm",
  ".mp4": "video/mp4",
  ".m4a": "audio/mp4",
  ".mov": "video/quicktime",
  ".bin": "application/octet-stream",
  ".ico": "image/x-icon",
  ".gif": "image/gif",
  ".wav": "audio/wav",
  ".ogg": "audio/ogg",
  ".mp3": "audio/mpeg",
  ".zip": "application/zip",
  ".txt": "text/plain; charset=utf-8",
  ".map": "application/json",
};
// Web ports are whole game folders (wasm, asset chunks, service workers) that
// need one origin: relative assets, range requests and service worker scopes
// only work when the page and its files share a host. Each source maps a
// /game-assets/<key>/ path prefix onto a public repository folder.
const gameAssetSources = {
  "web-port": {
    base: "https://cdn.jsdelivr.net/gh/genizy/web-port@main/",
    fallback: "https://raw.githubusercontent.com/genizy/web-port/main/",
  },
  "bandit-undertale": {
    base: "https://cdn.jsdelivr.net/gh/bandit968thegamer-ops/undertale@main/",
    fallback: "https://raw.githubusercontent.com/bandit968thegamer-ops/undertale/main/",
  },
  "mollomm1": {
    base: "https://raw.githubusercontent.com/Mollomm1/test/main/",
  },
  "smg": {
    base: "https://raw.githubusercontent.com/T4ctica1YT/SMGwebport/main/",
    coi: true,
  },
  "nawsif": {
    base: "https://raw.githubusercontent.com/Nawsif/html/main/",
  },
  "s3wp": {
    base: "https://cdn.jsdelivr.net/gh/thirstygithub/s3wp@main/",
    fallback: "https://raw.githubusercontent.com/thirstygithub/s3wp/main/",
  },
  "brotato": {
    file: "https://github.com/degloved-net/brotato-web/releases/download/2/web-lite.html",
  },
};
const routes = {
  /* Engine assets are served from the same ASCII paths the Pages build ships
     in dist/ (browser/proxy-runtime.js, sw.js and the hosting tests all use them);
     the Chinese aliases stay for pages that are already cached. */
  "/rt/": resolve(distRoot, "rt"),
  "/rt2/": resolve(distRoot, "rt2"),
  "/rctl/": resolve(distRoot, "rctl"),
  "/baremux/": resolve(distRoot, "baremux"),
  "/epoxy/": resolve(distRoot, "epoxy"),
  "/uv/": resolve(distRoot, "uv"),
  "/代理引擎/": resolve(distRoot, "rt"),
  "/代理引擎V2/": resolve(distRoot, "rt2"),
  "/控制器V2/": resolve(distRoot, "rctl"),
  "/裸代理/": resolve(distRoot, "baremux"),
  "/环氧/": resolve(distRoot, "epoxy"),
  "/紫外/": resolve(distRoot, "uv"),
  "/libcurl/": resolve(root, "public/libcurl"),
};
const providerFiles = new Map(providerCatalog.games.map(game => [game.provider + '|' + game.file, game.file]));
const rates = new Map();
const webhookRate = new Map();
function json(res, status, data) {
  res.writeHead(status, {
    "Content-Type": "application/json",
    "Cache-Control": "no-store",
  });
  res.end(JSON.stringify(data));
}
/* Parses a single `bytes=` range header.
   Returns undefined when the header should be ignored (multi-range or
   malformed), null when the range cannot be satisfied, or {start, end}. */
function parseByteRange(header, size) {
  const match = /^bytes=(\d*)-(\d*)$/.exec(String(header || "").trim());
  if (!match) return undefined;
  let start = match[1] === "" ? null : Number(match[1]);
  let end = match[2] === "" ? null : Number(match[2]);
  if (start === null && end === null) return undefined;
  if (start === null) {
    if (!(end > 0)) return null;
    start = Math.max(size - end, 0);
    end = size - 1;
  } else if (end === null) {
    end = size - 1;
  }
  if (!Number.isFinite(start) || !Number.isFinite(end)) return undefined;
  if (start >= size || start > end) return null;
  return { start, end: Math.min(end, size - 1) };
}

async function readJsonBody(req, limit = 100000) {
  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > limit) throw new Error("Request body is too large.");
    chunks.push(chunk);
  }
  const text = Buffer.concat(chunks).toString("utf8").trim();
  if (!text) return {};
  const body = JSON.parse(text);
  if (!body || typeof body !== "object" || Array.isArray(body))
    throw new Error("Invalid request.");
  return body;
}

async function getVMUser(req) {
  const forwardedEmail = String(req.headers["x-forwarded-email"] || req.headers["x-auth-request-email"] || "").trim().toLowerCase();
  const forwardedUser = String(req.headers["x-forwarded-user"] || req.headers["x-auth-request-user"] || "").trim().toLowerCase();
  if (forwardedEmail) return { id: forwardedEmail, source: "proxy" };
  if (forwardedUser) return { id: forwardedUser, source: "proxy" };

  const authorization = req.headers.authorization || "";
  const tokenMatch = /^Bearer ([^\s]{1,8192})$/i.exec(authorization);
  if (tokenMatch) {
    const supabaseUrl = process.env.SUPABASE_URL;
    const supabaseKey = process.env.SUPABASE_ANON_KEY;
    if (!supabaseUrl || !supabaseKey) throw new Error("Account verification is not configured for VMs.");
    const accountBase = new URL(supabaseUrl);
    if (accountBase.protocol !== "https:" || accountBase.username || accountBase.password)
      throw new Error("Invalid account verification URL.");
    const response = await fetch(new URL("/auth/v1/user", accountBase), {
      headers: {
        apikey: supabaseKey,
        Authorization: "Bearer " + tokenMatch[1],
      },
      signal: AbortSignal.timeout(5000),
    });
    if (!response.ok) {
      const err = new Error("Sign in to access your VM.");
      err.status = 401;
      throw err;
    }
    const user = await response.json().catch(() => ({}));
    const id = String(user.email || user.id || "").trim().toLowerCase();
    if (!id) {
      const err = new Error("Sign in to access your VM.");
      err.status = 401;
      throw err;
    }
    return { id, source: "supabase" };
  }

  const requireAuth = /^(1|true|yes)$/i.test(String(process.env.VM_REQUIRE_AUTH || "")) || process.env.NODE_ENV === "production";
  if (requireAuth) {
    const err = new Error("Sign in to access your VM.");
    err.status = 401;
    throw err;
  }
  // Unauthenticated local/dev access: preserve shared fleet behavior for development/tests.
  return null;
}

/* Optional self-hosted Roblox web client. Two shapes are supported:

   - "webblox" (default): x8rr/webblox-built serves its launcher at
     <base>/blox/?placeId=<id>. That client signs itself in from its own page
     (paste the .ROBLOSECURITY value or sign in through the proxy), so the
     portal only redirects and never mints a ticket.
   - "classic": Rubiks-Head/robloxWebport at <base>/play?id=<placeId>, which
     takes the visitor's cookie through a single-use 30-second ticket that
     keeps it out of the URL, page source and logs.

   Set ROBLOX_WEBPORT_MODE to pick one; anything else falls back to webblox.
   ROBLOX_WEBPORT_URL unset (or unusable) uses the deployment this repository
   ships with, so Play in browser is available without extra configuration. */
function robloxWebport(req) {
  const url = webportUrl(process.env.ROBLOX_WEBPORT_URL);
  if (!url) return null;
  const mode = String(process.env.ROBLOX_WEBPORT_MODE || '').trim().toLowerCase() === 'classic'
    ? 'classic'
    : 'webblox';
  return { url, mode, hasSession: Boolean(req && robloxVaultCookie(req)) };
}

const ROBLOX_VAULT_COOKIE = 'rbx_vault';
const ROBLOX_VAULT_MAX_AGE = 7 * 24 * 60 * 60;
const ROBLOX_COOKIE_MARK = 'WARNING:-DO-NOT-SHARE-THIS';
const ROBLOX_TICKET_TTL = 30 * 1000;
const ROBLOX_TICKET_HEADER = 'x-webport-secret';
/* ticket -> { cookie, expiresAt }. Process memory only: a restart invalidates
   outstanding tickets, and an entry is deleted the moment it is redeemed. */
const robloxTickets = new Map();

/* COOKIE_SECRET is a base64-encoded 32-byte key. Anything else disables the
   vault instead of falling back to a weak key. */
function robloxVaultKey() {
  const raw = String(process.env.COOKIE_SECRET || '').trim();
  if (!raw) return null;
  let key;
  try {
    key = Buffer.from(raw, 'base64');
  } catch {
    return null;
  }
  return key.length === 32 ? key : null;
}

/* AES-256-GCM, with the IV and auth tag carried alongside the ciphertext.
   Format: base64url(iv).base64url(tag).base64url(ciphertext). */
function robloxEncrypt(plaintext) {
  const key = robloxVaultKey();
  if (!key) throw new Error('Roblox session storage is not configured.');
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', key, iv);
  const sealed = Buffer.concat([cipher.update(String(plaintext), 'utf8'), cipher.final()]);
  return [iv, cipher.getAuthTag(), sealed].map(part => part.toString('base64url')).join('.');
}

function robloxDecrypt(token) {
  const key = robloxVaultKey();
  const parts = String(token || '').split('.');
  if (!key || parts.length !== 3) return null;
  try {
    const [iv, tag, sealed] = parts.map(part => Buffer.from(part, 'base64url'));
    if (iv.length !== 12 || tag.length !== 16) return null;
    const decipher = createDecipheriv('aes-256-gcm', key, iv);
    decipher.setAuthTag(tag);
    return Buffer.concat([decipher.update(sealed), decipher.final()]).toString('utf8');
  } catch {
    return null;
  }
}

function robloxIsCookie(value) {
  return typeof value === 'string' && value.includes(ROBLOX_COOKIE_MARK);
}

function readRequestCookie(req, name) {
  for (const part of String(req.headers.cookie || '').split(';')) {
    const cut = part.indexOf('=');
    if (cut === -1 || part.slice(0, cut).trim() !== name) continue;
    try {
      return decodeURIComponent(part.slice(cut + 1).trim());
    } catch {
      return null;
    }
  }
  return null;
}

function robloxVaultCookie(req) {
  const value = robloxDecrypt(readRequestCookie(req, ROBLOX_VAULT_COOKIE));
  return robloxIsCookie(value) ? value : null;
}

/* Secure is set whenever the request arrived over HTTPS (directly or through a
   TLS-terminating proxy) and on any production origin except loopback, so a
   cookie holding an account credential is never sent over plaintext on a public
   deployment while local http://localhost development still works. */
function requestIsSecure(req) {
  if (req.socket && req.socket.encrypted) return true;
  const forwarded = String(req.headers['x-forwarded-proto'] || '').split(',')[0].trim().toLowerCase();
  if (forwarded === 'https') return true;
  const host = String(req.headers.host || '').replace(/^\[|\](?::\d+)?$/g, '').split(':')[0].toLowerCase();
  const loopback = host === 'localhost' || host === '127.0.0.1' || host === '::1';
  return process.env.NODE_ENV === 'production' && !loopback;
}

function setRobloxVaultCookie(req, res, token, maxAge) {
  const parts = [ROBLOX_VAULT_COOKIE + '=' + token, 'Path=/', 'HttpOnly', 'SameSite=Lax', 'Max-Age=' + maxAge];
  if (requestIsSecure(req)) parts.push('Secure');
  res.setHeader('Set-Cookie', parts.join('; '));
}

/* POST /api/roblox/session { cookie } seals the visitor's own cookie in the
   vault; DELETE forgets it. The value is never echoed back or logged. */
async function serveRobloxSession(req, res) {
  if (req.method === 'DELETE') {
    setRobloxVaultCookie(req, res, '', 0);
    // Signing out also invalidates any launch ticket still in memory, so a
    // cookie that was about to be handed over cannot be used afterwards.
    robloxTickets.clear();
    return json(res, 200, { connected: false });
  }
  if (req.method !== 'POST') return json(res, 405, { error: 'Use POST or DELETE.' });
  if (!robloxVaultKey()) {
    return json(res, 503, { error: 'Roblox session storage is not configured on this server.' });
  }
  const contentType = String(req.headers['content-type'] || '').toLowerCase();
  if (!contentType.includes('application/json')) return json(res, 400, { error: 'Send a JSON body.' });
  let body;
  try {
    body = await readJsonBody(req, 4096);
  } catch {
    return json(res, 400, { error: 'Send a JSON body.' });
  }
  const cookie = typeof body.cookie === 'string' ? body.cookie.trim() : '';
  if (!robloxIsCookie(cookie)) {
    return json(res, 400, {
      error: 'That does not look like a .ROBLOSECURITY cookie. Paste the whole WARNING:-DO-NOT-SHARE-THIS value.',
    });
  }
  // Real .ROBLOSECURITY values are about 1 KB; anything far larger would not
  // fit in a browser cookie after encryption, so reject it early.
  if (cookie.length > 2048) return json(res, 400, { error: 'That cookie is too long.' });
  setRobloxVaultCookie(req, res, robloxEncrypt(cookie), ROBLOX_VAULT_MAX_AGE);
  return json(res, 200, { connected: true });
}

/* A webport is a separate server with an engine behind it. When
   ROBLOX_WEBPORT_URL accidentally names a static copy of this portal instead
   (Firebase, Pages and the Surge mirrors all rewrite every path to
   index.html), the launch redirect lands on the site's own home screen and the
   visitor has no way to tell why. Probe the origin once and refuse with an
   explanation when it answers with our own shell. Network errors and slow
   cold starts fall through: the redirect is harmless on its own. */
const webportProbes = new Map();
const WEBPORT_PROBE_TTL = 5 * 60 * 1000;

function isPortalShell(html) {
  return /\bid=["']ubg-root["']/.test(html);
}

async function webportIsPortalCopy(origin) {
  const cached = webportProbes.get(origin);
  if (cached && cached.until > Date.now()) return cached.portal;
  let portal = false;
  try {
    const probe = await fetch(origin + '/play', {
      redirect: 'manual',
      signal: AbortSignal.timeout(4000),
      headers: { 'user-agent': 'abyss-portal-webport-check' },
    });
    const type = String(probe.headers.get('content-type') || '').toLowerCase();
    if (probe.status === 200 && type.includes('text/html')) {
      portal = isPortalShell(await probe.text());
    }
  } catch {
    return false;
  }
  webportProbes.set(origin, { portal, until: Date.now() + WEBPORT_PROBE_TTL });
  return portal;
}

/* This page replaces the redirect in a new tab, so it has to explain itself
   instead of looking like the portal simply failed to load. */
function robloxWebportMisconfigured(res, origin) {
  const safe = String(origin).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  res.writeHead(502, {
    'Content-Type': 'text/html; charset=utf-8',
    'Cache-Control': 'no-store',
    'Referrer-Policy': 'no-referrer',
  });
  res.end('<!doctype html><html lang="en"><head><meta charset="utf-8">' +
    '<meta name="viewport" content="width=device-width, initial-scale=1">' +
    '<title>Roblox webport misconfigured</title></head>' +
    '<body style="margin:0;padding:40px 24px;background:#101010;color:#eaf1fb;font:15px/1.6 system-ui,sans-serif">' +
    '<h1 style="margin:0 0 12px;font-size:20px">The Roblox webport is misconfigured</h1>' +
    '<p style="margin:0 0 12px;max-width:60ch"><code style="color:#8b7bff">' + safe + '</code> answers with ' +
    'this site\'s own home page, not with a Roblox client. Every path on that host is rewritten to ' +
    '<code>index.html</code>, so pressing Play only bounces you back to the desktop.</p>' +
    '<p style="margin:0 0 12px;max-width:60ch">Point <code>ROBLOX_WEBPORT_URL</code> at the webport server itself — ' +
    'for example <code>http://localhost:8080</code> for a local webblox, or your deployed webblox origin — ' +
    'then restart this server. See <code>docs/ROBLOX_WEBPORT.md</code>.</p>' +
    '<p style="margin:0"><a href="/" style="color:#8b7bff">Back to Abyss</a></p>' +
    '</body></html>');
}

/* The launch page is this site's own copy of the client, not the webport's
   origin: the shell (host page, service worker, launcher) is served from
   static/roblox/webport, so the address bar stays on this domain. The engine
   binary is the one piece still read from the upstream deployment, streamed by
   /roblox/webport/engine/..., and every Roblox request the page makes leaves
   over the Wisp server it picks: ?wisp=<ROBLOX_WISP_URL> when that is set,
   otherwise /wisp/ on this origin. */
function robloxWebportLaunchPath(placeId) {
  const params = new URLSearchParams({ placeId: String(placeId) });
  const wisp = String(process.env.ROBLOX_WISP_URL || '').trim();
  if (/^wss?:\/\/[^\s]+$/i.test(wisp)) params.set('wisp', wisp);
  return '/roblox/webport/?' + params.toString();
}

/* GET /api/roblox/launch?id=<placeId> mints one short-lived ticket and sends
   the browser to the webport. The cookie itself never appears in a URL. */
async function serveRobloxLaunch(req, res, url) {
  if (req.method !== 'GET') return json(res, 405, { error: 'Use GET.' });
  const webport = robloxWebport(req);
  if (!webport) return json(res, 503, { error: 'The Roblox webport is not configured.' });
  const placeId = String(url.searchParams.get('id') || '').trim();
  if (!/^\d{1,20}$/.test(placeId) || !Number.isSafeInteger(Number(placeId))) {
    return json(res, 400, { error: 'A numeric Roblox place id is required.' });
  }

  /* webblox-built signs in on the page it runs on, so there is no cookie to
     hand over: send the visitor to this site's copy of its launcher. */
  if (webport.mode === 'webblox') {
    if (await webportIsPortalCopy(webport.url)) return robloxWebportMisconfigured(res, webport.url);
    res.writeHead(302, {
      Location: robloxWebportLaunchPath(placeId),
      'Cache-Control': 'no-store',
      'Referrer-Policy': 'no-referrer',
    });
    res.end();
    return;
  }

  const cookie = robloxVaultCookie(req);
  if (!cookie) return json(res, 401, { error: 'Connect your Roblox cookie first.' });
  if (await webportIsPortalCopy(webport.url)) return robloxWebportMisconfigured(res, webport.url);
  const now = Date.now();
  for (const [ticket, entry] of robloxTickets) if (entry.expiresAt <= now) robloxTickets.delete(ticket);
  const ticket = randomBytes(24).toString('base64url');
  robloxTickets.set(ticket, { cookie, expiresAt: now + ROBLOX_TICKET_TTL });
  res.writeHead(302, {
    Location: webport.url + '/play?id=' + encodeURIComponent(placeId) + '&ticket=' + encodeURIComponent(ticket),
    'Cache-Control': 'no-store',
    'Referrer-Policy': 'no-referrer',
  });
  res.end();
}

/* GET /api/roblox/redeem-ticket?ticket=... is called by the webport server, not
   the browser. A ticket is consumed on first use whether or not it had expired. */
function serveRobloxRedeemTicket(req, res, url) {
  if (req.method !== 'GET') return json(res, 405, { error: 'Use GET.' });
  const secret = String(process.env.WEBPORT_INTERNAL_SECRET || '').trim();
  if (secret) {
    const given = String(req.headers[ROBLOX_TICKET_HEADER] || url.searchParams.get('secret') || '').trim();
    const a = Buffer.from(given);
    const b = Buffer.from(secret);
    if (a.length !== b.length || !timingSafeEqual(a, b)) {
      return json(res, 403, { error: 'Invalid webport secret.' });
    }
  }
  const ticket = String(url.searchParams.get('ticket') || '').trim();
  const entry = ticket ? robloxTickets.get(ticket) : null;
  if (ticket) robloxTickets.delete(ticket);
  if (!entry || entry.expiresAt <= Date.now()) {
    return json(res, 403, { error: 'This launch ticket is invalid or has expired.' });
  }
  return json(res, 200, { cookie: entry.cookie });
}

/* /roblox/webport/ serves the vendored webblox host page. Only this document
   gets the cross-origin isolation headers: Roblox's engine refuses to start
   without SharedArrayBuffer, and only a COOP/COEP document has it. They are
   deliberately kept off every other page, because COEP require-corp blocks the
   third-party embeds and images the rest of the site loads. */
async function serveRobloxWebportPage(req, res) {
  if (!["GET", "HEAD"].includes(req.method)) return json(res, 405, { error: "Use GET." });
  const file = resolve(root, "roblox", "webport", "index.html");
  try {
    const html = await readFile(file);
    res.writeHead(200, {
      "Content-Type": "text/html; charset=utf-8",
      "Content-Length": html.length,
      "Cache-Control": "no-store",
      "Referrer-Policy": "no-referrer",
      "Cross-Origin-Opener-Policy": "same-origin",
      "Cross-Origin-Embedder-Policy": "require-corp",
      "Cross-Origin-Resource-Policy": "same-origin",
    });
    return res.end(req.method === "HEAD" ? "" : html);
  } catch {
    return json(res, 500, { error: "The Roblox client files are missing from this deployment." });
  }
}

/* The engine package (~104 MB binary + ~130 MB of content, one build per pinned
   flags file) is too large to keep in the repository, so everything except the
   pinned glue is streamed from the upstream webport. The binary, its asset
   index and the files the index names must come from the same build: an index
   from another engine version points at files the wasm does not contain. The
   browser caches responses for a day, and the four files below stay local so
   the shell boots with the glue this repository pins. */
const ROBLOX_ENGINE_LOCAL = new Set([
  "WasmPlayer.js",
  "WebClient.js",
  "audio-processor-fast.js",
  "PinnedFlags.json",
]);
const ROBLOX_ENGINE_CONTENT_TYPES = {
  "WebClient.wasm": "application/wasm",
  "WebClient.fsindex.txt": "text/plain; charset=utf-8",
};

/* Engine asset names come from Roblox's own package: ASCII, spaces allowed, no
   dot segments. Decode once, reject anything that could climb out of the
   upstream engine directory, then re-encode each segment. */
function robloxEngineRemotePath(pathname) {
  let decoded;
  try {
    decoded = decodeURIComponent(pathname);
  } catch {
    return null;
  }
  const parts = decoded.split("/");
  if (!parts.length || parts.some((part) => !part || part === "." || part === ".." || /[\\\0]/.test(part)))
    return null;
  return parts.map((part) => encodeURIComponent(part)).join("/");
}

async function serveRobloxEngine(req, res, url) {
  if (!["GET", "HEAD"].includes(req.method)) return json(res, 405, { error: "Use GET." });
  const rawName = url.pathname.slice("/roblox/webport/engine/".length);
  const remote = robloxEngineRemotePath(rawName);
  if (!remote) return json(res, 404, { error: "Not found." });
  const webport = robloxWebport(req);
  if (!webport) return json(res, 503, { error: "The Roblox webport is not configured." });
  const headers = { "User-Agent": "Mozilla/5.0 (compatible; SlipstreamWebPorts/1.0)" };
  if (req.headers.range) headers.Range = req.headers.range;
  /* The wasm alone is ~100 MB and the upstream can be slow, so only the wait
     for response headers is bounded. AbortSignal.timeout() would also kill the
     body mid-download on a slow link, which surfaces as a failed engine boot;
     instead a visitor who leaves aborts the upstream fetch here. */
  const abort = new AbortController();
  const headerTimer = setTimeout(() => abort.abort(), 120000);
  res.once("close", () => abort.abort());
  let upstream;
  try {
    upstream = await fetch(webport.url + "/blox/engine/" + remote, {
      headers,
      redirect: "follow",
      signal: abort.signal,
    });
  } catch {
    clearTimeout(headerTimer);
    if (!res.headersSent && !res.destroyed)
      return json(res, 502, { error: "The Roblox engine could not be reached. Please retry." });
    return;
  }
  clearTimeout(headerTimer);
  if (!upstream.ok && upstream.status !== 206) {
    return json(res, upstream.status === 404 ? 404 : 502, {
      error: "The Roblox engine could not be reached. Please retry.",
    });
  }
  const outHeaders = {
    "Content-Type":
      ROBLOX_ENGINE_CONTENT_TYPES[rawName] ||
      upstream.headers.get("content-type") ||
      "application/octet-stream",
    "Accept-Ranges": "bytes",
    "Cache-Control": "public, max-age=86400",
    "Cross-Origin-Resource-Policy": "same-origin",
  };
  const contentRange = upstream.headers.get("content-range");
  // fetch() decoded the body, so a compressed response's length no longer
  // matches it; let those answers stay chunked.
  const contentLength = upstream.headers.get("content-encoding")
    ? null
    : upstream.headers.get("content-length");
  if (contentRange) outHeaders["Content-Range"] = contentRange;
  if (contentLength) outHeaders["Content-Length"] = contentLength;
  res.writeHead(upstream.status, outHeaders);
  if (req.method === "HEAD" || !upstream.body) return res.end();
  /* A stream error here (client gone, upstream reset, timeout) must not take
     the whole server down, and the upstream download stops with the client. */
  const stream = Readable.fromWeb(upstream.body);
  res.on("close", () => stream.destroy());
  stream.on("error", () => res.destroy());
  stream.pipe(res);
}

/* The portal's Roblox section: this account's public experiences plus a link
   to each official page. Roblox experiences cannot be embedded, so nothing is
   proxied and no Roblox credentials are involved. */
async function serveRobloxCatalog(req, res) {
  if (req.method !== 'GET') return json(res, 405, { error: 'Use GET.' });
  try {
    return json(res, 200, { ...(await listOwnerExperiences()), webport: robloxWebport(req) });
  } catch (error) {
    return json(res, error.status === 404 ? 404 : 502, {
      error: String(error.message || 'Could not reach Roblox.'),
    });
  }
}

/* Finds Roblox experiences by name so they can be launched from the portal.
   Results are links only: nothing is embedded and no Roblox session is used. */
async function serveRobloxSearch(req, res, url) {
  if (req.method !== 'GET') return json(res, 405, { error: 'Use GET.' });
  try {
    return json(res, 200, {
      ...(await searchExperiences(url.searchParams.get('q') || '')),
      webport: robloxWebport(req),
    });
  } catch (error) {
    return json(res, error.status === 400 ? 400 : 502, {
      error: String(error.message || 'Could not search Roblox.'),
    });
  }
}

async function serveGameProxy(req, res, url) {
  if (req.method !== 'GET') return json(res, 405, { error: 'Use GET.' });
  const provider = url.searchParams.get('provider') || '';
  const file = url.searchParams.get('file') || '';
  const target = provider === 'ugs' && /^cl[^/\\]+\.html$/.test(file)
    ? 'https://cdn.jsdelivr.net/gh/bubbls/ugs-singlefile@main/UGS-Files/' + encodeURIComponent(file)
    : providerFiles.get(provider + '|' + file);
  if (!target) return json(res, 400, { error: 'Unknown game destination.' });
  // Nothing is fetched over plaintext: a game host that only speaks HTTP is
  // treated as unavailable rather than downgrading the connection.
  if (!target.startsWith('https://'))
    return json(res, 400, { error: 'Game source is not available over HTTPS.' });
  try {
    const response = await fetch(target, { signal: AbortSignal.timeout(30000) });
    if (!response.ok) return json(res, response.status, { error: 'Game source is unavailable.' });
    if (response.url && !response.url.startsWith('https://'))
      return json(res, 502, { error: 'Game source redirected to an unencrypted address.' });
    const base = '<base href="' + new URL('.', target).href.replaceAll('&', '&amp;').replaceAll('"', '&quot;') + '">';
    const original = await response.text();
    const html = /<head\b[^>]*>/i.test(original) ? original.replace(/<head\b[^>]*>/i, match => match + base) : base + original;
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-cache' });
    res.end(html);
  } catch {
    json(res, 502, { error: 'Game source could not be reached. Please retry.' });
  }
}

function mountBase(key, rest) {
  const cut = rest.lastIndexOf('/');
  const dir = cut === -1 ? '' : rest.slice(0, cut + 1);
  return '/game-assets/' + key + '/' + dir;
}

async function serveGameAssets(req, res, url) {
  if (!['GET', 'HEAD'].includes(req.method)) return json(res, 405, { error: 'Use GET or HEAD.' });
  const parts = url.pathname.split('/').filter(Boolean);
  const key = parts[1] || '';
  const source = gameAssetSources[key];
  if (!source) return json(res, 404, { error: 'Not found.' });
  const rest = parts.slice(2).map(decodeURIComponent).join('/');
  if (!rest && !source.file) return json(res, 404, { error: 'Not found.' });
  if (rest.split('/').some((part) => !part || part.startsWith('.') || part === '..')) {
    return json(res, 404, { error: 'Not found.' });
  }
  const encoded = rest.split('/').map((part) => encodeURIComponent(part)).join('/');
  const targets = source.file
    ? [source.file]
    : [source.base + encoded, source.fallback ? source.fallback + encoded : ''].filter(Boolean);
  const headers = { 'User-Agent': 'Mozilla/5.0 (compatible; SlipstreamWebPorts/1.0)' };
  if (req.headers.range) headers.Range = req.headers.range;
  let response = null;
  let target = targets[0];
  for (const candidate of targets) {
    try {
      const attempt = await fetch(candidate, { headers, redirect: 'follow', signal: AbortSignal.timeout(60000) });
      if (attempt.ok || attempt.status === 206) { response = attempt; target = candidate; break; }
      if (attempt.status !== 403 && attempt.status !== 404) { response = attempt; target = candidate; break; }
    } catch {}
  }
  if (!response) return json(res, 502, { error: 'Game source could not be reached. Please retry.' });
  const extension = extname(target.split('?')[0]).toLowerCase();
  const isHtml = extension === '.html' || extension === '.htm';
  const base = mountBase(key, rest);
  try {
    if (isHtml) {
      const original = await response.text();
      const rewritten = /<base\b[^>]*>/i.test(original)
        ? original.replace(/<base\b[^>]*>/i, '<base href="' + base + '">')
        : /<head\b[^>]*>/i.test(original)
          ? original.replace(/<head\b[^>]*>/i, (match) => match + '<base href="' + base + '">')
          : '<base href="' + base + '">' + original;
      const outHeaders = { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-cache' };
      if (source.coi) {
        outHeaders['Cross-Origin-Opener-Policy'] = 'same-origin';
        outHeaders['Cross-Origin-Embedder-Policy'] = 'require-corp';
        outHeaders['Cross-Origin-Resource-Policy'] = 'same-origin';
      }
      res.writeHead(200, outHeaders);
      res.end(req.method === 'HEAD' ? '' : rewritten);
      return;
    }
    const outHeaders = {
      'Content-Type': mime[extension] || response.headers.get('content-type') || 'application/octet-stream',
      'Cache-Control': 'public, max-age=3600',
    };
    if (response.status === 206) outHeaders['Content-Range'] = response.headers.get('content-range') || '';
    res.writeHead(response.status, outHeaders);
    if (req.method === 'HEAD' || !response.body) return res.end();
    Readable.fromWeb(response.body).pipe(res);
  } catch {
    if (!res.headersSent) json(res, 502, { error: 'Game source could not be reached. Please retry.' });
    else res.end();
  }
}

// Rubiks-Head media APIs (MoviesAPI, MusicAPI, GamesAPI) run as separate
// HTTP services that send no CORS headers, and an HTTPS site cannot embed
// their plain-HTTP audio, video or game frames directly. Every request goes
// through this same-origin pass-through: /api/<kind>/... forwards to the
// service's /v1/... route, and /v1/ links inside JSON and HTML bodies are
// rewritten back onto this proxy so pagination, artwork, subtitles and game
// subresources keep resolving through the site instead of the raw service.
const RUBIKS_API_KINDS = {
  gamesapi: { env: "GAMES_API_BASE", fallback: "http://127.0.0.1:9982", label: "GamesAPI" },
  moviesapi: { env: "MOVIES_API_BASE", fallback: "http://127.0.0.1:9980", label: "MoviesAPI" },
  musicapi: { env: "MUSIC_API_BASE", fallback: "http://127.0.0.1:9981", label: "MusicAPI" },
};

function rubiksApiBase(kind) {
  const spec = RUBIKS_API_KINDS[kind];
  const raw = process.env[spec.env] || spec.fallback;
  try {
    return new URL(raw).href.replace(/\/$/, "");
  } catch {
    return null;
  }
}

// Rewrites service-relative and service-absolute API links onto the proxy
// prefix. Local defaults also cover the service reporting itself as
// localhost rather than 127.0.0.1 (GamesAPI builds self URLs from its bind
// address, which differs from the base the site dials).
function rubiksRewrite(text, kind, base) {
  const prefix = "/api/" + kind;
  let out = text;
  try {
    const u = new URL(base);
    const port = u.port || (u.protocol === "https:" ? "443" : "80");
    const origins = new Set([u.origin]);
    if (u.hostname === "127.0.0.1" || u.hostname === "localhost") {
      origins.add("http://localhost:" + port);
      origins.add("http://127.0.0.1:" + port);
      origins.add("https://localhost:" + port);
      origins.add("https://127.0.0.1:" + port);
    }
    for (const origin of origins) out = out.split(origin + "/v1/").join(prefix + "/");
  } catch {}
  out = out.replace(/(["'`(=:\s])\/v1\//g, "$1" + prefix + "/");
  try {
    out = out.split(new URL(base).origin).join(prefix);
  } catch {}
  return out;
}

async function serveRubiksApi(req, res, url, kind) {
  if (!["GET", "HEAD"].includes(req.method))
    return json(res, 405, { error: "Method not allowed." });
  const base = rubiksApiBase(kind);
  if (!base) return json(res, 500, { error: RUBIKS_API_KINDS[kind].label + " base URL is invalid." });
  const rest = url.pathname.slice(("/api/" + kind).length);
  const target = base + "/v1" + rest + url.search;
  const headers = {};
  if (req.headers.range) headers.range = req.headers.range;
  if (req.headers["if-none-match"]) headers["if-none-match"] = req.headers["if-none-match"];
  // Music streams wait on yt-dlp (the service queues up to 60s before its
  // first byte); JSON lookups should fail fast instead.
  const slow = /^\/(audio|stream|video|play|hls)\b/.test(rest);
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), slow ? 90000 : 20000);
  let upstream;
  try {
    upstream = await fetch(target, { headers, redirect: "manual", signal: controller.signal });
  } catch {
    return json(res, 502, {
      error:
        RUBIKS_API_KINDS[kind].label +
        " is unreachable. Start the service or set " +
        RUBIKS_API_KINDS[kind].env + ".",
    });
  } finally {
    clearTimeout(timer);
  }
  const status = upstream.status;
  const passthrough = [
    "content-type",
    "content-length",
    "cache-control",
    "content-range",
    "accept-ranges",
    "etag",
    "last-modified",
    "location",
  ];
  const outHeaders = {};
  const encoded = upstream.headers.get("content-encoding");
  for (const name of passthrough) {
    // fetch() decodes compressed bodies; forwarding their length or encoding
    // would describe bytes the client never receives.
    if (name === "content-length" && encoded) continue;
    const value = upstream.headers.get(name);
    if (value) outHeaders[name] = value;
  }
  if (status === 204 || status === 304 || !upstream.body || req.method === "HEAD") {
    res.writeHead(status, outHeaders);
    res.end();
    return;
  }
  const type = String(outHeaders["content-type"] || "");
  if (type.includes("json") || type.includes("html")) {
    try {
      const text = rubiksRewrite(await upstream.text(), kind, base);
      outHeaders["content-length"] = Buffer.byteLength(text);
      res.writeHead(status, outHeaders);
      res.end(text);
      return;
    } catch {}
  }
  res.writeHead(status, outHeaders);
  const stream = Readable.fromWeb(upstream.body);
  res.on("close", () => stream.destroy());
  stream.on("error", () => res.destroy());
  stream.pipe(res);
}

// ------------------------------------------------------------------ RAWG ----
// RAWG's free tier allows 2,000 requests per calendar month. The key lives
// only on this server (RAWG_API_KEY) and is appended here, so it never
// reaches the browser. Only the game search/detail routes are exposed,
// repeat responses come from a cache that spends nothing from the budget,
// and a month-scoped file counter refuses new traffic once the budget is
// exhausted. Every response reports the remaining budget in
// X-RAWG-Budget-Left so the client can stop asking before 429s appear.
const RAWG_BUDGET = 2000;
const RAWG_CACHE_TTL = 15 * 60 * 1000;
const RAWG_CACHE_MAX = 300;
const RAWG_RATE_WINDOW = 60 * 1000;
const RAWG_RATE_MAX = 30;
const rawgCache = new Map();
const rawgRate = new Map();
// Usage updates chain through one promise so concurrent requests cannot
// read the same count and both write it back, overspending the budget.
let rawgUsageChain = Promise.resolve();

function rawgUsageFile() {
  return process.env.RAWG_USAGE_FILE || resolve(root, "data", "rawg-usage.json");
}

function rawgApiBase() {
  const raw = process.env.RAWG_API_BASE || "https://api.rawg.io/api";
  try {
    return new URL(raw).href.replace(/\/$/, "");
  } catch {
    return null;
  }
}

async function readRawgUsage() {
  const month = new Date().toISOString().slice(0, 7);
  try {
    const saved = JSON.parse(await readFile(rawgUsageFile(), "utf8"));
    if (saved && saved.month === month && Number.isFinite(saved.used)) return saved;
  } catch {}
  return { month, used: 0 };
}

function bumpRawgUsage() {
  const run = rawgUsageChain.then(async () => {
    const usage = await readRawgUsage();
    usage.used += 1;
    try {
      await mkdir(dirname(rawgUsageFile()), { recursive: true });
      await writeFile(rawgUsageFile(), JSON.stringify(usage), "utf8");
    } catch {}
    return usage;
  });
  rawgUsageChain = run.catch(() => {});
  return run;
}

function rateOk(table, ip, max, windowMs) {
  const now = Date.now();
  const bucket = table.get(ip);
  if (!bucket || now - bucket.start >= windowMs) {
    table.set(ip, { start: now, count: 1 });
    if (table.size > 2000) {
      for (const [key, entry] of table)
        if (now - entry.start >= windowMs) table.delete(key);
      // A burst from more than 2000 fresh addresses leaves nothing expired to
      // evict, so the table would grow without bound. Drop the oldest buckets.
      while (table.size > 4000) table.delete(table.keys().next().value);
    }
    return true;
  }
  bucket.count += 1;
  return bucket.count <= max;
}

function cacheGet(table, key, ttl) {
  const hit = table.get(key);
  if (!hit) return null;
  if (Date.now() - hit.at > ttl) {
    table.delete(key);
    return null;
  }
  // Reinsert so eviction below always drops the least recently used entry.
  table.delete(key);
  table.set(key, hit);
  return hit;
}

function cacheSet(table, key, entry, max) {
  table.set(key, entry);
  if (table.size > max) table.delete(table.keys().next().value);
}

/* User-supplied text goes into Discord markdown, which supports mentions and
   code fences. Strip the control characters, neutralise @everyone/@here and
   bound the length so a visitor cannot ping a whole server or forge a log. */
function discordSafe(value, max) {
  return String(value ?? "")
    .replace(/[\u0000-\u001f\u007f]+/g, " ")
    .replace(/`/g, "'")
    .replace(/@(everyone|here)/gi, "@\u200b$1")
    .trim()
    .slice(0, max);
}

function rawgJson(res, status, data, budgetLeft) {
  res.writeHead(status, {
    "Content-Type": "application/json",
    "Cache-Control": "no-store",
    "X-RAWG-Budget-Left": String(budgetLeft),
  });
  res.end(JSON.stringify(data));
}

async function serveRawg(req, res, url) {
  if (!["GET", "HEAD"].includes(req.method))
    return json(res, 405, { error: "Method not allowed." });
  const key = process.env.RAWG_API_KEY;
  if (!key)
    return json(res, 503, { error: "RAWG_API_KEY is not set on the server." });
  const rest = url.pathname.slice("/api/rawg".length);
  // RAWG exposes far more than the two routes this site uses; keeping the
  // allowlist tight means a leaked key can only ever query game listings.
  if (!/^\/games(\/[A-Za-z0-9-]+)?\/?$/.test(rest))
    return json(res, 404, { error: "Unknown RAWG route." });
  if (!rateOk(rawgRate, req.socket.remoteAddress || "unknown", RAWG_RATE_MAX, RAWG_RATE_WINDOW))
    return rawgJson(res, 429, { error: "Too many RAWG requests. Slow down." }, 0);

  const usage = await readRawgUsage();
  const budgetLeft = Math.max(0, RAWG_BUDGET - usage.used);
  const cacheKey = rest + url.search;
  const cached = cacheGet(rawgCache, cacheKey, RAWG_CACHE_TTL);
  if (cached) {
    res.writeHead(200, {
      "Content-Type": "application/json",
      "Cache-Control": "public, max-age=300",
      "X-RAWG-Budget-Left": String(budgetLeft),
    });
    res.end(req.method === "HEAD" ? "" : cached.body);
    return;
  }
  if (budgetLeft <= 0)
    return rawgJson(
      res,
      429,
      { error: "This month's RAWG request budget is spent. Resets on the 1st." },
      0,
    );

  const target =
    (rawgApiBase() || "https://api.rawg.io/api") +
    rest +
    url.search +
    (url.search ? "&" : "?") +
    "key=" +
    encodeURIComponent(key);
  let upstream;
  try {
    upstream = await fetch(target, {
      headers: { Accept: "application/json" },
      signal: AbortSignal.timeout(15000),
    });
  } catch {
    return rawgJson(res, 502, { error: "RAWG could not be reached." }, budgetLeft);
  }
  // The request reached RAWG, so it counts against the budget whether or not
  // it succeeded; cache hits are served above and never get here.
  const after = await bumpRawgUsage();
  const left = Math.max(0, RAWG_BUDGET - after.used);
  const body = await upstream.text();
  if (upstream.status === 200)
    cacheSet(rawgCache, cacheKey, { body, at: Date.now() }, RAWG_CACHE_MAX);
  res.writeHead(upstream.status, {
    "Content-Type": "application/json",
    "Cache-Control": "public, max-age=300",
    "X-RAWG-Budget-Left": String(left),
  });
  res.end(req.method === "HEAD" ? "" : body);
}

// -------------------------------------------------- free game discovery ----
// FreeToGame, GamerPower and CheapShark are keyless public APIs. They are
// proxied through this origin so browser CORS never applies (GamerPower
// sends no CORS headers) and so their routes stay allowlisted; short-lived
// caches keep repeat searches off their upstreams. All three require no
// authentication and ask for modest traffic only.
const PUBLIC_GAME_SOURCES = {
  freetogame: {
    env: "FREETOGAME_API_BASE",
    base: "https://www.freetogame.com/api",
    allow: /^\/(games|game|filter)\/?$/,
    ttl: 60 * 60 * 1000,
    label: "FreeToGame",
  },
  gamerpower: {
    env: "GAMERPOWER_API_BASE",
    base: "https://www.gamerpower.com/api",
    allow: /^\/(giveaways|giveaway|worth|filter)\/?$/,
    ttl: 5 * 60 * 1000,
    label: "GamerPower",
  },
  cheapshark: {
    env: "CHEAPSHARK_API_BASE",
    base: "https://www.cheapshark.com/api/1.0",
    allow: /^\/(deals|deal|stores|games|genres|publishers|developers|platforms)\/?$/,
    ttl: 5 * 60 * 1000,
    label: "CheapShark",
  },
};

function publicGameBase(name) {
  const source = PUBLIC_GAME_SOURCES[name];
  const raw = process.env[source.env] || source.base;
  try {
    return new URL(raw).href.replace(/\/$/, "");
  } catch {
    return null;
  }
}
const publicGameCache = new Map();
const publicGameRate = new Map();

async function servePublicGameApi(req, res, url, name) {
  if (!["GET", "HEAD"].includes(req.method))
    return json(res, 405, { error: "Method not allowed." });
  const source = PUBLIC_GAME_SOURCES[name];
  const base = publicGameBase(name);
  if (!base) return json(res, 500, { error: source.label + " base URL is invalid." });
  const rest = url.pathname.slice(("/api/" + name).length);
  if (!source.allow.test(rest))
    return json(res, 404, { error: "Unknown " + source.label + " route." });
  if (!rateOk(publicGameRate, req.socket.remoteAddress || "unknown", 30, 60000))
    return json(res, 429, { error: "Too many requests. Slow down." });

  const cacheKey = name + rest + url.search;
  const cached = cacheGet(publicGameCache, cacheKey, source.ttl);
  if (cached) {
    res.writeHead(cached.status, {
      "Content-Type": "application/json",
      "Cache-Control": "public, max-age=300",
    });
    res.end(req.method === "HEAD" ? "" : cached.body);
    return;
  }
  let upstream;
  try {
    upstream = await fetch(base + rest + url.search, {
      headers: { Accept: "application/json" },
      signal: AbortSignal.timeout(15000),
    });
  } catch {
    return json(res, 502, { error: source.label + " could not be reached." });
  }
  const body = await upstream.text();
  if (upstream.status === 200)
    cacheSet(publicGameCache, cacheKey, { status: 200, body, at: Date.now() }, 300);
  res.writeHead(upstream.status, {
    "Content-Type": "application/json",
    "Cache-Control": "public, max-age=300",
  });
  res.end(req.method === "HEAD" ? "" : body);
}

/* Nimbus cloud computers. The API key stays here: the browser only receives a
   session embed URL, and the server picks the test key on localhost and the
   live key everywhere else. Sessions are short-lived on Hyperbeam's side, and
   the per-IP cap below stops one visitor from filling the key's quota. */
const nimbusRate = new Map();

function nimbusError(res, error, fallback) {
  const status = Number(error && error.status) || fallback;
  const message = String((error && error.message) || "The cloud computer request failed.");
  return json(res, status, { error: message });
}

async function serveNimbusSession(req, res) {
  if (req.method !== "POST") return json(res, 405, { error: "Use POST." });
  if (!rateOk(nimbusRate, req.socket.remoteAddress || "unknown", 6, 60000))
    return json(res, 429, { error: "That is a lot of cloud computers at once. Wait a minute and try again." });
  let body;
  try {
    body = await readJsonBody(req, 4000);
  } catch (error) {
    return json(res, 400, { error: String(error.message || "Invalid request.") });
  }
  try {
    const session = await createHyperbeamSession({
      startUrl: body.startUrl == null ? body.url : body.startUrl,
      host: req.headers.host,
    });
    return json(res, 201, session);
  } catch (error) {
    return nimbusError(res, error, 502);
  }
}

async function serveNimbusEnd(req, res, url) {
  if (req.method !== "DELETE" && req.method !== "POST") return json(res, 405, { error: "Use DELETE." });
  const sessionId = decodeURIComponent(url.pathname.slice("/api/nimbus/session/".length));
  try {
    const ended = await endHyperbeamSession({ sessionId, host: req.headers.host });
    return json(res, 200, { ok: true, sessionId: ended.sessionId });
  } catch (error) {
    return nimbusError(res, error, 502);
  }
}

export function createSlipstreamServer() {
  const publicOrigins = parsePublicOrigins(process.env.PUBLIC_ORIGINS || "");
  const wispUrls = parseWispUrls(process.env.WISP_URLS || process.env.WISP_URL || "");
  const wispUpstreamOptions = upstreamWispOptions(process.env);
  const server = http.createServer(async (req, res) => {
    try {
      const url = new URL(req.url, "http://localhost");
      res.setHeader("X-Content-Type-Options", "nosniff");
      res.setHeader("Referrer-Policy", "same-origin");
      if (url.pathname === "/healthz") {
        if (!["GET", "HEAD"].includes(req.method)) return json(res, 405, { error: "Use GET." });
        if (req.method === "HEAD") { res.writeHead(200, { "Cache-Control": "no-store" }); return res.end(); }
        return json(res, 200, { status: "ok", service: "slipstream" });
      }
      if (url.pathname === "/api/ai/models") {
        if (req.method !== "GET")
          return json(res, 405, { error: "Use GET." });
        if (
          !allowedOrigin(req.headers.origin, req.headers.host, publicOrigins)
        )
          return json(res, 403, { error: "Origin not allowed." });
        res.setHeader("Cache-Control", "no-store");
        const catalog = await availableModels();
        const models = catalog.models.filter((item) => item.supportsTools === true);
        return json(res, 200, {
          models,
          warnings: catalog.warnings,
          defaultModel: models[0] || null,
        });
      }
      if (url.pathname === "/api/ai/access") {
        if (req.method !== "GET")
          return json(res, 405, { error: "Use GET." });
        if (
          !allowedOrigin(req.headers.origin, req.headers.host, publicOrigins)
        )
          return json(res, 403, { error: "Origin not allowed." });
        const authorization = req.headers.authorization || "";
        const match = /^Bearer ([^\s]{1,8192})$/.exec(authorization);
        try {
          return json(
            res,
            200,
            await getAIAccountAccess(match?.[1] || ""),
          );
        } catch (error) {
          console.error("Could not verify the AI account allowance:", error);
          return json(res, 503, {
            error: "Could not verify account access. The standard daily allowance remains in effect.",
          });
        }
      }
      if (url.pathname === "/api/ai/detector/models") {
        if (req.method !== "GET") return json(res, 405, { error: "Use GET." });
        if (!allowedOrigin(req.headers.origin, req.headers.host, publicOrigins))
          return json(res, 403, { error: "Origin not allowed." });
        const catalog = await availableModels();
        return json(res, 200, { models: catalog.models, warnings: catalog.warnings });
      }
      if (url.pathname === "/api/ai/detect") {
        if (req.method !== "POST") return json(res, 405, { error: "Use POST." });
        if (!allowedOrigin(req.headers.origin, req.headers.host, publicOrigins))
          return json(res, 403, { error: "Origin not allowed." });
        const chunks = [];
        let size = 0;
        for await (const chunk of req) {
          size += chunk.length;
          if (size > 220000) return json(res, 413, { error: "The scan is too large." });
          chunks.push(chunk);
        }
        let body;
        try { body = JSON.parse(Buffer.concat(chunks).toString("utf8")); }
        catch { return json(res, 400, { error: "Invalid request." }); }
        const isUrl = typeof body.url === "string" && body.url.trim();
        const input = isUrl ? body.url.trim() : body.text;
        if (typeof input !== "string" || !input.trim())
          return json(res, 400, { error: "Enter text or a webpage URL." });
        if (input.length > (isUrl ? 2048 : 200000))
          return json(res, 413, { error: isUrl ? "The URL is too long." : "Text must be 200,000 characters or less." });
        const catalog = await availableModels();
        const requested = Array.isArray(body.models) ? body.models.slice(0, 8) : [];
        if (!requested.length) return json(res, 400, { error: "Select at least one connected AI model." });
        const unique = [];
        const seen = new Set();
        for (const selection of requested) {
          if (!selection || typeof selection.provider !== "string" || typeof selection.model !== "string") continue;
          const key = selection.provider + ":" + selection.model;
          if (!seen.has(key)) { seen.add(key); unique.push(selection); }
        }
        if (!unique.length) return json(res, 400, { error: "Choose valid AI models." });
        const content = isUrl
          ? "Assess the following public webpage URL for writing patterns that may indicate AI-generated text. If you cannot access its content, say so and return a low-confidence assessment rather than guessing. URL: " + input
          : input;
        const prompt = "You are an experimental writing-pattern assessor, not an authorship detector. A model cannot reliably prove whether a human or AI wrote text. Assess only observable linguistic patterns and be conservative. Return ONLY valid JSON with this schema: { \"score\": number from 0 to 1, \"verdict\": string, \"confidence\": \"low\"| \"medium\"| \"high\", \"reason\": short string }. 0 means patterns look more human-like; 1 means patterns look more AI-like. Do not infer authorship from topic, grammar, or polished writing alone. If content is unavailable or too short, use low confidence.\n\nCONTENT TO ASSESS:\n" + content;
        const providers = await Promise.all(unique.map(async (selection) => {
          const option = catalog.models.find(item => item.provider === selection.provider && item.id === selection.model);
          if (!option) return { provider: selection.provider, model: selection.model, name: selection.model, error: "This model is no longer in the connected model catalog." };
          const apiKey = selection.provider === "workers" ? process.env.CLOUDFLARE_API_TOKEN
            : selection.provider === "groq" ? process.env.GROQ_API_KEY
            : selection.provider === "openrouter" ? process.env.OPENROUTER_API_KEY
            : selection.provider === "requesty" ? process.env.REQUESTY_API_KEY
            : selection.provider === "cohere" ? process.env.COHERE_API_KEY
            : selection.provider === "llm7" ? process.env.LLM7_API_KEY
            : selection.provider === "kilo" ? process.env.KILO_API_KEY
            : (process.env.AI_GATEWAY_API_KEY || process.env.VERCEL_AI_GATEWAY_API_KEY);
          try {
            const result = await answer([{ role: "user", content: prompt }], apiKey, AbortSignal.timeout(30000),
              process.env.CLOUDFLARE_ACCOUNT_ID, undefined, undefined,
              { provider: selection.provider, model: selection.model }, catalog.models, process.env);
            const raw = String(result.content || "").replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/, "");
            const parsed = JSON.parse(raw.slice(raw.indexOf("{"), raw.lastIndexOf("}") + 1));
            const score = Number(parsed.score);
            if (!Number.isFinite(score)) throw new Error("Model returned an invalid score.");
            return { provider: selection.provider, model: selection.model, name: option.name || option.id,
              score: Math.max(0, Math.min(1, score)), verdict: String(parsed.verdict || ""),
              confidence: String(parsed.confidence || "low"), reason: String(parsed.reason || "").slice(0, 500) };
          } catch (error) {
            return { provider: selection.provider, model: selection.model, name: option.name || option.id,
              error: String(error.message || "Provider request failed.").slice(0, 300) };
          }
        }));
        const successful = providers.filter(item => Number.isFinite(item.score));
        if (!successful.length)
          return json(res, 502, { error: "None of the selected AI models returned a usable assessment.", providers });
        const score = successful.reduce((sum, item) => sum + item.score, 0) / successful.length;
        const rounded = Math.round(score * 1000) / 1000;
        const verdict = rounded >= 0.7 ? "Patterns strongly resemble common AI-generated writing"
          : rounded >= 0.4 ? "Mixed writing signals" : "Patterns lean more human-like";
        return json(res, 200, { score: rounded, ai_fraction: rounded, verdict, providers,
          successfulModels: successful.length, totalModels: unique.length,
          low_confidence: successful.length < 2 || successful.some(item => item.confidence === "low"),
          text: isUrl ? "" : input });
      }
      if (url.pathname === "/api/webhook/log") {
        if (req.method !== "POST") return json(res, 405, { error: "Use POST." });
        /* This endpoint forwards page-supplied text into the operator's Discord
           channel. Without a cap it is also an unauthenticated relay: anyone
           could post as many forged "new account" lines as they liked. */
        if (!rateOk(webhookRate, req.socket.remoteAddress || "unknown", 12, 60000))
          return json(res, 429, { error: "Too many log events. Slow down." });
        const chunks = [];
        let size = 0;
        for await (const chunk of req) {
          size += chunk.length;
          if (size > 10000) continue;
          chunks.push(chunk);
        }
        try {
          const body = JSON.parse(Buffer.concat(chunks).toString("utf8"));
          const webhookUrl = process.env.DISCORD_LOG_WEBHOOK_URL || "";
          const clientIp = req.headers["x-forwarded-for"] || req.socket.remoteAddress || "unknown";
          let messageContent = "";
          if (body.type === "chat") {
            messageContent = `💬 **[Chat Log]** \`${discordSafe(body.name, 40) || "User"}\` (ID: \`${discordSafe(body.userId, 40) || "guest"}\` | IP: \`${discordSafe(clientIp, 64)}\`):\n> ${discordSafe(body.text, 900)}`;
          } else if (body.type === "account") {
            messageContent = `👤 **[New Account Log]** New account registered with email: \`${discordSafe(body.email, 120) || "unknown"}\` (IP: \`${discordSafe(clientIp, 64)}\`)`;
          }
          if (messageContent && webhookUrl) {
            await fetch(webhookUrl, {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ content: messageContent }),
              signal: AbortSignal.timeout(5000),
            });
          }
        } catch (e) {
          console.warn("Webhook log forwarding failed:", e.message);
        }
        return json(res, 200, { ok: true });
      }
      if (url.pathname === "/api/ai") {
        if (req.method !== "POST")
          return json(res, 405, { error: "Use POST." });
        if (
          !allowedOrigin(req.headers.origin, req.headers.host, publicOrigins)
        )
          return json(res, 403, { error: "Origin not allowed." });
        const authorization = req.headers.authorization || "";
        const tokenMatch = /^Bearer ([^\s]{1,8192})$/.exec(authorization);
        if (!tokenMatch)
          return json(res, 401, { error: "Sign in to a Abyss account to use AI." });
        const supabaseUrl = process.env.SUPABASE_URL;
        const supabaseKey = process.env.SUPABASE_ANON_KEY;
        if (!supabaseUrl || !supabaseKey)
          return json(res, 503, { error: "Account verification is not configured." });
        let accountResponse;
        try {
          const accountBase = new URL(supabaseUrl);
          if (accountBase.protocol !== "https:" || accountBase.username || accountBase.password)
            throw new Error("Invalid account verification URL.");
          accountResponse = await fetch(new URL("/auth/v1/user", accountBase), {
            headers: {
              apikey: supabaseKey,
              Authorization: "Bearer " + tokenMatch[1],
            },
            signal: AbortSignal.timeout(5000),
          });
        } catch (error) {
          console.error("AI account verification failed:", error);
          return json(res, 503, { error: "Could not verify your account. Try again." });
        }
        if (!accountResponse.ok)
          return json(res, 401, { error: "Sign in to a Abyss account to use AI." });
        const ip = req.socket.remoteAddress,
          now = Date.now(),
          record = rates.get(ip);
        const rate =
          !record || now - record.start > 60000
            ? { start: now, count: 0 }
            : record;
        if (++rate.count > 10)
          return json(res, 429, {
            error: "Please wait a minute before trying again.",
          });
        rates.set(ip, rate);
        for (const [key, value] of rates)
          if (now - value.start > 60000) rates.delete(key);
        const chunks = [];
        let size = 0;
        for await (const chunk of req) {
          size += chunk.length;
          if (size > aiPolicy.maxRequestBytes)
            return json(res, 413, { error: "Message is too large." });
          chunks.push(chunk);
        }
        let messages, continuation, results, selection;
        try {
          const body = JSON.parse(Buffer.concat(chunks).toString("utf8"));
          continuation = body.continuation;
          results = body.results;
          selection = body.provider && body.model
            ? { provider: body.provider, model: body.model }
            : { provider: "workers", model: aiPolicy.model };
          messages = continuation ? [] : validateMessages(body.messages);
        } catch (error) {
          return json(res, error.message.includes("not configured") ? 503 : 400, {
            error: error.message,
          });
        }
        let catalog, provider;
        try {
          catalog = await availableModels();
          provider = resolveModel(selection, process.env, catalog.models);
        } catch (error) {
          return json(res, error.message.includes("not configured") ? 503 : 400, {
            error: error.message,
          });
        }
        try {
          return json(
            res,
            200,
            await answer(
              messages,
              provider.apiKey,
              AbortSignal.timeout(120000),
              process.env.CLOUDFLARE_ACCOUNT_ID,
              continuation,
              results,
              selection,
              catalog.models,
            ),
          );
        } catch (error) {
          return json(res, 502, {
            error:
              error.name === "TimeoutError"
                ? "The AI timed out. Please retry."
                : error.message,
          });
        }
      }
      const desktopsRoute = /^\/api\/desktops\/(environment|plan|apply)(?:\/([^/]+))?$/.exec(url.pathname);
      if (desktopsRoute) {
        const [, action, jobId] = desktopsRoute;
        if (!isDesktopsSandboxEnabled())
          return json(res, 503, {
            error: "Cloud apply is not configured yet. Add CSB_API_KEY to the server environment.",
          });
        try {
          // A signed-in visitor gets a sandbox of their own; everyone else
          // shares one throwaway demo machine.
          let desktopUser = null;
          try {
            desktopUser = await getVMUser(req);
          } catch {
            desktopUser = null;
          }
          const userKey = desktopUser ? `user-${desktopUser.id}` : "shared";

          if (action === "environment") {
            if (req.method !== "GET") return json(res, 405, { error: "Use GET." });
            return json(res, 200, await environmentPayload(userKey));
          }
          if (action === "apply" && jobId) {
            if (req.method !== "GET") return json(res, 405, { error: "Use GET." });
            const job = getJob(jobId, userKey);
            if (!job) return json(res, 404, { error: "That apply job is no longer available." });
            return json(res, 200, job);
          }
          if (req.method !== "POST") return json(res, 405, { error: "Use POST." });
          const body = await readJsonBody(req);
          const selection = {
            selected: Array.isArray(body.selected)
              ? body.selected.filter((id) => typeof id === "string").slice(0, 40)
              : [],
            shell: typeof body.shell === "string" ? body.shell : "",
            defaultLogin: typeof body.defaultLogin === "string" ? body.defaultLogin : null,
          };
          if (action === "plan") {
            const env = await inspectEnvironment(userKey);
            const plan = buildPlan(selection, env);
            return json(res, 200, {
              steps: plan.steps.map(({ commands, ...step }) => ({ ...step, cmds: commands })),
              notes: plan.notes,
              system: plan.system,
            });
          }
          const started = await startApply({ userKey, selection });
          return json(res, 202, { jobId: started.id });
        } catch (error) {
          const status = Number(error.status) || 502;
          return json(res, status, { error: String(error.message || "The cloud sandbox failed.") });
        }
      }
      if (url.pathname === "/api/vms" || url.pathname.startsWith("/api/vms/")) {
        const segments = url.pathname.split("/").filter(Boolean); // api, vms, resource, action
        const resource = segments[2];
        const action = segments[3];
        try {
          const vmUser = await getVMUser(req);
          const vmUserId = vmUser ? vmUser.id : undefined;
          if (!resource) {
            if (req.method !== "GET") return json(res, 405, { error: "Use GET." });
            return json(res, 200, { vms: await getVMList(vmUserId) });
          }
          if (resource === "bulk-create") {
            if (req.method !== "POST") return json(res, 405, { error: "Use POST." });
            const body = await readJsonBody(req);
            return json(res, 201, {
              vms: await bulkCreateVMs({
                count: body.count,
                templateId: body.templateId,
                prefix: body.prefix,
                provider: body.provider,
                userId: vmUserId,
              }),
            });
          }
          if (resource === "bulk-delete") {
            if (req.method !== "POST") return json(res, 405, { error: "Use POST." });
            const body = await readJsonBody(req);
            const ids = Array.isArray(body.ids)
              ? body.ids.filter((id) => typeof id === "string" && id)
              : [];
            return json(res, 200, await bulkDeleteVMs(ids, vmUserId));
          }
          if (resource === "desktop") {
            if (req.method !== "GET") return json(res, 405, { error: "Use GET." });
            return json(res, 200, await ensureDesktopVM(vmUserId));
          }
          const vmId = decodeURIComponent(resource);
          if (action) {
            if (req.method !== "POST") return json(res, 405, { error: "Use POST." });
            if (!["start", "stop", "restart"].includes(action))
              return json(res, 404, { error: "Unknown VM action." });
            if (action === "restart") {
              const vm = await updateVMStatus(vmId, "Restarting", vmUserId);
              // Local simulated VMs auto-transition back to Running; provider-managed VMs handle restart state themselves.
              if ((vm.provider || "local") === "local") {
                setTimeout(() => updateVMStatus(vmId, "Running", vmUserId).catch(() => {}), 1500);
              }
              return json(res, 200, { vm });
            }
            return json(res, 200, {
              vm: await updateVMStatus(vmId, action === "stop" ? "Stopped" : "Running", vmUserId),
            });
          }
          if (req.method !== "DELETE") return json(res, 405, { error: "Use DELETE." });
          return json(res, 200, await deleteVM(vmId, vmUserId));
        } catch (error) {
          if (error.status === 401) return json(res, 401, { error: error.message || "Unauthorized." });
          const missing = /not found/i.test(String(error.message));
          return json(res, missing ? 404 : 400, {
            error: String(error.message || "VM request failed."),
          });
        }
      }
      if (url.pathname === "/api/nimbus" || url.pathname === "/api/nimbus/session" || url.pathname.startsWith("/api/nimbus/session/")) {
        if (!allowedOrigin(req.headers.origin, req.headers.host, publicOrigins))
          return json(res, 403, { error: "Origin not allowed." });
        if (url.pathname === "/api/nimbus") {
          if (req.method !== "GET") return json(res, 405, { error: "Use GET." });
          return json(res, 200, hyperbeamStatus(req.headers.host));
        }
        if (url.pathname === "/api/nimbus/session") return await serveNimbusSession(req, res);
        return await serveNimbusEnd(req, res, url);
      }
      if (url.pathname === '/api/roblox/games') return await serveRobloxCatalog(req, res);
      if (url.pathname === '/api/roblox/search') return await serveRobloxSearch(req, res, url);
      if (url.pathname === '/api/roblox/session') return await serveRobloxSession(req, res);
      if (url.pathname === '/api/roblox/launch') return await serveRobloxLaunch(req, res, url);
      if (url.pathname === '/api/roblox/redeem-ticket') return serveRobloxRedeemTicket(req, res, url);
      if (url.pathname === '/roblox/webport' || url.pathname === '/roblox/webport/')
        return await serveRobloxWebportPage(req, res);
      if (
        url.pathname.startsWith('/roblox/webport/engine/') &&
        !ROBLOX_ENGINE_LOCAL.has(url.pathname.slice('/roblox/webport/engine/'.length))
      )
        return await serveRobloxEngine(req, res, url);
      if (url.pathname === '/api/app-proxy' || url.pathname.startsWith('/api/app-proxy/'))
        return await serveAppProxy(req, res, url);
      if (url.pathname === '/api/proxykit/proxy' || url.pathname.startsWith('/api/proxykit/proxy/'))
        return await serveProxyKitProxy(req, res, url);
      if (url.pathname === '/game-proxy') return await serveGameProxy(req, res, url);
      if (url.pathname.startsWith('/game-assets/')) return await serveGameAssets(req, res, url);
      const rubiksMatch = /^\/api\/(gamesapi|moviesapi|musicapi)(?=\/|$)/.exec(url.pathname);
      if (rubiksMatch) return await serveRubiksApi(req, res, url, rubiksMatch[1]);
      if (url.pathname === "/api/rawg" || url.pathname.startsWith("/api/rawg/"))
        return await serveRawg(req, res, url);
      const publicGameMatch = /^\/api\/(freetogame|gamerpower|cheapshark)(?=\/|$)/.exec(url.pathname);
      if (publicGameMatch) return await servePublicGameApi(req, res, url, publicGameMatch[1]);
      if (!["GET", "HEAD"].includes(req.method))
        return json(res, 405, { error: "Method not allowed." });
      const pathname = decodeURIComponent(url.pathname);
      let base = root,
        relative = pathname === "/" ? "index.html" : pathname.slice(1);
      if (pathname === "/uv/uv.config.js") relative = "uv.config.js";
      else
        for (const [prefix, directory] of Object.entries(routes))
          if (pathname.startsWith(prefix)) {
            base = directory;
            relative = pathname.slice(prefix.length);
            break;
          }
      if (
        base === root &&
        !(
          pathname === "/uv/uv.config.js" ||
          /^(index\.html|ide\.html|win32\.html|ai-share\.html|sw\.js|vm-desktop\.html|google[a-z0-9]+\.html)$/.test(relative) ||
          /^(proxy-v2|proxy-sherpa|sherpa|account|ai|browser|chat|cloak|desktops-page|games|ide|media|os|roblox|runtimes|shared|store|vm|img|game-pictures|apps|links|terminal|win32|boxedwine)\//.test(relative)
        )
      )
        return json(res, 404, { error: "Not found." });
      if (
        relative
          .split("/")
          .some((part) => part.startsWith(".") || part === "..")
      )
        return json(res, 404, { error: "Not found." });
      const file = resolve(base, relative);
      if (!file.startsWith(base + sep))
        return json(res, 404, { error: "Not found." });
      const info = await stat(file);
      if (!info.isFile()) return json(res, 404, { error: "Not found." });
      // v86 reads its disk images through `Range: bytes=...` requests and
      // aborts any read answered with 200 plus the whole file. Honouring ranges
      // is what lets the in-browser Linux start on the sectors it needs instead
      // of waiting for the entire ~51 MB ISO to download before booting.
      let start = 0;
      let end = Math.max(info.size - 1, 0);
      let partial = false;
      const rangeHeader = req.headers.range;
      if (rangeHeader) {
        const parsed = parseByteRange(rangeHeader, info.size);
        if (parsed === null) {
          res.setHeader("Content-Range", `bytes */${info.size}`);
          return json(res, 416, { error: "Requested range not satisfiable." });
        }
        if (parsed) {
          start = parsed.start;
          end = parsed.end;
          partial = true;
        }
      }
      res.setHeader(
        "Content-Type",
        mime[extname(file)] || "application/octet-stream",
      );
      res.setHeader("Accept-Ranges", "bytes");
      // WebContainers (ide.html) need SharedArrayBuffer, which only exists on a
      // cross-origin isolated document. Only that page gets the headers so the
      // rest of the site can keep loading third-party embeds and fonts.
      // The Roblox client is isolated the same way, and its engine boots its
      // glue as a worker script: Chrome refuses a worker whose response does
      // not send the COEP header, which surfaced as "Roblox encountered a
      // problem. Check the console and reload." This mirrors the
      // /roblox/webport/* block in static/_headers for the Pages build.
      if (relative === "ide.html" || relative.startsWith("roblox/webport/")) {
        res.setHeader("Cross-Origin-Opener-Policy", "same-origin");
        res.setHeader("Cross-Origin-Embedder-Policy", "require-corp");
        res.setHeader("Cross-Origin-Resource-Policy", "same-origin");
      }
      // The emulator payload under /vm/ is large (the disk image alone is
      // ~51 MB) and effectively immutable, so browsers may keep it instead of
      // re-downloading it on every visit. Other files stay uncached.
      res.setHeader(
        "Cache-Control",
        relative.startsWith("roblox/webport/")
          ? // The service worker is the one file that must never be cached, or a
            // stale copy keeps relaying with old rules for a day. The rest of
            // the client shell is small and updated rarely.
            relative === "roblox/webport/sw.js"
            ? "no-store"
            : "public, max-age=3600"
          : relative.startsWith("vm/") || relative.startsWith("win32/")
            ? "public, max-age=86400"
            : "no-store",
      );
      if (partial) {
        res.statusCode = 206;
        res.setHeader("Content-Range", `bytes ${start}-${end}/${info.size}`);
        res.setHeader("Content-Length", end - start + 1);
      } else {
        res.setHeader("Content-Length", info.size);
      }
      if (pathname === "/sw.js") res.setHeader("Service-Worker-Allowed", "/");
      if (req.method === "HEAD") return res.end();
      if (!info.size) return res.end();
      createReadStream(file, { start, end }).pipe(res);
    } catch {
      if (!res.headersSent) json(res, 404, { error: "Not found." });
      else res.end();
    }
  });
  server.on("upgrade", (req, socket, head) => {
    try {
      if (handleVMWebSocketUpgrade(req, socket, head)) return;
      if (handleMultiplayerWebSocketUpgrade(req, socket, head)) return;
      if (
        ["/wisp", "/wisp/"].includes(new URL(req.url, "http://localhost").pathname)
      )
      {
        // Normalise first: a Vercel/rewrite adapter may hand us "/api/wisp",
        // and the Wisp server only accepts the trailing-slash path.
        req.url = "/wisp/";
        // Cross-site WebSocket hijacking guard. A browser always sends Origin
        // for a Wisp upgrade, so only the page's own origin (or a configured
        // public origin) may open a tunnel through this relay.
        if (
          !allowedOrigin(req.headers.origin, req.headers.host, publicOrigins)
        ) {
          socket.destroy();
          return;
        }
        console.log('[WispServer DPI Shield] Incoming Wisp WebSocket upgrade cloaked and routed securely.');
        // Ultra-low-latency socket tuning for cloud-gaming media/control traffic.
        // Disables Nagle buffering so WebRTC signalling and input frames are
        // forwarded immediately instead of being coalesced/delayed.
        if (typeof socket.setNoDelay === "function") socket.setNoDelay(true);
        if (typeof socket.setKeepAlive === "function") socket.setKeepAlive(true, 30000);
        // Never invent Sec-WebSocket-Protocol here: the wisp server echoes the
        // first requested protocol back, and a value the client did not offer
        // makes browsers and `ws` abort the handshake. Clients that support
        // wisp v2 send `wisp-v2` themselves, which is what selects the version.
        wisp.routeRequest(req, socket, head, wispUpstreamOptions);
      }
      else socket.destroy();
    } catch (e) {
      console.error('[WispServer DPI Shield Error]', e.message);
      socket.destroy();
    }
  });
  return server;
}
export const createAbyssCCServer = createSlipstreamServer;
const server = createSlipstreamServer();
export default server;

/* Only bind a port when this file is the process entry point. Importing it
   (tests, vercel-server.mjs, serverless functions) must not listen on 8080 or
   leave a Docker reaper timer running in that process. */
const isEntryPoint =
  Boolean(process.argv[1]) &&
  import.meta.url === pathToFileURL(resolve(process.argv[1])).href;
if (isEntryPoint) {
  /* Housekeeping for the per-user Docker containers on the remote XCloud VMs.
     Without this, containers from finished sessions accumulate on each engine
     until the per-VM capacity is exhausted. */
  const reapTimer = setInterval(() => {
    reapOrphanDockerVMs().catch((error) => {
      console.error("Docker reaper failed:", error.message);
    });
  }, 5 * 60 * 1000);
  reapTimer.unref?.();

  server.listen(
    Number(process.env.PORT) || 8080,
    "0.0.0.0",
    () =>
      console.log(
        "Abyss server listening on port " + (process.env.PORT || 8080),
      ),
  );
}
