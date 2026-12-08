/*
 * Signaling broker for direct (unproxied) WebRTC streams.
 *
 * The Scramjet path in this shell loads a game's web page through a service
 * worker, but the browser's own RTCPeerConnection never passes through that
 * worker or through Wisp. So a cloud title that streams video over WebRTC can
 * sign in and then show nothing. This broker is the answer to that: the page
 * builds an SDP offer locally, posts it here, and receives an SDP answer. The
 * media then flows directly between the browser and the stream host.
 *
 * Credentials stay on this side of the wire. A provider key never reaches the
 * browser, and the browser never talks to the provider directly.
 *
 * Providers
 *   gamelift  Amazon GameLift Streams StartStreamSession, SigV4-signed.
 *             https://docs.aws.amazon.com/gameliftstreams/latest/apireference/API_StartStreamSession.html
 *   generic   Any WebRTC endpoint that speaks the small JSON contract below.
 *             This is the path for a self-hosted stack (Wolf/Moonshine, neko,
 *             Selkies, or a PureWeb gateway you run yourself).
 *   host      A media host with no public address (a home PC behind NAT) that
 *             polls this broker for offers over an outbound HTTPS request and
 *             posts the answer back. See ./stream-relay.js. Credentials are
 *             STREAM_HOST_TOKEN (host side) and STREAM_ACCESS_CODE (viewer side).
 *
 * Generic contract
 *   Request   POST <STREAM_OFFER_URL>
 *             { "type": "offer", "sdp": "<offer sdp>" }
 *           Optional: Authorization: Bearer <STREAM_OFFER_TOKEN>
 *   Response  2xx JSON, either
 *             { "sdp": "<answer sdp>", "sessionId": "..." }
 *           or
 *             { "answer": { "type": "answer", "sdp": "<answer sdp>" } }
 */
import { createHash, timingSafeEqual } from "node:crypto";
import express from "express";
import { signRequest } from "./sigv4.js";
import { RelayBusyError, createRelay } from "./stream-relay.js";

const MAX_OFFER_BYTES = 128 * 1024;
const MAX_ANSWER_BYTES = 512 * 1024;
const UPSTREAM_TIMEOUT_MS = 25_000;
const SESSION_WINDOW_MS = 60_000;
const SESSION_LIMIT_PER_IP = 6;

const GAMELIFT_ENV = [
  "AWS_ACCESS_KEY_ID",
  "AWS_SECRET_ACCESS_KEY",
  "AWS_REGION",
  "GAMELIFT_STREAMS_STREAM_GROUP",
  "GAMELIFT_STREAMS_APPLICATION",
];

const GENERIC_ENV = ["STREAM_OFFER_URL"];
const HOST_ENV = ["STREAM_HOST_TOKEN", "STREAM_ACCESS_CODE"];

/** Shared secrets below this length are treated as unset: they guard a public URL. */
const MIN_SECRET_LENGTH = 16;

/*
 * Public STUN from Google. No key, no account, no quota to configure: it only
 * teaches each browser its own public address so the two peers can find each
 * other. It relays nothing, so it cannot substitute for TURN on a network that
 * blocks UDP. Override with STREAM_ICE_SERVERS; TURN is opt-in because it needs
 * credentials we must not invent.
 */
export const DEFAULT_ICE_SERVERS = [
  { urls: "stun:stun.l.google.com:19302" },
  { urls: "stun:stun1.l.google.com:19302" },
];

/*
 * `input` marks the providers whose media host speaks the `generic-input` data
 * channel from public/direct-input.js. It is a capability, not an id check, so a
 * future provider can opt in without the viewer learning its name.
 */
const PROVIDERS = [
  {
    id: "gamelift",
    name: "Amazon GameLift Streams",
    mode: "direct",
    env: GAMELIFT_ENV,
    note: "Streams from your own GameLift Streams application. Sessions bill to your AWS account.",
  },
  {
    id: "generic",
    name: "WebRTC endpoint (generic)",
    mode: "direct",
    input: "generic",
    env: GENERIC_ENV,
    note: "POSTs the SDP offer to your endpoint and applies the SDP answer it returns.",
  },
  {
    id: "host",
    name: "Self-hosted host (relay)",
    mode: "direct",
    input: "generic",
    env: HOST_ENV,
    note: "Hands the offer to a host process that polls this server. Needs STREAM_HOST_TOKEN and STREAM_ACCESS_CODE.",
  },
];

class UpstreamError extends Error {
  constructor(message, status = 502, detail = "") {
    super(message);
    this.name = "UpstreamError";
    this.status = status;
    this.detail = detail;
  }
}

/** `npm`-free JSON body parser with a hard cap, used only by these routes. */
const jsonBody = express.json({ limit: "256kb" });

function isLoopbackHost(hostname) {
  return hostname === "localhost" || hostname === "127.0.0.1" || hostname === "[::1]" || hostname === "::1";
}

/**
 * Only https endpoints, plus http on loopback so a local WebRTC endpoint can be
 * developed against. A remote http offer URL would put the SDP in the clear and
 * usually means a misconfiguration.
 */
function validateOfferUrl(raw) {
  if (!raw) return { url: null, problem: "" };
  let url;
  try {
    url = new URL(raw);
  } catch {
    return { url: null, problem: "STREAM_OFFER_URL is not a valid URL" };
  }
  if (url.protocol === "https:") return { url, problem: "" };
  if (url.protocol === "http:" && isLoopbackHost(url.hostname)) return { url, problem: "" };
  return { url: null, problem: "STREAM_OFFER_URL must be https (http is allowed only on loopback)" };
}

/** `stun:`/`turn:`/`turns:` only — anything else is not an ICE server URL. */
export function parseIceServers(raw) {
  if (!raw) return [];
  let parsed;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return [];
  }
  if (!Array.isArray(parsed)) return [];
  return parsed
    .map((entry) => {
      if (!entry || typeof entry !== "object") return null;
      const urls = Array.isArray(entry.urls) ? entry.urls : [entry.urls];
      const clean = urls.filter((url) => typeof url === "string" && /^(stun|turn|turns):/i.test(url));
      if (!clean.length) return null;
      const server = { urls: Array.isArray(entry.urls) ? clean : clean[0] };
      if (typeof entry.username === "string") server.username = entry.username;
      if (typeof entry.credential === "string") server.credential = entry.credential;
      return server;
    })
    .filter(Boolean);
}

/**
 * ICE servers plus whatever is wrong with the configuration, so the viewer can
 * say "TURN was ignored because it has no credentials" instead of silently
 * connecting peer-to-peer on a network that cannot.
 */
export function readIceConfig(raw) {
  if (!raw || !String(raw).trim()) return { servers: DEFAULT_ICE_SERVERS, warnings: [] };

  const warnings = [];
  let parsed;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return {
      servers: DEFAULT_ICE_SERVERS,
      warnings: ["STREAM_ICE_SERVERS is not valid JSON; using the default public STUN servers"],
    };
  }

  if (!Array.isArray(parsed)) {
    return { servers: [], warnings: ["STREAM_ICE_SERVERS must be a JSON array; ICE is disabled"] };
  }

  const servers = parseIceServers(raw);
  const dropped = parsed.length - servers.length;
  if (dropped > 0) {
    warnings.push(
      `${dropped} entr${dropped === 1 ? "y" : "ies"} in STREAM_ICE_SERVERS were ignored; only stun:/turn:/turns: URLs are used`
    );
  }
  for (const server of servers) {
    const urls = Array.isArray(server.urls) ? server.urls : [server.urls];
    const hasTurn = urls.some((url) => /^turns?:/i.test(url));
    if (hasTurn && (!server.username || !server.credential)) {
      warnings.push("A TURN entry in STREAM_ICE_SERVERS has no username/credential; relays reject unauthenticated allocations");
    }
  }
  if (!servers.length) warnings.push("No usable ICE server is configured; only same-network connections will work");

  return { servers, warnings };
}

/**
 * Resolve provider configuration from the environment. Called per request so a
 * restart is not needed when keys change, and so tests can inject a fake env.
 */
export function readStreamConfig(env = process.env) {
  const { url: offerUrl, problem } = validateOfferUrl(env.STREAM_OFFER_URL || "");
  const ice = readIceConfig(env.STREAM_ICE_SERVERS);

  const gamelift = {
    region: env.AWS_REGION || env.AWS_DEFAULT_REGION || "",
    streamGroup: env.GAMELIFT_STREAMS_STREAM_GROUP || "",
    application: env.GAMELIFT_STREAMS_APPLICATION || "",
    location: env.GAMELIFT_STREAMS_LOCATION || "",
    roleArn: env.GAMELIFT_STREAMS_ROLE_ARN || "",
    credentials: {
      accessKeyId: env.AWS_ACCESS_KEY_ID || "",
      secretAccessKey: env.AWS_SECRET_ACCESS_KEY || "",
      sessionToken: env.AWS_SESSION_TOKEN || "",
    },
  };

  const generic = {
    offerUrl,
    token: env.STREAM_OFFER_TOKEN || "",
    problem,
  };

  const relay = {
    token: env.STREAM_HOST_TOKEN || "",
    accessCode: env.STREAM_ACCESS_CODE || "",
  };

  const warnings = [...ice.warnings];
  for (const name of HOST_ENV) {
    const value = env[name];
    if (value && value.length < MIN_SECRET_LENGTH) {
      warnings.push(`${name} is shorter than ${MIN_SECRET_LENGTH} characters and is treated as unset`);
    }
  }

  return { gamelift, generic, relay, iceServers: ice.servers, warnings };
}

function missingFor(id, config, env) {
  if (id === "gamelift") {
    const missing = GAMELIFT_ENV.filter((name) => !env[name]);
    if (!config.gamelift.region) missing.push("AWS_REGION");
    return [...new Set(missing)];
  }
  if (id === "host") {
    return HOST_ENV.filter((name) => !env[name]);
  }
  if (!env.STREAM_OFFER_URL) return [...GENERIC_ENV];
  return config.generic.problem ? [...GENERIC_ENV] : [];
}

function isConfigured(id, config, env) {
  if (id === "gamelift") {
    const { credentials, region, streamGroup, application } = config.gamelift;
    return Boolean(
      credentials.accessKeyId && credentials.secretAccessKey && region && streamGroup && application
    );
  }
  if (id === "host") {
    // Both halves are required: a public relay without a viewer code would let
    // anyone who finds the URL watch the host's screen.
    const { token, accessCode } = config.relay;
    return token.length >= MIN_SECRET_LENGTH && accessCode.length >= MIN_SECRET_LENGTH;
  }
  return Boolean(config.generic.offerUrl);
}

/** Hash first, so a length difference cannot be inferred from the comparison. */
function safeEqual(left, right) {
  const a = createHash("sha256").update(String(left)).digest();
  const b = createHash("sha256").update(String(right)).digest();
  return timingSafeEqual(a, b);
}

/** Read a response body, aborting if the peer ignores the size cap. */
async function readCapped(response, limit) {
  if (!response.body) return "";
  const chunks = [];
  let total = 0;
  for await (const chunk of response.body) {
    total += chunk.length;
    if (total > limit) throw new UpstreamError("Upstream response exceeded the size limit", 502);
    chunks.push(chunk);
  }
  return Buffer.concat(chunks).toString("utf8");
}

function truncate(value, length = 300) {
  const text = typeof value === "string" ? value : "";
  return text.length > length ? `${text.slice(0, length)}...` : text;
}

function parseJson(text) {
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
}

/**
 * GameLift's SignalRequest/SignalResponse are JSON strings carrying the SDP,
 * not bare SDP. A response that arrives as bare SDP is still accepted.
 */
function sdpFromGameLiftSignal(signal) {
  if (typeof signal !== "string" || !signal.trim()) return "";
  const trimmed = signal.trim();
  if (trimmed.startsWith("{")) {
    const parsed = parseJson(trimmed);
    if (parsed && typeof parsed.sdp === "string" && parsed.sdp.trim()) return parsed.sdp;
    return "";
  }
  return trimmed;
}

async function createGameLiftSession({ config, offer, fetchImpl }) {
  const { region, streamGroup, application, location, roleArn, credentials } = config.gamelift;
  const url = new URL(
    `https://gameliftstreams.${region}.amazonaws.com/streamgroups/${encodeURIComponent(streamGroup)}/streamsessions`
  );

  const body = JSON.stringify({
    ApplicationIdentifier: application,
    Protocol: "WebRTC",
    SignalRequest: JSON.stringify({ type: "offer", sdp: offer }),
    ...(location ? { Locations: [location] } : {}),
    ...(roleArn ? { RoleArn: roleArn } : {}),
  });

  const headers = signRequest({
    method: "POST",
    url,
    headers: { "content-type": "application/json" },
    body,
    credentials,
    region,
    service: "gameliftstreams",
  });

  let response;
  try {
    response = await fetchImpl(url, {
      method: "POST",
      headers,
      body,
      redirect: "error",
      signal: AbortSignal.timeout(UPSTREAM_TIMEOUT_MS),
    });
  } catch (error) {
    if (error?.name === "TimeoutError" || error?.name === "AbortError") {
      throw new UpstreamError("GameLift Streams did not answer before the timeout", 504);
    }
    throw new UpstreamError(`Could not reach GameLift Streams: ${truncate(error?.message, 160)}`, 502);
  }

  const text = await readCapped(response, MAX_ANSWER_BYTES);
  const data = parseJson(text);

  if (!response.ok) {
    const message = truncate(data?.message || data?.Message || text, 300);
    throw new UpstreamError(`GameLift Streams returned ${response.status}`, 502, message);
  }
  if (!data) throw new UpstreamError("GameLift Streams returned a body that is not JSON", 502);

  const sdp = sdpFromGameLiftSignal(data.SignalResponse);
  if (!sdp) {
    const reason = truncate(data.StatusReason || "", 200);
    throw new UpstreamError(
      `GameLift Streams started a session but sent no answer${reason ? ` (${reason})` : ""}`,
      502
    );
  }

  return {
    sdp,
    sessionId: typeof data.Arn === "string" ? data.Arn : typeof data.StreamSessionIdentifier === "string" ? data.StreamSessionIdentifier : null,
    location: typeof data.Location === "string" ? data.Location : "",
  };
}

async function createGenericSession({ config, offer, fetchImpl }) {
  const { offerUrl, token } = config.generic;

  let response;
  try {
    response = await fetchImpl(offerUrl, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        accept: "application/json",
        ...(token ? { authorization: `Bearer ${token}` } : {}),
      },
      body: JSON.stringify({ type: "offer", sdp: offer }),
      redirect: "error",
      signal: AbortSignal.timeout(UPSTREAM_TIMEOUT_MS),
    });
  } catch (error) {
    if (error?.name === "TimeoutError" || error?.name === "AbortError") {
      throw new UpstreamError("The stream endpoint did not answer before the timeout", 504);
    }
    throw new UpstreamError(`Could not reach the stream endpoint: ${truncate(error?.message, 160)}`, 502);
  }

  const text = await readCapped(response, MAX_ANSWER_BYTES);
  if (!response.ok) {
    throw new UpstreamError(`The stream endpoint returned ${response.status}`, 502, truncate(text, 300));
  }

  const data = parseJson(text);
  if (!data) throw new UpstreamError("The stream endpoint returned a body that is not JSON", 502);

  const sdp =
    typeof data.sdp === "string" && data.sdp.trim()
      ? data.sdp
      : typeof data.answer?.sdp === "string" && data.answer.sdp.trim()
        ? data.answer.sdp
        : "";
  if (!sdp) throw new UpstreamError("The stream endpoint returned no SDP answer", 502);

  return {
    sdp,
    sessionId: typeof data.sessionId === "string" ? data.sessionId : null,
    location: "",
  };
}

/**
 * `host` provider: an offer is parked for a host process that is polling this
 * server. There is no upstream URL to verify, so the token and the access code
 * on the routes are what authorize it.
 */
async function createHostSession({ relay, offer }) {
  const { id, result } = relay.submit(offer);
  const outcome = await result;

  if (outcome.timeout) {
    throw new UpstreamError("The stream host did not answer before the timeout", 504);
  }
  if (outcome.error) {
    throw new UpstreamError(`The stream host could not answer: ${truncate(outcome.error, 300)}`, 502);
  }
  if (!outcome.sdp || !outcome.sdp.trim()) {
    throw new UpstreamError("The stream host returned no SDP answer", 502);
  }

  return { sdp: outcome.sdp, sessionId: id, location: "" };
}

/**
 * Simple per-IP sliding-window limiter. Each session here can cost real money
 * (a GameLift session bills by the minute), so the broker is not open-ended.
 */
function createLimiter({ limit = SESSION_LIMIT_PER_IP, windowMs = SESSION_WINDOW_MS, now = Date.now } = {}) {
  const hits = new Map();

  function take(key) {
    const stamp = now();

    // Drop keys whose window has fully expired so a long-running process cannot
    // accumulate one entry per address it has ever seen.
    if (hits.size > 5000) {
      for (const [entry, stamps] of hits) {
        if (!stamps.length || stamp - stamps[stamps.length - 1] >= windowMs) hits.delete(entry);
      }
    }
    const recent = (hits.get(key) || []).filter((at) => stamp - at < windowMs);
    if (recent.length >= limit) {
      hits.set(key, recent);
      return { allowed: false, retryAfterMs: windowMs - (stamp - recent[0]) };
    }
    recent.push(stamp);
    hits.set(key, recent);
    return { allowed: true, retryAfterMs: 0 };
  };

  take.size = () => hits.size;
  return take;
}

export function createStreamRouter({
  env = process.env,
  fetchImpl = (...args) => globalThis.fetch(...args),
  now = Date.now,
} = {}) {
  const router = express.Router();
  const takeSession = createLimiter({ now });
  const relay = createRelay({
    answerTimeoutMs: Number(env.STREAM_HOST_ANSWER_TIMEOUT_MS) || UPSTREAM_TIMEOUT_MS,
    now,
  });

  /** Host routes are for the PC running the capture, never for a browser. */
  function hostAuthorized(req, res, token) {
    if (!token) {
      res.status(503).json({ error: "The host relay is not configured", missingEnv: ["STREAM_HOST_TOKEN"] });
      return false;
    }
    const header = req.get("authorization") || "";
    const value = header.startsWith("Bearer ") ? header.slice(7) : "";
    if (!safeEqual(value, token)) {
      res.status(401).json({ error: "Bad or missing host token" });
      return false;
    }
    return true;
  }

  /** Long-poll window: long enough to spare requests, short enough for proxies. */
  function pollWindow(raw) {
    const value = Number(raw);
    if (!Number.isFinite(value)) return 20_000;
    return Math.min(25_000, Math.max(1_000, Math.round(value)));
  }

  router.get("/providers", (_req, res) => {
    const config = readStreamConfig(env);
    res.set("Cache-Control", "no-store");
    res.json({
      providers: PROVIDERS.map((provider) => ({
        id: provider.id,
        name: provider.name,
        mode: provider.mode,
        input: provider.input || "",
        note: provider.note,
        configured: isConfigured(provider.id, config, env),
        missingEnv: missingFor(provider.id, config, env),
      })),
      iceServers: config.iceServers,
      sessionLimitPerMinute: SESSION_LIMIT_PER_IP,
      // The viewer needs to know it must ask for a code; the code itself never
      // leaves the server, and the browser can only present it, not read it.
      accessCodeRequired: Boolean(config.relay.accessCode),
      host: relay.status(),
      warnings: config.warnings,
    });
  });

  /*
   * Host side of the relay. `wait` parks the request, so an idle host costs one
   * request per poll window rather than a busy loop, and the browser viewer gets
   * the offer within milliseconds of the host's poll landing.
   */
  router.get("/host/offers", async (req, res) => {
    const config = readStreamConfig(env);
    if (!hostAuthorized(req, res, config.relay.token)) return;
    if (!isConfigured("host", config, env)) {
      return res.status(503).json({
        error: "The host relay needs STREAM_HOST_TOKEN and STREAM_ACCESS_CODE",
        missingEnv: missingFor("host", config, env),
      });
    }

    res.set("Cache-Control", "no-store");
    // Some proxies buffer small responses; ask them not to hold this one back.
    res.set("X-Accel-Buffering", "no");

    const offer = await relay.park(pollWindow(req.query.wait));
    if (!offer) return res.status(204).end();

    return res.json({ ...offer, iceServers: config.iceServers });
  });

  router.post("/host/answer", jsonBody, (req, res) => {
    const config = readStreamConfig(env);
    if (!hostAuthorized(req, res, config.relay.token)) return;

    const body = req.body;
    const id = typeof body?.id === "string" ? body.id : "";
    if (!id || id.length > 64) return res.status(400).json({ error: "A pending offer id is required" });
    if (typeof body.sdp !== "string" && typeof body.error !== "string") {
      return res.status(400).json({ error: "Send `sdp` or `error`" });
    }
    if (typeof body.sdp === "string" && Buffer.byteLength(body.sdp, "utf8") > MAX_ANSWER_BYTES) {
      return res.status(413).json({ error: "The answer is too large" });
    }

    const accepted = relay.answer(id, {
      sdp: typeof body.sdp === "string" ? body.sdp : "",
      error: typeof body.error === "string" ? body.error : "",
    });
    if (!accepted) return res.status(409).json({ error: "No pending offer with that id" });

    return res.status(204).end();
  });

  router.post("/session", jsonBody, async (req, res) => {
    const config = readStreamConfig(env);

    /*
     * One code for the whole broker, not per provider: a deployed instance that
     * can start any session at all should not be usable by whoever finds the URL.
     * Unset means "no code", which keeps plain local development unchanged.
     */
    if (config.relay.accessCode && !safeEqual(req.get("x-stream-access-code") || "", config.relay.accessCode)) {
      return res.status(401).json({
        error: "An access code is required to start a session",
        accessCodeRequired: true,
      });
    }

    const body = req.body;
    if (!body || typeof body !== "object") {
      return res.status(400).json({ error: "Expected a JSON body" });
    }

    const offer = typeof body.sdp === "string" ? body.sdp : "";
    if (!offer.trim()) return res.status(400).json({ error: "A WebRTC offer is required in `sdp`" });
    if (Buffer.byteLength(offer, "utf8") > MAX_OFFER_BYTES) {
      return res.status(413).json({ error: "The offer is too large" });
    }
    if (body.type !== undefined && body.type !== "offer") {
      return res.status(400).json({ error: "Only offers are accepted (`type` must be \"offer\")" });
    }

    const requested = typeof body.provider === "string" && body.provider ? body.provider : "";
    const provider = requested
      ? PROVIDERS.find((entry) => entry.id === requested)
      : PROVIDERS.find((entry) => isConfigured(entry.id, config, env));

    if (requested && !provider) {
      return res.status(400).json({ error: `Unknown provider: ${requested}` });
    }
    if (!provider) {
      return res.status(503).json({
        error: "No direct-stream provider is configured",
        providers: PROVIDERS.map((entry) => ({ id: entry.id, missingEnv: missingFor(entry.id, config, env) })),
      });
    }
    if (!isConfigured(provider.id, config, env)) {
      return res.status(503).json({
        error: `Provider ${provider.id} is not configured`,
        missingEnv: missingFor(provider.id, config, env),
      });
    }

    const limit = takeSession(req.ip || "unknown");
    if (!limit.allowed) {
      res.set("Retry-After", String(Math.ceil(limit.retryAfterMs / 1000)));
      return res.status(429).json({ error: "Too many stream sessions. Wait a minute and try again." });
    }

    try {
      const result =
        provider.id === "gamelift"
          ? await createGameLiftSession({ config, offer, fetchImpl })
          : provider.id === "host"
            ? await createHostSession({ relay, offer })
            : await createGenericSession({ config, offer, fetchImpl });

      res.set("Cache-Control", "no-store");
      return res.json({
        provider: provider.id,
        sessionId: result.sessionId,
        location: result.location,
        answer: { type: "answer", sdp: result.sdp },
        iceServers: config.iceServers,
      });
    } catch (error) {
      if (error instanceof RelayBusyError) {
        res.set("Retry-After", "5");
        return res.status(409).json({ error: error.message });
      }
      const status = error instanceof UpstreamError ? error.status : 502;
      const message = error instanceof UpstreamError ? error.message : "Stream session could not be started";
      if (!(error instanceof UpstreamError)) console.error("[stream] unexpected failure:", error);
      return res.status(status).json({
        error: message,
        ...(error instanceof UpstreamError && error.detail ? { detail: error.detail } : {}),
      });
    }
  });

  /* Body-parser failures must answer in JSON; the page reads `error` from the body. */
  router.use((error, _req, res, next) => {
    if (res.headersSent) return next(error);
    if (error?.status === 413 || error?.type === "entity.too.large") {
      // Shared by /session (an offer) and /host/answer (an answer).
      return res.status(413).json({ error: "The request body is too large" });
    }
    if (error?.type === "entity.parse.failed") {
      return res.status(400).json({ error: "Expected a JSON body" });
    }
    return next(error);
  });

  return router;
}

export const __test = {
  SESSION_LIMIT_PER_IP,
  MIN_SECRET_LENGTH,
  createLimiter,
  MAX_OFFER_BYTES,
  safeEqual,
  sdpFromGameLiftSignal,
  validateOfferUrl,
  createGameLiftSession,
  createGenericSession,
  createHostSession,
};
