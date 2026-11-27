import { lookup } from "node:dns/promises";
import {
  AppProxyError,
  appProxyErrorResponse,
  assertProxyTarget,
  isBlockedHost,
  proxyAppRequest,
  targetFromAppProxy,
} from "./app-proxy-core.mjs";

const MAX_REQUEST_BYTES = 2 * 1024 * 1024;

async function readBody(req) {
  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > MAX_REQUEST_BYTES) throw new AppProxyError("Request body is too large.", 413);
    chunks.push(chunk);
  }
  return chunks.length ? Buffer.concat(chunks) : undefined;
}

async function validateDns(target) {
  let addresses;
  try {
    addresses = await lookup(target.hostname, { all: true, verbatim: true });
  } catch {
    throw new AppProxyError("That host could not be resolved.", 502);
  }
  if (!addresses.length) throw new AppProxyError("That host could not be resolved.", 502);
  for (const entry of addresses)
    if (isBlockedHost(entry.address))
      throw new AppProxyError("Private, local and link-local hosts are not allowed.", 403);
}

export async function serveAppProxy(req, res, url) {
  if (req.method === "OPTIONS") {
    res.writeHead(204, {
      "Access-Control-Allow-Origin": "*",
      "Access-Control-Allow-Methods": "GET, HEAD, POST, PUT, PATCH, DELETE, OPTIONS",
      "Access-Control-Allow-Headers": "*",
      "Access-Control-Max-Age": "600",
    });
    return res.end();
  }

  try {
    const target = targetFromAppProxy(url);
    assertProxyTarget(target);
    await validateDns(target);
    const body = await readBody(req);
    const result = await proxyAppRequest({
      target,
      method: req.method,
      headers: req.headers,
      body,
    });
    const headers = { ...result.headers };
    if (req.method === "HEAD") delete headers["Content-Length"];
    else headers["Content-Length"] = String(result.body.byteLength);
    res.writeHead(result.status, headers);
    if (req.method === "HEAD") return res.end();
    res.end(Buffer.from(result.body));
  } catch (error) {
    const result = appProxyErrorResponse(error);
    res.writeHead(result.status, result.headers);
    res.end(Buffer.from(result.body));
  }
}
