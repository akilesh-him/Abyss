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
const host = process.env.HOST || "0.0.0.0";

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
  res.json({ ok: true, wisp: "/wisp/", transport: "epoxy", directStream: "/api/stream/providers" });
});

/*
 * Direct (unproxied) WebRTC signaling. Kept on this server so provider secrets
 * never reach the browser. See cloud-gaming/docs/STREAMING.md.
 */
app.use("/api/stream", createStreamRouter());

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
  console.log(`Cloud gaming browser listening on http://localhost:${port}`);
  console.log(`Wisp relay: ws://localhost:${port}/wisp/`);
  console.log(`Direct stream page: http://localhost:${port}/direct.html`);
  console.log("The Wisp relay tunnels TCP/UDP/HTTP/WebSocket. Do not expose it publicly without an allowlist.");
});

function shutdown() {
  server.close(() => process.exit(0));
  setTimeout(() => process.exit(0), 2500).unref();
}

process.on("SIGINT", shutdown);
process.on("SIGTERM", shutdown);
