/*
 * Local self-hosted WebRTC media host — the `generic` provider, offline.
 *
 * This is a stand-in for whatever media stack you would run in production
 * (Wolf/Moonshine, neko, Selkies, a PureWeb gateway). It implements exactly the
 * contract `src/stream-broker.js` already speaks:
 *
 *   POST /offer   { "type": "offer", "sdp": "<offer>" }
 *             ->  { "sdp": "<answer>", "sessionId": "<id>" }
 *   Optional      Authorization: Bearer <HOST_TOKEN>
 *
 * The SDP itself is answered by a real browser tab, because that is the only
 * place `getDisplayMedia` and `RTCPeerConnection` exist without a native addon.
 * The page and this process talk over two small local channels:
 *
 *   GET  /events          Server-Sent Events: this server pushes offers to the page.
 *   POST /answer          The page returns the SDP answer for a given offer id.
 *   POST /input-log       The page reports data-channel input it received, so it
 *                         also shows up in this terminal during a test.
 *
 * Two modes, and they can run at the same time:
 *
 *   local   The shell POSTs offers to this process. `STREAM_OFFER_URL` points at
 *           /offer, and everything stays on loopback.
 *   relay   Set RELAY_URL to a deployed broker and this process polls
 *           <RELAY_URL>/api/stream/host/offers with RELAY_TOKEN. The broker
 *           (e.g. on Render) reaches no port here: the request goes out from this
 *           machine, so NAT, a dynamic IP, or a closed firewall do not matter.
 *           Use this when the viewer is served from the deployed broker.
 *
 * There is no dependency on the shell and none on `node_modules`: run it with
 * plain `node`. Nothing is exposed off loopback unless HOST_BIND says otherwise.
 */
import http from "node:http";
import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));

const PORT = Number(process.env.HOST_PORT || 8787);
const BIND = process.env.HOST_BIND || "127.0.0.1";
const TOKEN = process.env.HOST_TOKEN || "";
const ANSWER_TIMEOUT_MS = Number(process.env.HOST_ANSWER_TIMEOUT_MS || 20_000);
const MAX_BODY_BYTES = 256 * 1024;

const RELAY_URL = process.env.RELAY_URL || "";
const RELAY_TOKEN = process.env.RELAY_TOKEN || "";
/** Kept under the broker's 25s cap so the request returns before the broker gives up. */
const RELAY_POLL_MS = Math.min(25_000, Math.max(5_000, Number(process.env.RELAY_POLL_MS) || 20_000));

/**
 * Optional ICE servers for local use. Relay mode takes them from the broker
 * instead, so the PC and the viewer agree on the same STUN/TURN set.
 */
function readIceServers() {
  const raw = process.env.HOST_ICE_SERVERS || "";
  if (!raw.trim()) return [];
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    console.error("[ice] HOST_ICE_SERVERS is not valid JSON; ignoring it");
    return [];
  }
}

const ICE_SERVERS = readIceServers();

/** The only files this server will serve, so a request cannot walk the disk. */
const STATIC = new Map([
  ["/", ["host.html", "text/html; charset=utf-8"]],
  ["/index.html", ["host.html", "text/html; charset=utf-8"]],
  ["/host.js", ["host.js", "text/javascript; charset=utf-8"]],
]);

/** Open SSE responses: each one is a browser tab waiting for offers. */
const hosts = new Set();
/** At most one offer is in flight; a media host answers them one at a time. */
let pending = null;

function sendJson(res, status, payload) {
  const body = JSON.stringify(payload);
  res.writeHead(status, {
    "content-type": "application/json; charset=utf-8",
    "cache-control": "no-store",
    "content-length": Buffer.byteLength(body),
  });
  res.end(body);
}

function sendEmpty(res, status) {
  res.writeHead(status, { "cache-control": "no-store" });
  res.end();
}

function sse(res, event, data) {
  res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
}

/** Read a JSON body with a hard cap, mirroring the broker's own discipline. */
async function readBody(req) {
  const chunks = [];
  let total = 0;
  for await (const chunk of req) {
    total += chunk.length;
    if (total > MAX_BODY_BYTES) {
      const error = new Error("The request body is too large");
      error.status = 413;
      throw error;
    }
    chunks.push(chunk);
  }
  if (!chunks.length) return {};
  const text = Buffer.concat(chunks).toString("utf8");
  try {
    return JSON.parse(text);
  } catch {
    const error = new Error("Expected a JSON body");
    error.status = 400;
    throw error;
  }
}

/** Constant-ish comparison is unnecessary here; this only guards a loopback port. */
function authorized(req) {
  if (!TOKEN) return true;
  return req.headers.authorization === `Bearer ${TOKEN}`;
}

/**
 * Push an offer to a connected host page and wait for its answer. Shared by the
 * local POST /offer route and the outbound relay loop below.
 * @returns {Promise<{ status: number, id?: string, sdp?: string, error?: string }>}
 */
async function requestAnswer(offer, iceServers) {
  if (!hosts.size) {
    return {
      status: 503,
      error: "No host page is connected. Open the host page in a browser and start a capture first.",
    };
  }
  if (pending) {
    return { status: 409, error: "The host page is still answering the previous offer" };
  }

  const id = randomUUID();
  const answered = new Promise((resolve) => {
    const timer = setTimeout(() => {
      if (pending?.id === id) pending = null;
      resolve({ timeout: true });
    }, ANSWER_TIMEOUT_MS);

    pending = {
      id,
      resolve: (value) => {
        clearTimeout(timer);
        if (pending?.id === id) pending = null;
        resolve(value);
      },
    };
  });

  console.log(`[offer]  ${id}  ${offer.length} bytes → ${hosts.size} host page(s)`);
  // The page needs the ICE config too: it is the answering peer.
  for (const client of hosts) sse(client, "offer", { id, offer, iceServers });

  const result = await answered;
  if (result.timeout) {
    console.log(`[offer]  ${id}  no answer`);
    return {
      status: 504,
      id,
      error: `The host page did not answer within ${Math.round(ANSWER_TIMEOUT_MS / 1000)}s`,
    };
  }
  if (result.error) {
    console.log(`[offer]  ${id}  host error: ${result.error}`);
    return { status: 502, id, error: `The host could not answer: ${result.error}` };
  }
  if (!result.sdp) {
    console.log(`[offer]  ${id}  empty answer`);
    return { status: 502, id, error: "The host produced no SDP answer" };
  }

  console.log(`[answer] ${id}  ${result.sdp.length} bytes`);
  return { status: 200, id, sdp: result.sdp };
}

async function handleOffer(req, res) {
  if (!authorized(req)) return sendJson(res, 401, { error: "Bad or missing bearer token" });

  const body = await readBody(req);
  const offer = typeof body?.sdp === "string" ? body.sdp : "";
  if (!offer.trim()) return sendJson(res, 400, { error: "A WebRTC offer is required in `sdp`" });
  if (body.type !== undefined && body.type !== "offer") {
    return sendJson(res, 400, { error: 'Only offers are accepted (`type` must be "offer")' });
  }

  const outcome = await requestAnswer(offer, ICE_SERVERS);
  if (outcome.status !== 200) return sendJson(res, outcome.status, { error: outcome.error });
  return sendJson(res, 200, { sdp: outcome.sdp, sessionId: outcome.id });
}

async function handleAnswer(req, res) {
  const body = await readBody(req);
  if (!pending || body?.id !== pending.id) {
    return sendJson(res, 409, { error: "No pending offer with that id" });
  }
  pending.resolve({
    sdp: typeof body.sdp === "string" ? body.sdp : "",
    error: typeof body.error === "string" ? body.error : "",
  });
  return sendEmpty(res, 204);
}

async function handleInputLog(req, res) {
  const body = await readBody(req);
  console.log(`[input] ${JSON.stringify(body?.event ?? body)}`);
  return sendEmpty(res, 204);
}

function handleEvents(req, res) {
  res.writeHead(200, {
    "content-type": "text/event-stream; charset=utf-8",
    "cache-control": "no-store",
    connection: "keep-alive",
    "x-accel-buffering": "no",
  });
  res.write(`event: hello\ndata: ${JSON.stringify({ ok: true })}\n\n`);
  hosts.add(res);
  console.log(`[host]  + connected (${hosts.size})`);

  // A comment line keeps proxies and idle sockets from timing the stream out.
  const keepAlive = setInterval(() => res.write(": ping\n\n"), 15_000);

  req.on("close", () => {
    clearInterval(keepAlive);
    hosts.delete(res);
    console.log(`[host]  - disconnected (${hosts.size})`);
  });
}

/* -------------------------------------------------------------------- relay */

/** https, or http on loopback while developing against a local broker. */
function relayTarget(raw) {
  let url;
  try {
    url = new URL(raw);
  } catch {
    return null;
  }
  if (url.protocol === "https:") return url;
  if (url.protocol === "http:" && ["localhost", "127.0.0.1", "[::1]", "::1"].includes(url.hostname)) return url;
  return null;
}

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/**
 * Outbound long-poll against the deployed broker. No listener, no port forward,
 * no tunnel: the only requirement is that this machine can reach the broker.
 */
async function relayLoop(base, token) {
  let backoff = 1_000;

  for (;;) {
    try {
      const endpoint = new URL("/api/stream/host/offers", base);
      endpoint.searchParams.set("wait", String(RELAY_POLL_MS));

      const response = await fetch(endpoint, {
        headers: { authorization: `Bearer ${token}`, accept: "application/json" },
        signal: AbortSignal.timeout(RELAY_POLL_MS + 10_000),
      });

      if (response.status === 204) {
        backoff = 1_000;
        continue;
      }
      if (response.status === 401) {
        console.error("[relay] the broker rejected RELAY_TOKEN; it must equal STREAM_HOST_TOKEN");
        await sleep(15_000);
        continue;
      }
      if (response.status === 503) {
        const body = await response.json().catch(() => null);
        const missing = (body?.missingEnv || []).join(", ") || "unknown";
        console.error(`[relay] the broker is not ready: ${body?.error || "503"} (missing: ${missing})`);
        await sleep(15_000);
        continue;
      }
      if (!response.ok) throw new Error(`the broker answered HTTP ${response.status}`);

      const offer = await response.json();
      backoff = 1_000;
      if (!offer?.id || typeof offer.sdp !== "string") {
        console.error("[relay] the broker sent an offer without an id or SDP");
        continue;
      }

      await relayAnswer(base, token, offer);
    } catch (error) {
      console.error(`[relay] ${error?.message || error}; retrying in ${Math.round(backoff / 1000)}s`);
      await sleep(backoff);
      backoff = Math.min(backoff * 2, 30_000);
    }
  }
}

async function relayAnswer(base, token, offer) {
  // The broker knows the ICE servers; use its set so both peers agree on STUN/TURN.
  const iceServers = Array.isArray(offer.iceServers) && offer.iceServers.length ? offer.iceServers : ICE_SERVERS;
  const outcome = await requestAnswer(offer.sdp, iceServers);

  const body =
    outcome.status === 200
      ? { id: offer.id, sdp: outcome.sdp }
      : { id: offer.id, error: outcome.error || "The local host could not answer" };

  try {
    const response = await fetch(new URL("/api/stream/host/answer", base), {
      method: "POST",
      headers: { "content-type": "application/json", authorization: `Bearer ${token}` },
      body: JSON.stringify(body),
    });
    console.log(
      `[relay] ${offer.id.slice(0, 8)}  ${outcome.status === 200 ? "answered" : `failed (${outcome.status})`} → broker ${response.status}`
    );
  } catch (error) {
    console.error(`[relay] could not return the answer: ${error.message}`);
  }
}

function startRelay() {
  if (!RELAY_URL) return;

  const base = relayTarget(RELAY_URL);
  if (!base) {
    console.error("[relay] RELAY_URL must be https, or http on loopback; relay not started");
    return;
  }
  if (RELAY_TOKEN.length < 16) {
    console.error("[relay] RELAY_TOKEN is missing or shorter than 16 characters; relay not started");
    return;
  }

  console.log(`[relay] polling ${base.origin}/api/stream/host/offers every ${Math.round(RELAY_POLL_MS / 1000)}s`);
  relayLoop(base, RELAY_TOKEN).catch((error) => console.error("[relay] stopped:", error));
}

async function serveStatic(res, file, type) {
  let body;
  try {
    body = await readFile(path.join(here, file));
  } catch {
    return sendJson(res, 404, { error: "Not found" });
  }
  res.writeHead(200, {
    "content-type": type,
    "cache-control": "no-store",
    "content-length": body.length,
  });
  res.end(body);
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url || "/", `http://${req.headers.host || "127.0.0.1"}`);

  try {
    if (req.method === "GET" && STATIC.has(url.pathname)) {
      const [file, type] = STATIC.get(url.pathname);
      return await serveStatic(res, file, type);
    }
    if (req.method === "GET" && url.pathname === "/events") return handleEvents(req, res);
    if (req.method === "GET" && url.pathname === "/healthz") {
      return sendJson(res, 200, { ok: true, hostPages: hosts.size, busy: Boolean(pending) });
    }
    if (req.method === "POST" && url.pathname === "/offer") return await handleOffer(req, res);
    if (req.method === "POST" && url.pathname === "/answer") return await handleAnswer(req, res);
    if (req.method === "POST" && url.pathname === "/input-log") return await handleInputLog(req, res);

    return sendJson(res, 404, { error: `No route for ${req.method} ${url.pathname}` });
  } catch (error) {
    if (res.headersSent) return res.end();
    console.error("[error]", error?.message || error);
    return sendJson(res, error?.status || 500, { error: error?.message || "Unexpected failure" });
  }
});

server.listen(PORT, BIND, () => {
  const origin = `http://${BIND}:${PORT}`;
  const lines = [
    "",
    "Local WebRTC media host (generic provider)",
    `  host page   ${origin}/        ← open this first and start a capture`,
  ];

  if (RELAY_URL) {
    lines.push(`  relay       ${RELAY_URL} (outbound long-poll; no inbound port)`);
  } else {
    lines.push(
      `  offer URL   ${origin}/offer`,
      `  token       ${TOKEN ? "HOST_TOKEN is set; send it as STREAM_OFFER_TOKEN" : "none"}`,
      "",
      "Point the shell at it, e.g. in bash:",
      `  STREAM_OFFER_URL=${origin}/offer npm start`
    );
  }

  lines.push("");
  console.log(lines.join("\n"));
  startRelay();
});

function shutdown() {
  for (const client of hosts) client.end();
  server.close(() => process.exit(0));
  setTimeout(() => process.exit(0), 1000).unref();
}
process.on("SIGINT", shutdown);
process.on("SIGTERM", shutdown);
