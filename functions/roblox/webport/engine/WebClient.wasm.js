/* /roblox/webport/engine/WebClient.wasm for Cloudflare Pages.

   The repository cannot carry the 104 MB engine binary, so both hosts stream
   it from the configured webport origin. The Node server does this in
   serveRobloxEngine(); this is the Pages equivalent, and it is the only engine
   file served from here: the rest of static/roblox/webport/engine ships with
   the site. Range requests are passed through so the page can resume a large
   download instead of restarting it.
*/

import { DEFAULT_WEBPORT_URL } from "../../../../src/roblox-cloud.mjs";

const REMOTE = "WebClient.wasm";
const ORIGIN = (env) =>
  String(env.ROBLOX_WEBPORT_URL || DEFAULT_WEBPORT_URL).trim().replace(/\/+$/, "");

function json(data, status) {
  return Response.json(data, {
    status,
    headers: { "Cache-Control": "no-store" },
  });
}

export async function onRequest({ request, env }) {
  if (!["GET", "HEAD"].includes(request.method)) return json({ error: "Use GET." }, 405);

  const origin = ORIGIN(env);
  if (!/^https?:\/\/[^\s/]+/.test(origin)) {
    return json({ error: "The Roblox webport is not configured." }, 503);
  }

  const headers = { "User-Agent": "Mozilla/5.0 (compatible; SlipstreamWebPorts/1.0)" };
  const range = request.headers.get("Range");
  if (range) headers.Range = range;

  let upstream;
  try {
    upstream = await fetch(origin + "/blox/engine/" + REMOTE, {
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
    "Content-Type": "application/wasm",
    "Accept-Ranges": "bytes",
    "Cache-Control": "public, max-age=86400",
    "Cross-Origin-Resource-Policy": "same-origin",
  });
  const contentRange = upstream.headers.get("Content-Range");
  const contentLength = upstream.headers.get("Content-Length");
  if (contentRange) out.set("Content-Range", contentRange);
  if (contentLength) out.set("Content-Length", contentLength);

  return new Response(request.method === "HEAD" ? null : upstream.body, {
    status: upstream.status,
    headers: out,
  });
}
