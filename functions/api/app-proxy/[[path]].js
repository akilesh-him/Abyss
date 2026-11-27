import {
  AppProxyError,
  appProxyErrorResponse,
  assertProxyTarget,
  proxyAppRequest,
  targetFromAppProxy,
} from "../../../src/app-proxy-core.mjs";

const MAX_REQUEST_BYTES = 2 * 1024 * 1024;

function response(body, status, headers) {
  return new Response(body, { status, headers });
}

export async function onRequest(context) {
  const { request } = context;
  if (request.method === "OPTIONS") {
    return response(null, 204, {
      "Access-Control-Allow-Origin": "*",
      "Access-Control-Allow-Methods": "GET, HEAD, POST, PUT, PATCH, DELETE, OPTIONS",
      "Access-Control-Allow-Headers": "*",
      "Access-Control-Max-Age": "600",
    });
  }

  try {
    const url = new URL(request.url);
    const target = targetFromAppProxy(url);
    assertProxyTarget(target);
    let body;
    if (!["GET", "HEAD"].includes(request.method)) {
      const bytes = new Uint8Array(await request.arrayBuffer());
      if (bytes.byteLength > MAX_REQUEST_BYTES)
        throw new AppProxyError("Request body is too large.", 413);
      body = bytes;
    }
    const result = await proxyAppRequest({
      target,
      method: request.method,
      headers: Object.fromEntries(request.headers),
      body,
    });
    return response(result.body, result.status, result.headers);
  } catch (error) {
    const result = appProxyErrorResponse(error);
    return response(result.body, result.status, result.headers);
  }
}
