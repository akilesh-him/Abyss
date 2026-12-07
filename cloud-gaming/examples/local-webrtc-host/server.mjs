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

async function handleOffer(req, res) {
  if (!authorized(req)) return sendJson(res, 401, { error: "Bad or missing bearer token" });

  const body = await readBody(req);
  const offer = typeof body?.sdp === "string" ? body.sdp : "";
  if (!offer.trim()) return sendJson(res, 400, { error: "A WebRTC offer is required in `sdp`" });
  if (body.type !== undefined && body.type !== "offer") {
    return sendJson(res, 400, { error: 'Only offers are accepted (`type` must be "offer")' });
  }
  if (!hosts.size) {
    return sendJson(res, 503, {
      error: "No host page is connected. Open the host page in a browser and start a capture first.",
    });
  }
  if (pending) {
    return sendJson(res, 409, { error: "The host page is still answering the previous offer" });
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
  for (const client of hosts) sse(client, "offer", { id, offer });

  const result = await answered;
  if (result.timeout) {
    console.log(`[offer]  ${id}  no answer`);
    return sendJson(res, 504, {
      error: `The host page did not answer within ${Math.round(ANSWER_TIMEOUT_MS / 1000)}s`,
    });
  }
  if (result.error) {
    console.log(`[offer]  ${id}  host error: ${result.error}`);
    return sendJson(res, 502, { error: `The host could not answer: ${result.error}` });
  }
  if (!result.sdp) {
    console.log(`[offer]  ${id}  empty answer`);
    return sendJson(res, 502, { error: "The host produced no SDP answer" });
  }

  console.log(`[answer] ${id}  ${result.sdp.length} bytes`);
  return sendJson(res, 200, { sdp: result.sdp, sessionId: id });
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
  console.log(
    [
      "",
      "Local WebRTC media host (generic provider)",
      `  host page   ${origin}/        ← open this first and start a capture`,
      `  offer URL   ${origin}/offer`,
      `  token       ${TOKEN ? "HOST_TOKEN is set; send it as STREAM_OFFER_TOKEN" : "none"}`,
      "",
      "Point the shell at it, e.g. in bash:",
      `  STREAM_OFFER_URL=${origin}/offer npm start`,
      "",
    ].join("\n")
  );
});

function shutdown() {
  for (const client of hosts) client.end();
  server.close(() => process.exit(0));
  setTimeout(() => process.exit(0), 1000).unref();
}
process.on("SIGINT", shutdown);
process.on("SIGTERM", shutdown);
