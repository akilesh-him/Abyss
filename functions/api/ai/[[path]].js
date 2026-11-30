import { aiPolicy } from "../../../static/ai/ai-policy.mjs";
import {
  answer,
  availableModels,
  resolveModel,
  validateMessages,
} from "../../../src/ai-service.mjs";
import { getAIAccountAccess } from "../../../src/ai-account-access.mjs";
import { isAllowedAIOrigin } from "../../../static/ai/ai-api-config.mjs";

const rates = new Map();

function json(data, status = 200, origin) {
  const headers = {
    "Cache-Control": "no-store",
    Vary: "Origin",
  };
  if (origin) {
    headers["Access-Control-Allow-Origin"] = origin;
    headers["Access-Control-Allow-Methods"] = "GET, POST, OPTIONS";
    headers["Access-Control-Allow-Headers"] = "Authorization, Content-Type";
    headers["Access-Control-Max-Age"] = "600";
  }
  return Response.json(data, {
    status,
    headers,
  });
}

function allowedOrigin(request, url) {
  const origin = request.headers.get("Origin");
  return !origin || origin === url.origin || isAllowedAIOrigin(origin);
}

function rateLimited(request) {
  const now = Date.now();
  const ip = request.headers.get("CF-Connecting-IP") || "unknown";
  const record = rates.get(ip);
  const rate = !record || now - record.start > 60_000
    ? { start: now, count: 0 }
    : record;
  if (++rate.count > 10) return true;
  rates.set(ip, rate);
  for (const [key, value] of rates)
    if (now - value.start > 60_000) rates.delete(key);
  return false;
}

async function handleRequest({ request, env }) {
  const url = new URL(request.url);
  const path = url.pathname;
  const origin = request.headers.get("Origin");
  const corsOrigin = allowedOrigin(request, url) ? origin : undefined;
  if (!["/api/ai", "/api/ai/models", "/api/ai/access"].includes(path))
    return json({ error: "Not found." }, 404, corsOrigin);
  if (!allowedOrigin(request, url))
    return json({ error: "Origin not allowed." }, 403);
  if (request.method === "OPTIONS")
    return new Response(null, {
      status: 204,
      headers: {
        "Access-Control-Allow-Origin": origin || url.origin,
        "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
        "Access-Control-Allow-Headers": "Authorization, Content-Type",
        "Access-Control-Max-Age": "600",
        "Cache-Control": "no-store",
        Vary: "Origin",
      },
    });

  if (path === "/api/ai/models") {
    if (request.method !== "GET")
      return json({ error: "Use GET." }, 405, origin);
    const catalog = await availableModels(env);
    const models = catalog.models.filter((item) => item.supportsTools === true);
    return json({
      models,
      warnings: catalog.warnings,
      defaultModel: models[0] || null,
    }, 200, origin);
  }

  if (path === "/api/ai/access") {
    if (request.method !== "GET")
      return json({ error: "Use GET." }, 405, origin);
    const authorization = request.headers.get("Authorization") || "";
    const match = /^Bearer\s+(.+)$/i.exec(authorization);
    try {
      return json(await getAIAccountAccess(match?.[1] || "", env), 200, origin);
    } catch (error) {
      console.error("Could not verify the AI account allowance:", error);
      return json({
        error: "Could not verify account access. The standard daily allowance remains in effect.",
      }, 503, origin);
    }
  }

  if (request.method !== "POST")
    return json({ error: "Use POST." }, 405, origin);
  if (rateLimited(request))
    return json({ error: "Please wait a minute before trying again." }, 429, origin);

  let body;
  try {
    const bytes = await request.arrayBuffer();
    if (bytes.byteLength > aiPolicy.maxRequestBytes)
      return json({ error: "Message is too large." }, 413, origin);
    body = JSON.parse(new TextDecoder().decode(bytes));
  } catch (error) {
    return json({ error: error.message || "Invalid request." }, 400, origin);
  }

  let responseFormat;
  try {
    responseFormat = normalizeResponseFormat(body.response_format);
  } catch (error) {
    return json({ error: error.message }, 400, origin);
  }

  let messages;
  let selection;
  try {
    selection = body.provider && body.model
      ? { provider: body.provider, model: body.model }
      : { provider: "workers", model: aiPolicy.model };
    messages = body.continuation ? [] : validateMessages(body.messages);
  } catch (error) {
    return json({ error: error.message }, /not configured/i.test(error.message) ? 503 : 400, origin);
  }

  let catalog;
  let provider;
  try {
    catalog = await availableModels(env);
    provider = resolveModel(selection, env, catalog.models);
  } catch (error) {
    return json({ error: error.message }, /not configured/i.test(error.message) ? 503 : 400, origin);
  }

  try {
    return json(await answer(
      messages,
      provider.apiKey,
      AbortSignal.timeout(120_000),
      env.CLOUDFLARE_ACCOUNT_ID,
      body.continuation,
      body.results,
      selection,
      catalog.models,
      env,
      responseFormat,
    ), 200, origin);
  } catch (error) {
    return json({
      error: error.name === "TimeoutError"
        ? "The AI timed out. Please retry."
        : error.message,
    }, 502, origin);
  }
}

function normalizeResponseFormat(value) {
  if (value === undefined) return undefined;
  if (
    typeof value !== "object" ||
    value === null ||
    Array.isArray(value) ||
    value.type !== "json_schema" ||
    typeof value.json_schema !== "object" ||
    value.json_schema === null ||
    Array.isArray(value.json_schema) ||
    typeof value.json_schema.name !== "string" ||
    value.json_schema.name.trim() === "" ||
    value.json_schema.strict !== true ||
    typeof value.json_schema.schema !== "object" ||
    value.json_schema.schema === null ||
    Array.isArray(value.json_schema.schema)
  ) {
    throw new Error(
      "Invalid response_format. Use { type: 'json_schema', json_schema: { name, strict: true, schema: {...} } }.",
    );
  }
  return value;
}

export function onRequest(context) {
  return handleRequest(context).catch((error) => {
    console.error("Cloudflare Pages AI request failed:", error);
    return json({ error: "The AI service is temporarily unavailable." }, 500, context.request.headers.get("Origin"));
  });
}
