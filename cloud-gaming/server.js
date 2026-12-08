import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import express from "express";
import { server as wisp } from "@mercuryworkshop/wisp-js/server";
import { createStreamRouter } from "./src/stream-broker.js";

const here = path.dirname(fileURLToPath(import.meta.url));
const publicDir = path.join(here, "public");
const port = Number(process.env.PORT) || 3000;
/*
 * Bind all interfaces by default so a platform proxy (Render, Docker, a VM) can
 * reach this process; Render's port scanner runs outside the loopback namespace
 * and reports "no open ports" for a 127.0.0.1 listener. HOST=127.0.0.1 still
 * works for a purely local run, and BIND_HOST wins if a platform sets HOST.
 */
const host = process.env.BIND_HOST || process.env.HOST || "0.0.0.0";

/*
 * The Wisp relay is a TCP/UDP tunnel for the browser proxy. Its own startup
 * warning says not to expose it publicly without an allowlist, so a deployment
 * that only needs /direct.html can switch it off without touching the code.
 */
const wispEnabled = !/^(1|true|yes|on)$/i.test(process.env.WISP_DISABLED || "");

/*
 * Relays the shell advertises as its "Default". WISP_URL is tried first, then
 * WISP_URLS (comma or whitespace separated), matching the names in .env.example.
 * Only WebSocket URLs are kept; a typo is skipped instead of breaking startup.
 */
function parseWispUrls() {
  const raw = [process.env.WISP_URL, ...String(process.env.WISP_URLS || "").split(/[\s,]+/)];
  const urls = [];
  for (const entry of raw) {
    const value = String(entry || "").trim();
    if (!value) continue;
    let parsed;
    try {
      parsed = new URL(value);
    } catch {
      continue;
    }
    if (parsed.protocol !== "wss:" && parsed.protocol !== "ws:") continue;
    if (!urls.includes(parsed.href)) urls.push(parsed.href);
  }
  return urls;
}

const wispUrls = parseWispUrls();

/** Directory that a package's resolved entrypoint lives in. */
function packageDir(specifier) {
  return path.dirname(fileURLToPath(import.meta.resolve(specifier)));
}

const scramjetDist = packageDir("@mercuryworkshop/scramjet");
const controllerDist = packageDir("@mercuryworkshop/scramjet-controller");
const epoxyDist = packageDir("@mercuryworkshop/epoxy-transport");

/*
 * Vendored browser assets. Scramjet v2 is split across three packages, so they
 * are served from this origin instead of a CDN: the service worker may only
 * import same-origin scripts, and the proxied frame loads these same files.
 */
const vendored = [
  ["/vendor/scramjet/scramjet.js", scramjetDist, "scramjet.js", "text/javascript"],
  ["/vendor/scramjet/scramjet.wasm", scramjetDist, "scramjet.wasm", "application/wasm"],
  ["/vendor/controller/controller.api.js", controllerDist, "controller.api.js", "text/javascript"],
  ["/vendor/controller/controller.inject.js", controllerDist, "controller.inject.js", "text/javascript"],
  ["/vendor/controller/controller.sw.js", controllerDist, "controller.sw.js", "text/javascript"],
  ["/vendor/epoxy/index.mjs", epoxyDist, "index.mjs", "text/javascript"],
].map(([route, dir, file, type]) => ({
  route,
  type,
  body: fs.readFileSync(path.join(dir, file)),
}));

/*
 * Wisp v2 carries UDP streams as well as TCP; UDP must be enabled before the
 * first connection because the server advertises extensions in its handshake.
 * (Both are already the wisp-js defaults, set here so a future default change
 * cannot silently disable game/voice traffic.)
 */
wisp.options.wisp_version = 2;
wisp.options.allow_tcp_streams = true;
wisp.options.allow_udp_streams = true;

const app = express();
app.disable("x-powered-by");

/*
 * Render terminates TLS at its edge and forwards to this process, so req.ip is
 * the proxy address unless X-Forwarded-For is trusted — which would collapse the
 * per-IP session limit into one shared bucket. Trust exactly one hop when Render
 * says we are on Render (RENDER=true), or when TRUST_PROXY asks for it. Trusting
 * the header on a directly exposed server would let a client pick its own bucket.
 */
if (process.env.TRUST_PROXY) {
  app.set("trust proxy", Number(process.env.TRUST_PROXY) || 1);
} else if (process.env.RENDER === "true") {
  app.set("trust proxy", 1);
}

/*
 * Cross-origin isolation lets Scramjet/Epoxy use SharedArrayBuffer and Wasm
 * threads for rewriting and decoding. `credentialless` is used instead of
 * `require-corp` so proxied pages can still load third-party no-cors assets
 * (images, fonts, scripts) without every origin opting in via CORP.
 *
 * These headers apply to this server's own responses. Responses synthesized by
 * the proxy service worker intentionally do not receive COEP: the proxied site
 * is a separate document tree and would lose cross-origin embeds otherwise.
 */
const isolationHeaders = {
  "Cross-Origin-Opener-Policy": "same-origin",
  "Cross-Origin-Embedder-Policy": "credentialless",
  "Cross-Origin-Resource-Policy": "same-origin",
  "Origin-Agent-Cluster": "?1",
};

app.use((_req, res, next) => {
  res.set(isolationHeaders);
  next();
});

app.get("/healthz", (_req, res) => {
  res.set("Cache-Control", "no-store");
  res.json({
    ok: true,
    wisp: wispEnabled ? "/wisp/" : null,
    transport: "epoxy",
    directStream: "/api/stream/providers",
  });
});

/*
 * Direct (unproxied) WebRTC signaling. Kept on this server so provider secrets
 * never reach the browser. See cloud-gaming/docs/STREAMING.md.
 */
app.use("/api/stream", createStreamRouter());

/*
 * Relay list for the shell. These are public endpoints the browser connects to
 * itself, so no credential is exposed here; the list only saves every visitor
 * from typing a Wisp URL, and an empty list keeps the same-origin default.
 */
app.get("/api/wisp", (_req, res) => {
  res.set("Cache-Control", "no-store");
  res.json({
    urls: wispUrls,
    default: wispUrls[0] || null,
    sameOrigin: wispEnabled ? "/wisp/" : null,
  });
});

app.get("/", (_req, res) => {
  res.set("Cache-Control", "no-store");
  res.sendFile(path.join(publicDir, "index.html"));
});

app.use(
  express.static(publicDir, {
    index: false,
    setHeaders(res, filePath) {
      if (filePath.endsWith(".html")) res.set("Cache-Control", "no-store");
      if (filePath.endsWith("sw.js")) {
        res.set({
          "Cache-Control": "no-cache",
          "Service-Worker-Allowed": "/",
        });
      }
    },
  })
);

for (const asset of vendored) {
  app.get(asset.route, (_req, res) => {
    res.type(asset.type);
    res.set("Cache-Control", "public, max-age=3600");
    res.send(asset.body);
  });
}

const server = http.createServer(app);

/* Wisp speaks WebSocket, so it needs the raw upgrade socket, not Express. */
server.on("upgrade", (req, socket, head) => {
  if (!wispEnabled) {
    socket.destroy();
    return;
  }

  let pathname;
  try {
    pathname = new URL(req.url, "http://localhost").pathname;
  } catch {
    socket.destroy();
    return;
  }

  if (pathname !== "/wisp" && pathname !== "/wisp/") {
    socket.destroy();
    return;
  }

  socket.setNoDelay(true);
  // wisp-js treats a path ending in "/" as a Wisp connection; normalize both
  // spellings so /wisp and /wisp/ behave the same.
  req.url = "/wisp/";
  wisp.routeRequest(req, socket, head);
});

server.listen(port, host, () => {
  const external = process.env.RENDER_EXTERNAL_URL || `http://localhost:${port}`;
  console.log(`Cloud gaming browser listening on ${host}:${port}`);
  if (wispEnabled) {
    console.log(`Wisp relay: ws://localhost:${port}/wisp/`);
    console.log("The Wisp relay tunnels TCP/UDP/HTTP/WebSocket. Do not expose it publicly without an allowlist.");
  } else {
    console.log("Wisp relay: disabled (WISP_DISABLED is set)");
  }
  if (wispUrls.length) console.log(`Default Wisp relays: ${wispUrls.join(", ")}`);
  console.log(`Direct stream page: ${external}/direct.html`);
  console.log(`Direct stream config: ${external}/api/stream/providers`);
});

function shutdown() {
  server.close(() => process.exit(0));
  setTimeout(() => process.exit(0), 2500).unref();
}

process.on("SIGINT", shutdown);
process.on("SIGTERM", shutdown);
