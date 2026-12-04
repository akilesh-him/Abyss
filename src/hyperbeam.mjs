/* Hyperbeam cloud computers for the Nimbus app.
 *
 * Nimbus used to stream games through a self-hosted sorastream account, which
 * needed a phone-verified provider account before it would hand out playback.
 * Hyperbeam replaces that: the server starts a cloud computer with the game URL
 * and the browser embeds the returned session URL.
 *
 * The API key never reaches the browser. Two keys are supported so local work
 * does not spend live credits: HYPERBEAM_API_KEY_TEST is used for requests that
 * arrive on localhost, HYPERBEAM_API_KEY_LIVE for the deployed site. Setting
 * HYPERBEAM_MODE=test|live forces one of them.
 */

const ENGINE_BASE = "https://engine.hyperbeam.com/v0";

/* Where a session starts when the caller does not pick a URL. */
export const DEFAULT_START_URL = "https://poki.com/";

/* Hard ceilings so a forgotten session cannot bill forever. */
const TIMEOUTS = { offline: 120, inactive: 900, absolute: 3600 };

function failure(status, message) {
  return Object.assign(new Error(message), { status });
}

function stripPort(host) {
  const value = String(host || "").trim().toLowerCase();
  if (value.startsWith("[")) return value.slice(1, value.indexOf("]") === -1 ? undefined : value.indexOf("]"));
  return value.replace(/:\d+$/, "");
}

export function isLocalHost(host) {
  const name = stripPort(host);
  return (
    !name ||
    name === "localhost" ||
    name === "127.0.0.1" ||
    name === "0.0.0.0" ||
    name === "::1" ||
    name.endsWith(".localhost") ||
    name.endsWith(".local")
  );
}

/* "test" or "live": local requests default to the test key, everything else to
   the live one. HYPERBEAM_MODE overrides both. */
export function hyperbeamMode(host, env = process.env) {
  const forced = String(env.HYPERBEAM_MODE || "").trim().toLowerCase();
  if (forced === "test" || forced === "live") return forced;
  return isLocalHost(host) ? "test" : "live";
}

export function hyperbeamKey(mode, env = process.env) {
  const name = mode === "test" ? "HYPERBEAM_API_KEY_TEST" : "HYPERBEAM_API_KEY_LIVE";
  return String(env[name] || "").trim();
}

export function hyperbeamStatus(host, env = process.env) {
  const mode = hyperbeamMode(host, env);
  return { configured: Boolean(hyperbeamKey(mode, env)), mode };
}

function isPrivateHost(hostname) {
  const host = stripPort(hostname);
  if (!host) return true;
  if (host === "localhost" || host.endsWith(".localhost") || host.endsWith(".local") || host.endsWith(".internal"))
    return true;
  const v4 = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(host);
  if (v4) {
    const [a, b] = v4.slice(1).map(Number);
    if (a === 0 || a === 10 || a === 127 || a >= 224) return true;
    if (a === 169 && b === 254) return true;
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 192 && (b === 168 || b === 0)) return true;
    if (a === 100 && b >= 64 && b <= 127) return true;
    return false;
  }
  return host === "::1" || host.startsWith("fc") || host.startsWith("fd") || host.startsWith("fe80");
}

/* Accepts "poki.com", "https://poki.com/", and rejects anything the cloud
   computer should not be pointed at (other schemes, credentials, local hosts). */
export function normalizeStartUrl(value) {
  const raw = String(value == null ? "" : value).trim();
  if (!raw) return DEFAULT_START_URL;
  if (raw.length > 2048) throw failure(400, "That address is too long.");
  const withScheme = /^[a-z][a-z0-9+.-]*:/i.test(raw) ? raw : "https://" + raw;
  let url;
  try {
    url = new URL(withScheme);
  } catch {
    throw failure(400, "That does not look like a web address.");
  }
  if (url.protocol !== "https:" && url.protocol !== "http:")
    throw failure(400, "Only http and https addresses can be opened in a cloud computer.");
  if (url.username || url.password)
    throw failure(400, "Remove the credentials from that address.");
  if (isPrivateHost(url.hostname))
    throw failure(400, "That address points at a private network, which is not allowed.");
  return url.href;
}

function embedUrl(raw) {
  const value = String(raw || "").trim();
  if (!value) throw failure(502, "Hyperbeam did not return a session address.");
  return /^https?:\/\//i.test(value) ? value : "https://" + value;
}

async function engineRequest(pathname, key, options = {}) {
  let response;
  try {
    response = await fetch(ENGINE_BASE + pathname, {
      method: options.method || "GET",
      headers: {
        Authorization: "Bearer " + key,
        "Content-Type": "application/json",
        Accept: "application/json",
      },
      body: options.body == null ? undefined : JSON.stringify(options.body),
      signal: AbortSignal.timeout(25000),
    });
  } catch {
    throw failure(504, "Hyperbeam could not be reached. Try again in a moment.");
  }
  const text = await response.text();
  let payload = {};
  try {
    payload = text ? JSON.parse(text) : {};
  } catch {
    payload = {};
  }
  if (!response.ok) {
    const mode = options.mode || "live";
    const detail = String(payload.message || payload.error || "").slice(0, 160);
    if (response.status === 401 || response.status === 403)
      throw failure(502, "Hyperbeam rejected the " + mode + " API key. Check HYPERBEAM_API_KEY_" + mode.toUpperCase() + ".");
    if (response.status === 402 || response.status === 429)
      throw failure(503, "Hyperbeam is out of capacity for this key right now. Try again later.");
    throw failure(502, "Hyperbeam refused the session" + (detail ? ": " + detail : "."));
  }
  return payload;
}

export async function createHyperbeamSession({ startUrl, host, env = process.env } = {}) {
  const mode = hyperbeamMode(host, env);
  const key = hyperbeamKey(mode, env);
  if (!key) {
    const name = mode === "test" ? "HYPERBEAM_API_KEY_TEST" : "HYPERBEAM_API_KEY_LIVE";
    throw failure(503, "Cloud computers are not configured on this server: " + name + " is empty.");
  }
  const opening = normalizeStartUrl(startUrl);
  const payload = await engineRequest("/vm", key, {
    method: "POST",
    mode,
    body: { start_url: opening, kiosk: true, timeout: TIMEOUTS },
  });
  const sessionId = String(payload.session_id || "").trim();
  if (!sessionId) throw failure(502, "Hyperbeam did not return a session id.");
  return {
    sessionId,
    embedUrl: embedUrl(payload.embed_url),
    startUrl: opening,
    mode,
    timeout: TIMEOUTS,
  };
}

export async function endHyperbeamSession({ sessionId, host, env = process.env } = {}) {
  const id = String(sessionId || "").trim();
  if (!/^[A-Za-z0-9-]{8,64}$/.test(id)) throw failure(400, "Unknown session id.");
  const mode = hyperbeamMode(host, env);
  const key = hyperbeamKey(mode, env);
  if (!key) throw failure(503, "Cloud computers are not configured on this server.");
  await engineRequest("/vm/" + encodeURIComponent(id), key, { method: "DELETE", mode });
  return { sessionId: id };
}
