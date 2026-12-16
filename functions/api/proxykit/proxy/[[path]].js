import {
  AppProxyError,
  PROXYKIT_PROXY_PATH,
  appProxyErrorResponse,
  assertProxyTarget,
  createProxyKitFetch,
  proxyAppRequest,
  targetFromAppProxy,
} from "../../../../src/app-proxy-core.mjs";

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

  const apiKey = context.env?.STUDY_WIN_API_KEY || globalThis.process?.env?.STUDY_WIN_API_KEY;
  const fetchImpl = createProxyKitFetch(apiKey);
  if (!fetchImpl) {
    return response(
      JSON.stringify({ error: "The Cloud browser mode is not configured on this deployment." }),
      503,
      { "Content-Type": "application/json", "Cache-Control": "no-store" },
    );
  }

  try {
    const url = new URL(request.url);
    const target = targetFromAppProxy(url, PROXYKIT_PROXY_PATH);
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
      proxyBase: PROXYKIT_PROXY_PATH,
      fetchImpl,
    });
    return response(result.body, result.status, result.headers);
  } catch (error) {
    const result = appProxyErrorResponse(error);
    return response(result.body, result.status, result.headers);
  }
}
