import { aiPolicy } from "../../../js/ai-policy.mjs";
import {
  answer,
  availableModels,
  resolveModel,
  validateMessages,
} from "../../../ai-service.mjs";
import { getAIAccountAccess } from "../../../ai-account-access.mjs";

const rates = new Map();

function json(data, status = 200) {
  return Response.json(data, {
    status,
    headers: { "Cache-Control": "no-store" },
  });
}

function allowedOrigin(request, url) {
  const origin = request.headers.get("Origin");
  return !origin || origin === url.origin;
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
  if (!["/api/ai", "/api/ai/models", "/api/ai/access"].includes(path))
    return json({ error: "Not found." }, 404);
  if (!allowedOrigin(request, url))
    return json({ error: "Origin not allowed." }, 403);

  if (path === "/api/ai/models") {
    if (request.method !== "GET")
      return json({ error: "Use GET." }, 405);
    const catalog = await availableModels(env);
    const models = catalog.models.filter((item) => item.supportsTools === true);
    return json({
      models,
      warnings: catalog.warnings,
      defaultModel: models[0] || null,
    });
  }

  if (path === "/api/ai/access") {
    if (request.method !== "GET")
      return json({ error: "Use GET." }, 405);
    const authorization = request.headers.get("Authorization") || "";
    const match = /^Bearer\s+(.+)$/i.exec(authorization);
    try {
      return json(await getAIAccountAccess(match?.[1] || "", env));
    } catch (error) {
      console.error("Could not verify the AI account allowance:", error);
      return json({
        error: "Could not verify account access. The standard daily allowance remains in effect.",
      }, 503);
    }
  }

  if (request.method !== "POST")
    return json({ error: "Use POST." }, 405);
  if (rateLimited(request))
    return json({ error: "Please wait a minute before trying again." }, 429);

  let body;
  try {
    const bytes = await request.arrayBuffer();
    if (bytes.byteLength > aiPolicy.maxRequestBytes)
      return json({ error: "Message is too large." }, 413);
    body = JSON.parse(new TextDecoder().decode(bytes));
  } catch (error) {
    return json({ error: error.message || "Invalid request." }, 400);
  }

  let messages;
  let selection;
  try {
    selection = body.provider && body.model
      ? { provider: body.provider, model: body.model }
      : { provider: "workers", model: aiPolicy.model };
    messages = body.continuation ? [] : validateMessages(body.messages);
  } catch (error) {
    return json({ error: error.message }, /not configured/i.test(error.message) ? 503 : 400);
  }

  let catalog;
  let provider;
  try {
    catalog = await availableModels(env);
    provider = resolveModel(selection, env, catalog.models);
  } catch (error) {
    return json({ error: error.message }, /not configured/i.test(error.message) ? 503 : 400);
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
    ));
  } catch (error) {
    return json({
      error: error.name === "TimeoutError"
        ? "The AI timed out. Please retry."
        : error.message,
    }, 502);
  }
}

export function onRequest(context) {
  return handleRequest(context).catch((error) => {
    console.error("Cloudflare Pages AI request failed:", error);
    return json({ error: "The AI service is temporarily unavailable." }, 500);
  });
}
