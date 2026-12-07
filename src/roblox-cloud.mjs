/* Roblox experiences for one account, for the Games portal.

   Roblox has no embeddable player, so the portal can only list an account's
   public experiences and link out to the official experience page. Ids come
   from Roblox's public games endpoint because Open Cloud has no "list
   universes" call; the API key is used only to read fields the public listing
   does not expose, such as the authoritative visibility. No Roblox credentials
   are stored or proxied, and visitors always play as themselves. */

const PUBLIC_GAMES = "https://games.roblox.com/v2/users";
const CLOUD_UNIVERSE = "https://apis.roblox.com/cloud/v2/universes";
const PLACE_ICONS = "https://thumbnails.roblox.com/v1/places/gameicons";
const SEARCH = "https://apis.roblox.com/search-api/omni-search";
const PAGE_SIZE = 50;
const MAX_PAGES = 2;
const CLOUD_CONCURRENCY = 6;
const REQUEST_TIMEOUT_MS = 8000;
const CACHE_TTL_MS = 5 * 60 * 1000;

const cache = new Map();

/* The webblox deployment this repository targets. Both hosts (the Node server
   and Cloudflare Pages) fall back to it when the deployment does not set
   ROBLOX_WEBPORT_URL, so a Pages build with no dashboard variables still loads
   the engine and offers Play in browser instead of answering 503 and leaving
   only the experience cards on screen. */
export const DEFAULT_WEBPORT_URL = "https://khan-academy-v8py.onrender.com";

/* ROBLOX_WEBPORT_URL comes from operator input, and dashboard values often
   arrive as a bare host, wrapped in quotes, or with a trailing slash. Treat
   those as the same origin instead of switching Roblox off, and fall back to
   the deployment this repository ships with when the value cannot name an
   http(s) origin at all. */
export function webportUrl(value) {
  let raw = String(value ?? "")
    .trim()
    .replace(/^[\s"']+|[\s"']+$/g, "");
  if (raw && !/^[a-z][a-z0-9+.-]*:\/\//i.test(raw)) raw = "https://" + raw;
  let parsed;
  try {
    parsed = new URL(/^https?:\/\//i.test(raw) ? raw : DEFAULT_WEBPORT_URL);
  } catch {
    parsed = new URL(DEFAULT_WEBPORT_URL);
  }
  return (parsed.origin + parsed.pathname).replace(/\/+$/, "");
}

/* The engine tunnels every Roblox request through a Wisp server. A host that
   cannot hold a WebSocket (Pages) has to relay through the webport's own
   /wisp/; the Node server keeps preferring its own /wisp/ unless the deployment
   sets ROBLOX_WISP_URL. */
export function webportWispUrl(origin) {
  const url = new URL(origin);
  return `${url.protocol === "https:" ? "wss" : "ws"}://${url.host}/wisp/`;
}

export function readRobloxConfig(env = process.env) {
  const userId = String(env.ROBLOX_USER_ID ?? "").trim();
  return {
    userId: /^\d+$/.test(userId) ? userId : "",
    // ROBLOX_API_KEY_ACCOUNT is the name used for a key that belongs to the
    // account whose experiences are listed; both hold the same Open Cloud key.
    apiKey: String(env.ROBLOX_API_KEY ?? "").trim() || String(env.ROBLOX_API_KEY_ACCOUNT ?? "").trim(),
  };
}

export function experienceUrl(placeId) {
  return "https://www.roblox.com/games/" + placeId;
}

function clean(text, max = 280) {
  const flat = String(text ?? "")
    .replace(/<[^>]*>/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  if (!flat) return "";
  return flat.length > max ? flat.slice(0, max - 1).trimEnd() + "…" : flat;
}

async function getJson(url, headers = {}) {
  const response = await fetch(url, {
    headers,
    signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
  });
  const body = await response.json().catch(() => null);
  return { status: response.status, body };
}

async function listPublicGames(userId) {
  const games = [];
  let cursor = "";
  for (let page = 0; page < MAX_PAGES; page += 1) {
    const url =
      PUBLIC_GAMES +
      "/" +
      encodeURIComponent(userId) +
      "/games?accessFilter=Public&limit=" +
      PAGE_SIZE +
      "&sortOrder=Desc" +
      (cursor ? "&cursor=" + encodeURIComponent(cursor) : "");
    const { status, body } = await getJson(url);
    if (status !== 200 || !body) {
      const error = new Error(
        status === 404
          ? "That Roblox account was not found."
          : "Roblox's public game list is unavailable right now.",
      );
      error.status = status === 404 ? 404 : 502;
      throw error;
    }
    for (const entry of body.data || []) {
      if (!entry || !entry.id) continue;
      games.push({
        universeId: String(entry.id),
        placeId: entry.rootPlace && entry.rootPlace.id ? String(entry.rootPlace.id) : "",
        name: entry.name || "Untitled experience",
        description: clean(entry.description),
        created: entry.created || null,
        updated: entry.updated || null,
        visits: Number(entry.placeVisits) || 0,
        playing: Number(entry.playing) || 0,
      });
    }
    cursor = body.nextPageCursor || "";
    if (!cursor) break;
  }
  return games;
}

async function readUniverse(universeId, apiKey) {
  const { status, body } = await getJson(CLOUD_UNIVERSE + "/" + universeId, {
    "x-api-key": apiKey,
  });
  if (status !== 200 || !body) return { status, universe: null };
  return { status, universe: body };
}

/* Open Cloud is authoritative for visibility but costs one request per
   experience. Stop at the first authorization failure so a key without
   `universe:read` cannot turn into a burst of rejected calls. */
async function enrichWithCloud(games, apiKey) {
  let denied = false;
  let index = 0;
  async function worker() {
    while (!denied && index < games.length) {
      const game = games[index];
      index += 1;
      const { status, universe } = await readUniverse(game.universeId, apiKey);
      if (status === 401 || status === 403) {
        denied = true;
        return;
      }
      if (!universe) continue;
      game.visibility = universe.visibility || null;
      game.ageRating = universe.ageRating || null;
      game.voiceChatEnabled = Boolean(universe.voiceChatEnabled);
      if (universe.updateTime) game.updated = universe.updateTime;
      if (!game.placeId && universe.rootPlace) {
        const match = /places\/(\d+)$/.exec(String(universe.rootPlace));
        if (match) game.placeId = match[1];
      }
    }
  }
  await Promise.all(
    Array.from({ length: Math.min(CLOUD_CONCURRENCY, games.length) }, worker),
  );
  return denied ? "denied" : "ok";
}

async function attachThumbnails(games) {
  const placeIds = games.map((game) => game.placeId).filter(Boolean);
  if (!placeIds.length) return;
  const url =
    PLACE_ICONS +
    "?placeIds=" +
    placeIds.join(",") +
    "&size=512x512&format=Png&isCircular=false";
  const { status, body } = await getJson(url).catch(() => ({ status: 0, body: null }));
  if (status !== 200 || !body) return;
  const icons = new Map();
  for (const icon of body.data || []) {
    if (icon && icon.imageUrl) icons.set(String(icon.targetId), icon.imageUrl);
  }
  for (const game of games) {
    game.thumbnail = icons.get(game.placeId) || null;
    if (!game.url) game.url = game.placeId ? experienceUrl(game.placeId) : null;
  }
}

/**
 * Lists the public experiences owned by one Roblox account.
 * Resolves to `{ configured, games, cloud, warning }`; a missing user id is
 * reported as `configured: false` rather than thrown, so the view can explain
 * the setup step instead of showing an error.
 */
export async function listOwnerExperiences(config = readRobloxConfig()) {
  if (!config.userId) {
    return {
      configured: false,
      games: [],
      cloud: "unconfigured",
      warning: "Set ROBLOX_USER_ID to your Roblox user id to list your experiences.",
    };
  }
  const cached = cache.get(config.userId);
  if (cached && cached.expires > Date.now()) return cached.value;

  const games = await listPublicGames(config.userId);
  const cloud = config.apiKey ? await enrichWithCloud(games, config.apiKey) : "unconfigured";
  await attachThumbnails(games);
  games.sort((a, b) => String(b.updated || "").localeCompare(String(a.updated || "")));

  const warning =
    cloud === "denied"
      ? "The Roblox API key cannot read these universes. Give it the universe:read scope, or remove any experience restriction on it."
      : cloud === "unconfigured"
        ? "ROBLOX_API_KEY is not set, so visibility is reported from Roblox's public listing."
        : null;

  const value = {
    configured: true,
    userId: config.userId,
    games,
    cloud,
    warning,
    fetchedAt: new Date().toISOString(),
  };
  cache.set(config.userId, { expires: Date.now() + CACHE_TTL_MS, value });
  return value;
}

/* Roblox publishes no official catalog-search API; this is the endpoint its own
   site search uses, so it can change without notice. Failure is reported, never
   cached, and nothing about the request is stored. */
export async function searchExperiences(query, options = {}) {
  const text = String(query ?? "").trim();
  if (text.length < 2) {
    const error = new Error("Type at least two characters to search Roblox.");
    error.status = 400;
    throw error;
  }
  const limit = Math.min(Math.max(Number(options.limit) || 24, 1), 40);
  const url =
    SEARCH +
    "?searchQuery=" +
    encodeURIComponent(text.slice(0, 64)) +
    "&pageToken=&sessionId=" +
    Math.random().toString(36).slice(2) +
    "&pageType=all";
  const { status, body } = await getJson(url).catch(() => ({ status: 0, body: null }));
  if (status !== 200 || !body) {
    const error = new Error("Roblox search is unavailable right now.");
    error.status = 502;
    throw error;
  }
  const seen = new Set();
  const games = [];
  for (const group of body.searchResults || []) {
    for (const entry of group.contents || []) {
      if (!entry || entry.contentType !== "Game" || !entry.universeId) continue;
      const universeId = String(entry.universeId);
      if (seen.has(universeId)) continue;
      seen.add(universeId);
      const up = Number(entry.totalUpVotes) || 0;
      const down = Number(entry.totalDownVotes) || 0;
      games.push({
        universeId,
        placeId: entry.rootPlaceId ? String(entry.rootPlaceId) : "",
        name: entry.name || "Untitled experience",
        description: clean(entry.description),
        playing: Number(entry.playerCount) || 0,
        rating: up + down > 0 ? Math.round((up / (up + down)) * 100) : null,
        creator: entry.creatorName || "",
        ageRating: entry.ageRecommendationDisplayName || null,
        url: entry.canonicalUrlPath
          ? "https://www.roblox.com" + entry.canonicalUrlPath.split("?")[0]
          : entry.rootPlaceId
            ? experienceUrl(entry.rootPlaceId)
            : null,
      });
      if (games.length >= limit) break;
    }
    if (games.length >= limit) break;
  }
  await attachThumbnails(games);
  return { query: text, games, fetchedAt: new Date().toISOString() };
}

export function clearRobloxCache() {
  cache.clear();
}
