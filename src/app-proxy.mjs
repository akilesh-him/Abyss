import http from "node:http";
import https from "node:https";
import { Readable } from "node:stream";
import { createBrotliDecompress, createGunzip, createInflate } from "node:zlib";
import { lookup } from "node:dns/promises";
import {
  AppProxyError,
  PROXYKIT_PROXY_PATH,
  appProxyErrorResponse,
  assertProxyTarget,
  createProxyKitFetch,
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

/* Resolve once and return the addresses so the request can be pinned to them.
   Without pinning, fetch() would resolve the name a second time and a
   rebinding hostname could swap in 127.0.0.1 after the check. */
async function validateDns(target) {
  let addresses;
  /* URL.hostname keeps IPv6 brackets, which the resolver does not accept. */
  const hostname = target.hostname.replace(/^\[|\]$/g, "");
  try {
    addresses = await lookup(hostname, { all: true, verbatim: true });
  } catch {
    throw new AppProxyError("That host could not be resolved.", 502);
  }
  if (!addresses.length) throw new AppProxyError("That host could not be resolved.", 502);
  for (const entry of addresses)
    if (isBlockedHost(entry.address))
      throw new AppProxyError("Private, local and link-local hosts are not allowed.", 403);
  return addresses;
}

function decompressorFor(encoding) {
  switch (encoding) {
    case "gzip":
    case "x-gzip":
      return createGunzip;
    case "deflate":
      return createInflate;
    case "br":
      return createBrotliDecompress;
    default:
      return null;
  }
}

/* Content-Encoding can stack (e.g. "gzip, br"): the body was encoded in the
   listed order, so it has to be decoded last-first. */
function decodedBody(response) {
  const encodings = String(response.headers["content-encoding"] || "")
    .toLowerCase()
    .split(",")
    .map((item) => item.trim())
    .filter(Boolean);
  const chain = [];
  for (let index = encodings.length - 1; index >= 0; index -= 1) {
    const create = decompressorFor(encodings[index]);
    /* An unknown encoding (or "identity") means the bytes are already plain. */
    if (!create) return response;
    chain.push(create());
  }
  if (!chain.length) return response;
  let stream = response;
  for (const decoder of chain) stream = stream.pipe(decoder);
  return stream;
}

/* A fetch-compatible transport that only ever connects to the addresses that
   were validated a moment ago. */
export function createPinnedFetch(addresses, hostname) {
  const expected = String(hostname || "").toLowerCase().replace(/^\[|\]$/g, "");

  return function pinnedFetch(url, options = {}) {
    return new Promise((resolve, reject) => {
      let target;
      try {
        target = new URL(url);
      } catch (error) {
        reject(error);
        return;
      }

      const method = String(options.method || "GET").toUpperCase();
      const headers = {};
      if (options.headers) for (const [name, value] of options.headers) headers[name] = value;

      const pinnedLookup = (requested, lookupOptions, callback) => {
        if (String(requested).toLowerCase().replace(/^\[|\]$/g, "") !== expected) {
          callback(new Error("The proxy refused an unexpected host."));
          return;
        }
        const family = Number(lookupOptions?.family) || 0;
        const pool = family
          ? addresses.filter((entry) => Number(entry.family) === family)
          : addresses;
        if (!pool.length) {
          callback(new Error("No validated address is available for that host."));
          return;
        }
        if (lookupOptions?.all)
          callback(
            null,
            pool.map((entry) => ({ address: entry.address, family: entry.family })),
          );
        else callback(null, pool[0].address, pool[0].family);
      };

      const transport = target.protocol === "https:" ? https : http;
      let request;
      try {
        request = transport.request(
          target,
          {
            method,
            headers,
            lookup: pinnedLookup,
            signal: options.signal,
            servername: target.hostname.startsWith("[") ? undefined : target.hostname,
          },
          (response) => {
            const status = response.statusCode || 502;
            const responseHeaders = new Headers();
            for (const [name, value] of Object.entries(response.headers)) {
              if (value === undefined) continue;
              for (const item of Array.isArray(value) ? value : [value])
                responseHeaders.append(name, String(item));
            }
            /* The core recomputes the body length and drops encoding headers,
               so this decompressed stream is the right shape for it. */
            const bodyless =
              method === "HEAD" || [204, 205, 304].includes(status);
            if (bodyless) {
              response.resume();
              resolve(new Response(null, { status, headers: responseHeaders }));
              return;
            }
            resolve(
              new Response(Readable.toWeb(decodedBody(response)), {
                status,
                headers: responseHeaders,
              }),
            );
          },
        );
      } catch (error) {
        reject(error);
        return;
      }

      request.on("error", reject);
      if (options.body && method !== "GET" && method !== "HEAD")
        request.write(options.body);
      request.end();
    });
  };
}

function preflight(req, res) {
  if (req.method !== "OPTIONS") return false;
  res.writeHead(204, {
    "Access-Control-Allow-Origin": "*",
    "Access-Control-Allow-Methods": "GET, HEAD, POST, PUT, PATCH, DELETE, OPTIONS",
    "Access-Control-Allow-Headers": "*",
    "Access-Control-Max-Age": "600",
  });
  res.end();
  return true;
}

async function sendProxyResult(req, res, result) {
  const headers = { ...result.headers };
  if (req.method === "HEAD") delete headers["Content-Length"];
  else headers["Content-Length"] = String(result.body.byteLength);
  res.writeHead(result.status, headers);
  if (req.method === "HEAD") return res.end();
  res.end(Buffer.from(result.body));
}

export async function serveAppProxy(req, res, url) {
  if (preflight(req, res)) return;
  try {
    const target = targetFromAppProxy(url);
    assertProxyTarget(target);
    const addresses = await validateDns(target);
    const body = await readBody(req);
    const result = await proxyAppRequest({
      target,
      method: req.method,
      headers: req.headers,
      body,
      fetchImpl: createPinnedFetch(addresses, target.hostname),
    });
    await sendProxyResult(req, res, result);
  } catch (error) {
    const result = appProxyErrorResponse(error);
    res.writeHead(result.status, result.headers);
    res.end(Buffer.from(result.body));
  }
}

/* The optional ProxyKit fetch mode (Cloud browser engine). The key stays on
   the server; requests still go through the same private-host checks. */
export async function serveProxyKitProxy(req, res, url) {
  if (preflight(req, res)) return;
  const fetchImpl = createProxyKitFetch(process.env.STUDY_WIN_API_KEY);
  if (!fetchImpl) {
    res.writeHead(503, { "Content-Type": "application/json", "Cache-Control": "no-store" });
    res.end(JSON.stringify({ error: "The Cloud browser mode is not configured on this server." }));
    return;
  }
  try {
    const target = targetFromAppProxy(url, PROXYKIT_PROXY_PATH);
    assertProxyTarget(target);
    await validateDns(target);
    const body = await readBody(req);
    const result = await proxyAppRequest({
      target,
      method: req.method,
      headers: req.headers,
      body,
      proxyBase: PROXYKIT_PROXY_PATH,
      fetchImpl,
    });
    await sendProxyResult(req, res, result);
  } catch (error) {
    const result = appProxyErrorResponse(error);
    res.writeHead(result.status, result.headers);
    res.end(Buffer.from(result.body));
  }
}
