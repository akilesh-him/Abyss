/* /roblox/webport/engine/* for Cloudflare Pages.

   The engine package is ~104 MB of WebClient.wasm plus ~130 MB of content
   (fonts, textures, Lua packages) named by WebClient.fsindex.txt. None of it is
   in the repository, so every request under this directory is streamed from
   the configured webport origin. The four pinned glue files stay static assets
   and are handed back to the asset handler with next().

   The wasm, the index and the files the index names must come from the same
   upstream build, or the engine starts against an index from a newer version.
   Range requests are passed through so a resumed download does not restart.
*/

import { webportUrl } from "../../../../src/roblox-cloud.mjs";

const PREFIX = "/roblox/webport/engine/";
const LOCAL = new Set([
  "WasmPlayer.js",
  "WebClient.js",
  "audio-processor-fast.js",
  "PinnedFlags.json",
]);
const CONTENT_TYPES = {
  "WebClient.wasm": "application/wasm",
  "WebClient.fsindex.txt": "text/plain; charset=utf-8",
};
const ORIGIN = (env) => webportUrl(env.ROBLOX_WEBPORT_URL) || "";

function json(data, status) {
  return Response.json(data, {
    status,
    headers: { "Cache-Control": "no-store" },
  });
}

/* Decode once, reject dot segments or backslashes, then re-encode each segment
   so spaces and other characters reach the upstream path unchanged. */
function remotePath(rawName) {
  let decoded;
  try {
    decoded = decodeURIComponent(rawName);
  } catch {
    return null;
  }
  const parts = decoded.split("/");
  if (!parts.length || parts.some((part) => !part || part === "." || part === ".." || /[\\\0]/.test(part)))
    return null;
  return parts.map((part) => encodeURIComponent(part)).join("/");
}

export async function onRequest({ request, env, next }) {
  if (!["GET", "HEAD"].includes(request.method)) return json({ error: "Use GET." }, 405);

  const rawName = new URL(request.url).pathname.slice(PREFIX.length);
  if (LOCAL.has(rawName)) return next();
  const remote = remotePath(rawName);
  if (!remote) return json({ error: "Not found." }, 404);

  const origin = ORIGIN(env);
  if (!/^https?:\/\/[^\s/]+/.test(origin)) {
    return json({ error: "The Roblox webport is not configured." }, 503);
  }

  const headers = { "User-Agent": "Mozilla/5.0 (compatible; SlipstreamWebPorts/1.0)" };
  const range = request.headers.get("Range");
  if (range) headers.Range = range;

  let upstream;
  try {
    upstream = await fetch(origin + "/blox/engine/" + remote, {
      headers,
      redirect: "follow",
    });
  } catch {
    return json({ error: "The Roblox engine could not be reached. Please retry." }, 502);
  }
  if (!upstream.ok && upstream.status !== 206) {
    return json(
      { error: "The Roblox engine could not be reached. Please retry." },
      upstream.status === 404 ? 404 : 502,
    );
  }

  const out = new Headers({
    "Content-Type": CONTENT_TYPES[rawName] || upstream.headers.get("Content-Type") || "application/octet-stream",
    "Accept-Ranges": "bytes",
    "Cache-Control": "public, max-age=86400",
    "Cross-Origin-Resource-Policy": "same-origin",
  });
  const contentRange = upstream.headers.get("Content-Range");
  // fetch() decoded the body, so a compressed response's length no longer
  // matches it; let those answers stay chunked.
  const contentLength = upstream.headers.get("Content-Encoding")
    ? null
    : upstream.headers.get("Content-Length");
  if (contentRange) out.set("Content-Range", contentRange);
  if (contentLength) out.set("Content-Length", contentLength);

  return new Response(request.method === "HEAD" ? null : upstream.body, {
    status: upstream.status,
    headers: out,
  });
}
