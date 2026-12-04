/* Roblox section API for Cloudflare Pages.

   The Node server (src/server.mjs) answers /api/roblox/games, /search,
   /session and /launch. Pages serves the same static site, so without this
   file those paths fell through to index.html and the Roblox view showed
   "Unexpected token '<'" instead of experiences. This handler keeps the same
   JSON contract, and only the read-only routes: the visitor's cookie vault and
   the one-time launch tickets stay on the Node host, because they need
   process memory and AES-GCM sealing.

   Configuration comes from the Pages environment:
     ROBLOX_USER_ID, ROBLOX_API_KEY (or ROBLOX_API_KEY_ACCOUNT),
     ROBLOX_WEBPORT_URL, ROBLOX_WEBPORT_MODE, ROBLOX_WISP_URL
   ROBLOX_WEBPORT_URL unset falls back to the webblox deployment this
   repository ships with, and the launch page then relays through that
   deployment's /wisp/ because Pages cannot hold a WebSocket itself.
*/

import {
  DEFAULT_WEBPORT_URL,
  listOwnerExperiences,
  readRobloxConfig,
  searchExperiences,
  webportWispUrl,
} from "../../../src/roblox-cloud.mjs";

const ROUTES = new Set([
  "/api/roblox/games",
  "/api/roblox/search",
  "/api/roblox/session",
  "/api/roblox/launch",
]);

const searchRates = new Map();
const SEARCH_LIMIT = 20;
const SEARCH_WINDOW_MS = 60_000;

function json(data, status = 200, extra = {}) {
  return Response.json(data, {
    status,
    headers: { "Cache-Control": "no-store", ...extra },
  });
}

/* Same shape the Node server reports, minus hasSession: there is no cookie
   vault on this host, and the webblox client signs in on its own page. */
function webportInfo(env) {
  const raw = String(env.ROBLOX_WEBPORT_URL || DEFAULT_WEBPORT_URL)
    .trim()
    .replace(/\/+$/, "");
  if (!/^https?:\/\/[^\s/]+/.test(raw)) return null;
  const mode =
    String(env.ROBLOX_WEBPORT_MODE || "").trim().toLowerCase() === "classic"
      ? "classic"
      : "webblox";
  return { url: raw, mode, hasSession: false };
}

/* The client shipped with the site is the launch target, so the address bar
   stays on this domain. The Wisp server is the page's only network dependency:
   without one the client boots but every Roblox request fails, so an unset
   ROBLOX_WISP_URL relays through the webport deployment's own /wisp/. */
function launchPath(env, placeId) {
  const params = new URLSearchParams({ placeId: String(placeId) });
  const wisp = String(env.ROBLOX_WISP_URL || "").trim();
  params.set(
    "wisp",
    /^wss?:\/\/[^\s]+$/i.test(wisp) ? wisp : webportWispUrl(webportInfo(env).url),
  );
  return "/roblox/webport/?" + params.toString();
}

function rateLimited(request) {
  const now = Date.now();
  const ip = request.headers.get("CF-Connecting-IP") || "unknown";
  const record = searchRates.get(ip);
  const window = !record || now - record.start > SEARCH_WINDOW_MS
    ? { start: now, count: 0 }
    : record;
  window.count += 1;
  searchRates.set(ip, window);
  for (const [key, value] of searchRates)
    if (now - value.start > SEARCH_WINDOW_MS) searchRates.delete(key);
  return window.count > SEARCH_LIMIT;
}

async function handleRequest({ request, env }) {
  const url = new URL(request.url);
  const path = url.pathname;

  if (!ROUTES.has(path)) return json({ error: "Not found." }, 404);

  // Every route is same-origin only: nothing here is a public API.
  const origin = request.headers.get("Origin");
  if (origin && origin !== url.origin) {
    return json({ error: "Origin not allowed." }, 403);
  }

  if (path === "/api/roblox/games") {
    if (request.method !== "GET") return json({ error: "Use GET." }, 405);
    try {
      return json({
        ...(await listOwnerExperiences(readRobloxConfig(env))),
        webport: webportInfo(env),
      });
    } catch (error) {
      return json(
        { error: String(error.message || "Could not reach Roblox.") },
        error.status === 404 ? 404 : 502,
      );
    }
  }

  if (path === "/api/roblox/search") {
    if (request.method !== "GET") return json({ error: "Use GET." }, 405);
    if (rateLimited(request)) {
      return json({ error: "Too many searches. Wait a minute." }, 429);
    }
    try {
      return json({
        ...(await searchExperiences(url.searchParams.get("q") || "")),
        webport: webportInfo(env),
      });
    } catch (error) {
      return json(
        { error: String(error.message || "Could not search Roblox.") },
        error.status === 400 ? 400 : 502,
      );
    }
  }

  if (path === "/api/roblox/launch") {
    if (request.method !== "GET") return json({ error: "Use GET." }, 405);
    const webport = webportInfo(env);
    if (!webport) {
      return json({ error: "The Roblox webport is not configured." }, 503);
    }
    const placeId = String(url.searchParams.get("id") || "").trim();
    if (!/^\d{1,20}$/.test(placeId) || !Number.isSafeInteger(Number(placeId))) {
      return json({ error: "A numeric Roblox place id is required." }, 400);
    }
    return new Response(null, {
      status: 302,
      headers: {
        Location: launchPath(env, placeId),
        "Cache-Control": "no-store",
        "Referrer-Policy": "no-referrer",
      },
    });
  }

  // /api/roblox/session: the sealed-cookie vault is Node-only. Delete still
  // answers so the browser's own sign-out and purge flows finish quietly.
  if (request.method === "DELETE") return json({ connected: false });
  if (request.method !== "POST") return json({ error: "Use POST or DELETE." }, 405);
  return json(
    {
      error:
        "This deployment cannot store a Roblox cookie. Open Play in browser and sign in there instead.",
    },
    501,
  );
}

export function onRequest(context) {
  return handleRequest(context).catch((error) =>
    json({ error: String(error && error.message || "Roblox is unavailable.") }, 502),
  );
}
