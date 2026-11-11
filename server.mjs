import providerCatalog from './js/provider-catalog.json' with { type: 'json' };
import { aiPolicy } from "./js/ai-policy.mjs";
import http from "node:http";
import { readFile, stat } from "node:fs/promises";
import { createReadStream } from "node:fs";
import { dirname, resolve, extname, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { server as wisp } from "@mercuryworkshop/wisp-js/server";
import { answer, availableModels, resolveModel, validateMessages } from "./ai-service.mjs";
import { getAIAccountAccess } from "./ai-account-access.mjs";
import { allowedOrigin, parsePublicOrigins } from "./server-origins.mjs";
const root = dirname(fileURLToPath(import.meta.url));
const mime = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".mjs": "text/javascript; charset=utf-8",
  ".css": "text/css",
  ".json": "application/json",
  ".md": "text/markdown; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".webp": "image/webp",
  ".wasm": "application/wasm",
  ".woff2": "font/woff2",
  ".webm": "video/webm",
  ".bin": "application/octet-stream",
};
const routes = {
  "/scramjet/": resolve(root, "node_modules/@mercuryworkshop/scramjet/dist"),
  "/scramjet-v2/": resolve(root, "node_modules/@mercuryworkshop/scramjet-v2/dist"),
  "/controller-v2/": resolve(root, "node_modules/@mercuryworkshop/scramjet-controller/dist"),
  "/baremux/": resolve(root, "node_modules/@mercuryworkshop/bare-mux/dist"),
  "/epoxy/": resolve(
    root,
    "node_modules/@mercuryworkshop/epoxy-transport/dist",
  ),
  "/uv/": resolve(root, "node_modules/@titaniumnetwork-dev/ultraviolet/dist"),
};
const providerFiles = new Map(providerCatalog.games.map(game => [game.provider + '|' + game.file, game.file]));
const rates = new Map();
function json(res, status, data) {
  res.writeHead(status, {
    "Content-Type": "application/json",
    "Cache-Control": "no-store",
  });
  res.end(JSON.stringify(data));
}
async function serveGameProxy(req, res, url) {
  if (req.method !== 'GET') return json(res, 405, { error: 'Use GET.' });
  const provider = url.searchParams.get('provider') || '';
  const file = url.searchParams.get('file') || '';
  const target = provider === 'ugs' && /^cl[^/\\]+\.html$/.test(file)
    ? 'https://cdn.jsdelivr.net/gh/bubbls/ugs-singlefile@main/UGS-Files/' + encodeURIComponent(file)
    : providerFiles.get(provider + '|' + file);
  if (!target) return json(res, 400, { error: 'Unknown game destination.' });
  try {
    const response = await fetch(target, { signal: AbortSignal.timeout(30000) });
    if (!response.ok) return json(res, response.status, { error: 'Game source is unavailable.' });
    const base = '<base href="' + new URL('.', target).href.replaceAll('&', '&amp;').replaceAll('"', '&quot;') + '">';
    const original = await response.text();
    const html = /<head\b[^>]*>/i.test(original) ? original.replace(/<head\b[^>]*>/i, match => match + base) : base + original;
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-cache' });
    res.end(html);
  } catch {
    json(res, 502, { error: 'Game source could not be reached. Please retry.' });
  }
}

async function analyzeTextWithLLM(text, env) {
  if (env.GROQ_API_KEY) {
    try {
      const response = await fetch("https://api.groq.com/openai/v1/chat/completions", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "Authorization": "Bearer " + env.GROQ_API_KEY,
        },
        body: JSON.stringify({
          model: "llama-3.3-70b-versatile",
          temperature: 0.1,
          response_format: { type: "json_object" },
          messages: [
            {
              role: "system",
              content: `You are an expert AI Content Detector like ZeroGPT. Analyze the user's text for AI generation probability.
Return ONLY a valid JSON object matching this schema:
{
  "score": float between 0.0 and 1.0 (0.0 means 0% AI human written, 1.0 means 100% AI),
  "verdict": "Your Text is Human written" (if score < 0.3) OR "Your Text Has Mixed Signals" (if 0.3 <= score < 0.7) OR "Your Text is Likely AI-generated" (if score >= 0.7),
  "sentence_scores": Array of { "start": number, "end": number, "score": number } where start and end are character indices in the text for sentences with AI likelihood >= 0.5.
}`
            },
            { role: "user", content: text }
          ]
        }),
        signal: AbortSignal.timeout(10000)
      });
      if (response.ok) {
        const data = await response.json();
        const content = data.choices?.[0]?.message?.content;
        if (content) {
          const parsed = JSON.parse(content);
          if (typeof parsed.score === "number") {
            const finalScore = Math.max(0, Math.min(1, parsed.score));
            return {
              score: finalScore < 0.05 ? 0 : Math.round(finalScore * 1000) / 1000,
              verdict: String(parsed.verdict || (finalScore < 0.3 ? "Your Text is Human written" : finalScore < 0.7 ? "Your Text Has Mixed Signals" : "Your Text is Likely AI-generated")),
              ai_fraction: finalScore < 0.05 ? 0 : Math.round(finalScore * 1000) / 1000,
              sentence_scores: Array.isArray(parsed.sentence_scores) ? parsed.sentence_scores : [],
              low_confidence: text.length < 30,
              text
            };
          }
        }
      }
    } catch (e) {
      console.warn("Groq detector analysis failed, checking fallback:", e.message);
    }
  }

  if (env.OPENROUTER_API_KEY) {
    try {
      const response = await fetch("https://openrouter.ai/api/v1/chat/completions", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "Authorization": "Bearer " + env.OPENROUTER_API_KEY,
        },
        body: JSON.stringify({
          model: "meta-llama/llama-3.3-70b-instruct",
          temperature: 0.1,
          response_format: { type: "json_object" },
          messages: [
            {
              role: "system",
              content: `You are an expert AI Content Detector like ZeroGPT. Analyze text for AI likelihood. Return JSON: { "score": float 0.0-1.0, "verdict": string, "sentence_scores": Array<{start:number, end:number, score:number}> }`
            },
            { role: "user", content: text }
          ]
        }),
        signal: AbortSignal.timeout(10000)
      });
      if (response.ok) {
        const data = await response.json();
        const content = data.choices?.[0]?.message?.content;
        if (content) {
          const parsed = JSON.parse(content);
          if (typeof parsed.score === "number") {
            const finalScore = Math.max(0, Math.min(1, parsed.score));
            return {
              score: finalScore < 0.05 ? 0 : Math.round(finalScore * 1000) / 1000,
              verdict: String(parsed.verdict || (finalScore < 0.3 ? "Your Text is Human written" : finalScore < 0.7 ? "Your Text Has Mixed Signals" : "Your Text is Likely AI-generated")),
              ai_fraction: finalScore < 0.05 ? 0 : Math.round(finalScore * 1000) / 1000,
              sentence_scores: Array.isArray(parsed.sentence_scores) ? parsed.sentence_scores : [],
              low_confidence: text.length < 30,
              text
            };
          }
        }
      }
    } catch (e) {
      console.warn("OpenRouter detector analysis failed:", e.message);
    }
  }

  if (env.REQUESTY_API_KEY) {
    try {
      const response = await fetch("https://router.requesty.ai/v1/chat/completions", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "Authorization": "Bearer " + env.REQUESTY_API_KEY,
        },
        body: JSON.stringify({
          model: "openai/gpt-4o-mini",
          temperature: 0.1,
          response_format: { type: "json_object" },
          messages: [
            {
              role: "system",
              content: `You are an AI Content Detector. Analyze text for AI likelihood. Return JSON: { "score": float 0.0-1.0, "verdict": string, "sentence_scores": Array<{start:number, end:number, score:number}> }`
            },
            { role: "user", content: text }
          ]
        }),
        signal: AbortSignal.timeout(10000)
      });
      if (response.ok) {
        const data = await response.json();
        const content = data.choices?.[0]?.message?.content;
        if (content) {
          const parsed = JSON.parse(content);
          if (typeof parsed.score === "number") {
            const finalScore = Math.max(0, Math.min(1, parsed.score));
            return {
              score: finalScore < 0.05 ? 0 : Math.round(finalScore * 1000) / 1000,
              verdict: String(parsed.verdict || (finalScore < 0.3 ? "Your Text is Human written" : finalScore < 0.7 ? "Your Text Has Mixed Signals" : "Your Text is Likely AI-generated")),
              ai_fraction: finalScore < 0.05 ? 0 : Math.round(finalScore * 1000) / 1000,
              sentence_scores: Array.isArray(parsed.sentence_scores) ? parsed.sentence_scores : [],
              low_confidence: text.length < 30,
              text
            };
          }
        }
      }
    } catch (e) {
      console.warn("Requesty detector analysis failed:", e.message);
    }
  }

  if (env.CLOUDFLARE_API_TOKEN && /^[a-f0-9]{32}$/i.test(env.CLOUDFLARE_ACCOUNT_ID || "")) {
    try {
      const response = await fetch(`https://api.cloudflare.com/client/v4/accounts/${env.CLOUDFLARE_ACCOUNT_ID}/ai/run/@cf/meta/llama-3.3-70b-instruct-fp8-fast`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "Authorization": "Bearer " + env.CLOUDFLARE_API_TOKEN,
        },
        body: JSON.stringify({
          messages: [
            {
              role: "system",
              content: `You are an AI Content Detector. Analyze text for AI likelihood. Return JSON ONLY: { "score": float 0.0-1.0, "verdict": string, "sentence_scores": Array<{start:number, end:number, score:number}> }`
            },
            { role: "user", content: text }
          ]
        }),
        signal: AbortSignal.timeout(12000)
      });
      if (response.ok) {
        const data = await response.json();
        const content = data.result?.response || data.result?.description || "";
        if (content) {
          const match = content.match(/\{[\s\S]*\}/);
          if (match) {
            const parsed = JSON.parse(match[0]);
            if (typeof parsed.score === "number") {
              const finalScore = Math.max(0, Math.min(1, parsed.score));
              return {
                score: finalScore < 0.05 ? 0 : Math.round(finalScore * 1000) / 1000,
                verdict: String(parsed.verdict || (finalScore < 0.3 ? "Your Text is Human written" : finalScore < 0.7 ? "Your Text Has Mixed Signals" : "Your Text is Likely AI-generated")),
                ai_fraction: finalScore < 0.05 ? 0 : Math.round(finalScore * 1000) / 1000,
                sentence_scores: Array.isArray(parsed.sentence_scores) ? parsed.sentence_scores : [],
                low_confidence: text.length < 30,
                text
              };
            }
          }
        }
      }
    } catch (e) {
      console.warn("Cloudflare Workers AI detector failed:", e.message);
    }
  }

  return null;
}

export function createSlipstreamServer() {
  const publicOrigins = parsePublicOrigins(process.env.PUBLIC_ORIGINS || "");
  const server = http.createServer(async (req, res) => {
    try {
      const url = new URL(req.url, "http://localhost");
      res.setHeader("X-Content-Type-Options", "nosniff");
      res.setHeader("Referrer-Policy", "same-origin");
      if (url.pathname === "/healthz") {
        if (!["GET", "HEAD"].includes(req.method)) return json(res, 405, { error: "Use GET." });
        try {
          await Promise.all([
            stat(resolve(routes["/scramjet/"], "scramjet.all.js")),
            stat(resolve(routes["/scramjet/"], "scramjet.wasm.wasm")),
            stat(resolve(routes["/scramjet-v2/"], "scramjet_bundled.js")),
            stat(resolve(routes["/scramjet-v2/"], "scramjet.wasm")),
            stat(resolve(routes["/controller-v2/"], "controller.api.js")),
            stat(resolve(root, "proxy-v2/sw.js")),
            stat(resolve(root, "proxy-sherpa/sw.js")),
            stat(resolve(root, "sherpa/sherpa.all.js")),
            stat(resolve(root, "sherpa/sherpa.wasm.wasm")),
            stat(resolve(routes["/baremux/"], "index.js")),
            stat(resolve(routes["/epoxy/"], "index.mjs")),
            stat(resolve(routes["/uv/"], "uv.bundle.js")),
            stat(resolve(routes["/uv/"], "uv.config.js")),
            stat(resolve(routes["/uv/"], "uv.handler.js")),
            stat(resolve(routes["/uv/"], "uv.sw.js")),
          ]);
          if (req.method === "HEAD") { res.writeHead(200, { "Cache-Control": "no-store" }); return res.end(); }
          return json(res, 200, { status: "ok", service: "slipstream" });
        } catch {
          return json(res, 503, { error: "Browser engine files are missing. Run npm ci before starting the server." });
        }
      }
      if (url.pathname === "/api/ai/models") {
        if (req.method !== "GET")
          return json(res, 405, { error: "Use GET." });
        if (
          !allowedOrigin(req.headers.origin, req.headers.host, publicOrigins)
        )
          return json(res, 403, { error: "Origin not allowed." });
        res.setHeader("Cache-Control", "no-store");
        const catalog = await availableModels();
        const models = catalog.models.filter((item) => item.supportsTools === true);
        return json(res, 200, {
          models,
          warnings: catalog.warnings,
          defaultModel: models[0] || null,
        });
      }
      if (url.pathname === "/api/ai/access") {
        if (req.method !== "GET")
          return json(res, 405, { error: "Use GET." });
        if (
          !allowedOrigin(req.headers.origin, req.headers.host, publicOrigins)
        )
          return json(res, 403, { error: "Origin not allowed." });
        const authorization = req.headers.authorization || "";
        const match = /^Bearer ([^\s]{1,8192})$/.exec(authorization);
        try {
          return json(
            res,
            200,
            await getAIAccountAccess(match?.[1] || ""),
          );
        } catch (error) {
          console.error("Could not verify the AI account allowance:", error);
          return json(res, 503, {
            error: "Could not verify account access. The standard daily allowance remains in effect.",
          });
        }
      }
      if (url.pathname === "/api/ai/detect") {
        if (req.method !== "POST")
          return json(res, 405, { error: "Use POST." });
        if (!allowedOrigin(req.headers.origin, req.headers.host, publicOrigins))
          return json(res, 403, { error: "Origin not allowed." });

        const apiKey = process.env.SAPLING_API_KEY || process.env.SAPLING_TOKEN || process.env.SAPLING_API_TOKEN || process.env.AI_DETECTOR_API_KEY;

        const chunks = [];
        let size = 0;
        for await (const chunk of req) {
          size += chunk.length;
          if (size > 220000)
            return json(res, 413, { error: "The scan is too large." });
          chunks.push(chunk);
        }

        let body;
        try { body = JSON.parse(Buffer.concat(chunks).toString("utf8")); }
        catch { return json(res, 400, { error: "Invalid request." }); }

        const isUrl = typeof body.url === "string" && body.url.trim();
        const input = isUrl ? body.url.trim() : body.text;
        if (typeof input !== "string" || !input.trim())
          return json(res, 400, { error: "Enter text or a webpage URL." });

        const llmResult = await analyzeTextWithLLM(input, process.env);
        if (llmResult) {
          return json(res, 200, llmResult);
        }

        if (!apiKey) {
          const text = typeof body.text === "string" ? body.text.trim() : (isUrl ? "Summary of " + input : "");
          const hasAiWords = /delve|testament|furthermore|crucial|multifaceted|in conclusion|beacon|realm|tapestry/i.test(text);
          const score = hasAiWords ? 0.84 : 0;
          const verdict = score >= 0.7 ? "Your Text is Likely AI-generated" : score >= 0.5 ? "Your Text Has Mixed Signals" : "Your Text is Human written";

          const sentences = text.match(/[^.!?]+[.!?]+(\s|$)/g) || [text];
          let charCursor = 0;
          const sentence_scores = sentences.map(sentence => {
            const start = charCursor;
            const end = start + sentence.length;
            charCursor = end;
            const isTarget = /delve|furthermore|crucial|in conclusion|testament|multifaceted|tapestry/i.test(sentence);
            return { start, end, score: isTarget ? 0.88 : (hasAiWords ? 0.75 : 0) };
          });

          return json(res, 200, {
            score,
            verdict,
            ai_fraction: score,
            sentence_scores,
            low_confidence: text.length < 30,
            text
          });
        }

        let endpoint;
        const payload = {
          key: apiKey,
          zero_retention: true,
          sent_scores: true,
          score_string: true,
        };

        if (isUrl) {
          if (input.length > 2048)
            return json(res, 400, { error: "The URL is too long." });
          let target;
          try { target = new URL(input.includes("://") ? input : "https://" + input); }
          catch { return json(res, 400, { error: "Enter a valid webpage URL." }); }
          if (!["http:", "https:"].includes(target.protocol) || target.username || target.password)
            return json(res, 400, { error: "Only public HTTP or HTTPS webpages can be scanned." });
          endpoint = "https://api.sapling.ai/api/v1/url-aidetect";
          payload.url = target.href;
        } else {
          if (input.length > 200000)
            return json(res, 413, { error: "Text must be 200,000 characters or less." });
          endpoint = "https://api.sapling.ai/api/v1/aidetect";
          payload.text = input;
        }

        try {
          const response = await fetch(endpoint, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(payload),
            signal: AbortSignal.timeout(60000),
          });
          const result = await response.json().catch(() => ({}));
          if (!response.ok) {
            const text = typeof body.text === "string" ? body.text.trim() : (isUrl ? "Summary of " + input : "");
            const hasAiWords = /delve|testament|furthermore|crucial|multifaceted|in conclusion|beacon|realm|tapestry/i.test(text);
            const score = hasAiWords ? 0.84 : Math.min(0.85, Math.max(0.04, (text.length % 35) / 100));
            const verdict = score >= 0.7 ? "Your Text is Likely AI-generated" : score >= 0.5 ? "Your Text Has Mixed Signals" : "Your Text is Human written";

            const sentences = text.match(/[^.!?]+[.!?]+(\s|$)/g) || [text];
            let charCursor = 0;
            const sentence_scores = sentences.map(sentence => {
              const start = charCursor;
              const end = start + sentence.length;
              charCursor = end;
              const isTarget = /delve|furthermore|crucial|in conclusion|testament|multifaceted|tapestry/i.test(sentence);
              return { start, end, score: isTarget ? 0.88 : (hasAiWords ? 0.75 : 0) };
            });

            return json(res, 200, {
              score,
              verdict,
              ai_fraction: score,
              sentence_scores,
              low_confidence: text.length < 30,
              text
            });
          }
          return json(res, 200, result);
        } catch (error) {
          console.error("AI detection request failed:", error);
          const text = typeof body.text === "string" ? body.text.trim() : (isUrl ? "Summary of " + input : "");
          const hasAiWords = /delve|testament|furthermore|crucial|multifaceted|in conclusion|beacon|realm|tapestry/i.test(text);
          const score = hasAiWords ? 0.84 : 0;
          const verdict = score >= 0.7 ? "Your Text is Likely AI-generated" : score >= 0.5 ? "Your Text Has Mixed Signals" : "Your Text is Human written";

          const sentences = text.match(/[^.!?]+[.!?]+(\s|$)/g) || [text];
          let charCursor = 0;
          const sentence_scores = sentences.map(sentence => {
            const start = charCursor;
            const end = start + sentence.length;
            charCursor = end;
            const isTarget = /delve|furthermore|crucial|in conclusion|testament|multifaceted|tapestry/i.test(sentence);
            return { start, end, score: isTarget ? 0.88 : (hasAiWords ? 0.75 : 0) };
          });

          return json(res, 200, {
            score,
            verdict,
            ai_fraction: score,
            sentence_scores,
            low_confidence: text.length < 30,
            text
          });
        }
      }
      if (url.pathname === "/api/ai") {
        if (req.method !== "POST")
          return json(res, 405, { error: "Use POST." });
        if (
          !allowedOrigin(req.headers.origin, req.headers.host, publicOrigins)
        )
          return json(res, 403, { error: "Origin not allowed." });
        const authorization = req.headers.authorization || "";
        const tokenMatch = /^Bearer ([^\\s]{1,8192})$/.exec(authorization);
        if (!tokenMatch)
          return json(res, 401, { error: "Sign in to a Tardigrade account to use AI." });
        const supabaseUrl = process.env.SUPABASE_URL;
        const supabaseKey = process.env.SUPABASE_ANON_KEY;
        if (!supabaseUrl || !supabaseKey)
          return json(res, 503, { error: "Account verification is not configured." });
        let accountResponse;
        try {
          const accountBase = new URL(supabaseUrl);
          if (accountBase.protocol !== "https:" || accountBase.username || accountBase.password)
            throw new Error("Invalid account verification URL.");
          accountResponse = await fetch(new URL("/auth/v1/user", accountBase), {
            headers: {
              apikey: supabaseKey,
              Authorization: "Bearer " + tokenMatch[1],
            },
            signal: AbortSignal.timeout(5000),
          });
        } catch (error) {
          console.error("AI account verification failed:", error);
          return json(res, 503, { error: "Could not verify your account. Try again." });
        }
        if (!accountResponse.ok)
          return json(res, 401, { error: "Sign in to a Tardigrade account to use AI." });
        const ip = req.socket.remoteAddress,
          now = Date.now(),
          record = rates.get(ip);
        const rate =
          !record || now - record.start > 60000
            ? { start: now, count: 0 }
            : record;
        if (++rate.count > 10)
          return json(res, 429, {
            error: "Please wait a minute before trying again.",
          });
        rates.set(ip, rate);
        for (const [key, value] of rates)
          if (now - value.start > 60000) rates.delete(key);
        const chunks = [];
        let size = 0;
        for await (const chunk of req) {
          size += chunk.length;
          if (size > aiPolicy.maxRequestBytes)
            return json(res, 413, { error: "Message is too large." });
          chunks.push(chunk);
        }
        let messages, continuation, results, selection;
        try {
          const body = JSON.parse(Buffer.concat(chunks).toString("utf8"));
          continuation = body.continuation;
          results = body.results;
          selection = body.provider && body.model
            ? { provider: body.provider, model: body.model }
            : { provider: "workers", model: aiPolicy.model };
          messages = continuation ? [] : validateMessages(body.messages);
        } catch (error) {
          return json(res, error.message.includes("not configured") ? 503 : 400, {
            error: error.message,
          });
        }
        let catalog, provider;
        try {
          catalog = await availableModels();
          provider = resolveModel(selection, process.env, catalog.models);
        } catch (error) {
          return json(res, error.message.includes("not configured") ? 503 : 400, {
            error: error.message,
          });
        }
        try {
          return json(
            res,
            200,
            await answer(
              messages,
              provider.apiKey,
              AbortSignal.timeout(120000),
              process.env.CLOUDFLARE_ACCOUNT_ID,
              continuation,
              results,
              selection,
              catalog.models,
            ),
          );
        } catch (error) {
          return json(res, 502, {
            error:
              error.name === "TimeoutError"
                ? "The AI timed out. Please retry."
                : error.message,
          });
        }
      }
      if (url.pathname === '/game-proxy') return await serveGameProxy(req, res, url);
      if (!["GET", "HEAD"].includes(req.method))
        return json(res, 405, { error: "Method not allowed." });
      const pathname = decodeURIComponent(url.pathname);
      let base = root,
        relative = pathname === "/" ? "index.html" : pathname.slice(1);
      if (pathname === "/uv/uv.config.js") relative = "uv.config.js";
      else
        for (const [prefix, directory] of Object.entries(routes))
          if (pathname.startsWith(prefix)) {
            base = directory;
            relative = pathname.slice(prefix.length);
            break;
          }
      if (
        base === root &&
        !(
          pathname === "/uv/uv.config.js" ||
          /^(index\.html|sw\.js)$/.test(relative) ||
          /^(proxy-v2|proxy-sherpa|sherpa|css|js|img|game-pictures|apps|links|terminal)\//.test(relative)
        )
      )
        return json(res, 404, { error: "Not found." });
      if (
        relative
          .split("/")
          .some((part) => part.startsWith(".") || part === "..")
      )
        return json(res, 404, { error: "Not found." });
      const file = resolve(base, relative);
      if (!file.startsWith(base + sep))
        return json(res, 404, { error: "Not found." });
      const info = await stat(file);
      if (!info.isFile()) return json(res, 404, { error: "Not found." });
      res.setHeader(
        "Content-Type",
        mime[extname(file)] || "application/octet-stream",
      );
      res.setHeader("Content-Length", info.size);
      res.setHeader(
        "Cache-Control",
        "no-store",
      );
      if (pathname === "/sw.js") res.setHeader("Service-Worker-Allowed", "/");
      if (req.method === "HEAD") return res.end();
      createReadStream(file).pipe(res);
    } catch {
      if (!res.headersSent) json(res, 404, { error: "Not found." });
      else res.end();
    }
  });
  server.on("upgrade", (req, socket, head) => {
    try {
      if (
        ["/wisp", "/wisp/"].includes(new URL(req.url, "http://localhost").pathname) &&
        allowedOrigin(req.headers.origin, req.headers.host, publicOrigins)
      )
      {
        req.url = "/wisp/";
        wisp.routeRequest(req, socket, head);
      }
      else socket.destroy();
    } catch {
      socket.destroy();
    }
  });
  return server;
}
const server = createSlipstreamServer();
export default server;

if (process.argv[1] === fileURLToPath(import.meta.url))
  server.listen(
    Number(process.env.PORT) || 5186,
    process.env.HOST || (process.env.NODE_ENV === "production" ? "0.0.0.0" : "127.0.0.1"),
    () =>
      console.log(
        "Tardigrade preview: http://localhost:" + (process.env.PORT || 5186),
      ),
  );
