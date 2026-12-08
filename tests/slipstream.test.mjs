import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import vm from "node:vm";
import { createSlipstreamServer } from "../src/server.mjs";
import {
  availableModels,
  resolveModel,
  validateMessages,
  answer,
  model,
} from "../src/ai-service.mjs";
import { aiPolicy } from "../static/ai/ai-policy.mjs";
test("AI uses the selected Workers AI vision and tool model", () => {
  assert.equal(model, "@cf/google/gemma-4-26b-a4b-it");
});
test("AI reports empty provider completions instead of returning a fake answer", async () => {
  const original = globalThis.fetch;
  globalThis.fetch = async () => Response.json({
    choices: [{ message: { role: "assistant", content: null }, finish_reason: "stop" }],
  });
  try {
    await assert.rejects(
      () => answer(
        [{ role: "user", content: "Review this screen." }],
        "cloudflare-test",
        undefined,
        "0123456789abcdef0123456789abcdef",
        undefined,
        undefined,
        { provider: "workers", model },
        aiPolicy.models,
      ),
      /The AI model returned no text \(finish reason: stop\)\. Try again or choose another model\./,
    );
  } finally {
    globalThis.fetch = original;
  }
});
test("AI extracts text from multimodal completion content blocks", async () => {
  const original = globalThis.fetch;
  globalThis.fetch = async () => Response.json({
    choices: [{
      message: {
        role: "assistant",
        content: [{ type: "text", text: "  Click Settings next.  " }],
      },
    }],
  });
  try {
    const result = await answer(
      [{ role: "user", content: "Review this screen." }],
      "cloudflare-test",
      undefined,
      "0123456789abcdef0123456789abcdef",
      undefined,
      undefined,
      { provider: "workers", model },
      aiPolicy.models,
    );
    assert.equal(result.content, "Click Settings next.");
  } finally {
    globalThis.fetch = original;
  }
});
test("AI model picker only exposes configured providers and excludes unsupported models", async () => {
  const { models: options } = await availableModels({
    CLOUDFLARE_API_TOKEN: "cloudflare-test",
    CLOUDFLARE_ACCOUNT_ID: "0123456789abcdef0123456789abcdef",
    GROQ_API_KEY: "groq-test",
    AI_GATEWAY_API_KEY: "gateway-test",
  }, { discover: false });
  assert.ok(options.some((item) => item.provider === "workers"));
  assert.ok(!options.some((item) => item.provider === "workers" && item.id === "@cf/meta/llama-3.1-8b-instruct"));
  assert.ok(options.some((item) => item.provider === "workers" && item.id === "@cf/meta/llama-3.3-70b-instruct-fp8-fast"));
  assert.ok(options.some((item) => item.provider === "groq" && item.id === "openai/gpt-oss-120b"));
  assert.ok(options.some((item) => item.provider === "groq" && item.id === "openai/gpt-oss-20b"));
  assert.ok(options.some((item) => item.provider === "groq" && item.id === "qwen/qwen3.8-27b" && item.supportsVision));
  assert.ok(options.some((item) => item.provider === "vercel" && item.id === "moonshotai/kimi-k3"));
  assert.ok(options.some((item) => item.provider === "vercel" && item.id === "anthropic/claude-sonnet-4"));
  assert.equal(
    (await availableModels({ AI_GATEWAY_API_KEY: "gateway-test" }, { discover: false })).models[0].provider,
    "vercel",
  );
  assert.equal(
    (await availableModels({ GROQ_API_KEY: "groq-test" }, { discover: false })).models[0].provider,
    "groq",
  );
  assert.equal((await availableModels({}, { discover: false })).models.length, 0);
  assert.throws(
    () => resolveModel({ provider: "vercel", model: "arbitrary/model" }, { AI_GATEWAY_API_KEY: "test" }),
    /supported AI model/,
  );
  assert.throws(
    () => resolveModel({ provider: "groq", model: "openai/gpt-oss-120b" }, {}),
    /GROQ_API_KEY/,
  );
});
test("AI discovers active chat models only and records provider capabilities", async () => {
  const original = globalThis.fetch;
  globalThis.fetch = async (url) => {
    if (String(url).startsWith("https://api.groq.com/"))
      return Response.json({
        data: [
          { id: "qwen/qwen3.8-27b", active: true },
          { id: "whisper-large-v3", active: true },
          { id: "canopylabs/orpheus-v1-english", active: true },
          { id: "allam-2-7b", active: true },
          { id: "llama3-8b-8192", active: true },
          { id: "llama-3.3-70b-versatile", active: true },
        ],
      });
    assert.match(String(url), /task=Text\+Generation/);
    return Response.json({
      success: true,
      result: [
        {
          id: "@cf/test/chat-tools",
          task: { name: "Text Generation" },
          properties: { function_calling: true, vision: true },
        },
        {
          id: "@cf/test/embeddings",
          task: { name: "Text Embeddings" },
        },
        {
          id: "@cf/meta/llama-3.1-8b-instruct",
          task: { name: "Text Generation" },
        },
      ],
    });
  };
  try {
    const catalog = await availableModels(
      {
        CLOUDFLARE_API_TOKEN: "cloudflare-test",
        CLOUDFLARE_ACCOUNT_ID: "0123456789abcdef0123456789abcdef",
        GROQ_API_KEY: "groq-test",
      },
      { refresh: true },
    );
    assert.ok(catalog.models.some((item) => item.id === "@cf/test/chat-tools" && item.supportsTools && item.supportsVision));
    assert.ok(catalog.models.some((item) => item.id === "qwen/qwen3.8-27b" && item.provider === "groq" && item.supportsVision && item.supportsTools));
    assert.ok(catalog.models.some((item) => item.id === "allam-2-7b" && !item.supportsTools));
    assert.ok(!catalog.models.some((item) => item.id === "whisper-large-v3"));
    assert.ok(!catalog.models.some((item) => item.id === "canopylabs/orpheus-v1-english"));
    assert.ok(!catalog.models.some((item) => item.id === "llama-3.3-70b-versatile"));
    assert.ok(!catalog.models.some((item) => item.id === "llama3-8b-8192"));
    assert.ok(!catalog.models.some((item) => item.id === "@cf/test/embeddings"));
    assert.ok(!catalog.models.some((item) => item.id === "@cf/meta/llama-3.1-8b-instruct"));
  } finally {
    globalThis.fetch = original;
  }
});
test("OpenRouter discovery lists only free variants and marks image/tool support", async () => {
  const original = globalThis.fetch;
  globalThis.fetch = async (url, options) => {
    assert.equal(String(url), "https://openrouter.ai/api/v1/models");
    assert.equal(options.headers.Authorization, "Bearer openrouter-test");
    return Response.json({
      data: [
        {
          id: "provider/vision-free:free",
          name: "Vision Model (Free)",
          architecture: { input_modalities: ["text", "image"] },
          supported_parameters: ["tools", "tool_choice", "response_format"],
        },
        {
          id: "provider/text-free:free",
          name: "Text Model Free",
          architecture: { input_modalities: ["text"] },
          supported_parameters: ["response_format"],
        },
        {
          id: "provider/paid-model",
          name: "Paid Model",
          architecture: { input_modalities: ["text", "image"] },
          supported_parameters: ["tools"],
        },
      ],
    });
  };
  try {
    const catalog = await availableModels(
      { OPENROUTER_API_KEY: "openrouter-test" },
      { refresh: true },
    );
    assert.deepEqual(
      catalog.models.map((item) => item.id),
      ["provider/vision-free:free", "provider/text-free:free"],
    );
    assert.equal(catalog.models[0].supportsVision, true);
    assert.equal(catalog.models[0].supportsTools, true);
    assert.equal(catalog.models[0].supportsStructuredOutputs, true);
    assert.equal(catalog.models[1].supportsVision, false);
    assert.equal(catalog.models[1].supportsStructuredOutputs, true);
    assert.doesNotMatch(catalog.models[0].name, /Free/i);
    assert.doesNotMatch(catalog.models[0].name, /\(\s*\)/);
    assert.doesNotMatch(catalog.models[0].name, /OpenRouter/);
  } finally {
    globalThis.fetch = original;
  }
});

test("OpenRouter sends selected free model with its server-side key", async () => {
  const original = globalThis.fetch;
  globalThis.fetch = async (url, options) => {
    assert.equal(url, "https://openrouter.ai/api/v1/chat/completions");
    assert.equal(options.headers.Authorization, "Bearer openrouter-test");
    const body = JSON.parse(options.body);
    assert.equal(body.model, "provider/vision-free:free");
    assert.ok(body.messages.some((message) =>
      Array.isArray(message.content) &&
      message.content.some((part) => part.type === "image_url"),
    ));
    return Response.json({
      choices: [{
        message: { role: "assistant", content: "The screenshot shows a settings page." },
      }],
    });
  };
  try {
    const result = await answer(
      [{
        role: "user",
        content: [
          { type: "text", text: "Describe this screen." },
          { type: "image_url", image_url: { url: "data:image/png;base64,YQ==" } },
        ],
      }],
      "openrouter-test",
      undefined,
      "",
      undefined,
      undefined,
      { provider: "openrouter", model: "provider/vision-free:free" },
      [{
        provider: "openrouter",
        id: "provider/vision-free:free",
        name: "Vision Model Free",
        supportsTools: true,
        supportsVision: true,
      }],
    );
    assert.match(result.content, /settings page/);
    assert.equal(result.provider, "openrouter");
  } finally {
    globalThis.fetch = original;
  }
});

test("OpenRouter sends response_format for structured output when the model supports it", async () => {
  const original = globalThis.fetch;
  globalThis.fetch = async (url, options) => {
    assert.equal(url, "https://openrouter.ai/api/v1/chat/completions");
    assert.equal(options.headers.Authorization, "Bearer openrouter-test");
    const body = JSON.parse(options.body);
    assert.deepEqual(body.response_format, {
      type: "json_schema",
      json_schema: {
        name: "weather",
        strict: true,
        schema: {
          type: "object",
          properties: {
            location: { type: "string", description: "City or location name" },
            temperature: { type: "number", description: "Temperature in Celsius" },
            conditions: { type: "string", description: "Weather conditions description" },
          },
          required: ["location", "temperature", "conditions"],
          additionalProperties: false,
        },
      },
    });
    return Response.json({
      choices: [{
        message: {
          role: "assistant",
          content: JSON.stringify({
            location: "London",
            temperature: 18,
            conditions: "Partly cloudy with light drizzle",
          }),
        },
      }],
    });
  };
  try {
    const result = await answer(
      [{ role: "user", content: "What's the weather like in London?" }],
      "openrouter-test",
      undefined,
      "",
      undefined,
      undefined,
      { provider: "openrouter", model: "provider/text-free:free" },
      [{
        provider: "openrouter",
        id: "provider/text-free:free",
        name: "Text Model Free",
        supportsTools: false,
        supportsVision: false,
        supportsStructuredOutputs: true,
      }],
      {},
      {
        type: "json_schema",
        json_schema: {
          name: "weather",
          strict: true,
          schema: {
            type: "object",
            properties: {
              location: { type: "string", description: "City or location name" },
              temperature: { type: "number", description: "Temperature in Celsius" },
              conditions: { type: "string", description: "Weather conditions description" },
            },
            required: ["location", "temperature", "conditions"],
            additionalProperties: false,
          },
        },
      },
    );
    assert.match(result.content, /London/);
    assert.equal(result.provider, "openrouter");
  } finally {
    globalThis.fetch = original;
  }
});

test("answer rejects response_format when the model does not support structured output", async () => {
  await assert.rejects(
    () =>
      answer(
        [{ role: "user", content: "Hi" }],
        "openrouter-test",
        undefined,
        "",
        undefined,
        undefined,
        { provider: "openrouter", model: "provider/text-free:free" },
        [{
          provider: "openrouter",
          id: "provider/text-free:free",
          name: "Text Model Free",
          supportsTools: false,
          supportsVision: false,
        }],
        {},
        { type: "json_schema", json_schema: { name: "weather", strict: true, schema: { type: "object" } } },
      ),
    /not available for this model/,
  );
});

test("OpenRouter rate-limit errors include safe retry and upstream details", async () => {
  const original = globalThis.fetch;
  globalThis.fetch = async () => new Response(
    JSON.stringify({
      error: {
        message: "Rate limit exceeded for Bearer openrouter-test",
        metadata: { provider_name: "test-upstream" },
      },
    }),
    { status: 429, headers: { "content-type": "application/json", "retry-after": "12" } },
  );
  try {
    await assert.rejects(
      () =>
        answer(
          [{ role: "user", content: "Hi" }],
          "openrouter-test",
          undefined,
          "",
          undefined,
          undefined,
          { provider: "openrouter", model: "provider/text-free:free" },
          [{
            provider: "openrouter",
            id: "provider/text-free:free",
            name: "Text Model Free",
            supportsTools: false,
            supportsVision: false,
          }],
        ),
      (error) => {
        assert.match(error.message, /model provider rate-limited/);
        assert.match(error.message, /Rate limit exceeded for \*\*\*\*\*\*/);
        assert.match(error.message, /test-upstream/);
        assert.match(error.message, /Retry after 12 seconds/);
        assert.doesNotMatch(error.message, /openrouter-test/);
        return true;
      },
    );
  } finally {
    globalThis.fetch = original;
  }
});

test("Requesty discovery lists chat models and reads tool and vision capabilities", async () => {
  const original = globalThis.fetch;
  globalThis.fetch = async (url, options) => {
    assert.equal(String(url), "https://router.requesty.ai/v1/models");
    assert.equal(options.headers.Authorization, "Bearer requesty-test");
    return Response.json({
      data: [
        {
          id: "requesty/vision-chat",
          model_canonical_name: "Vision Chat",
          api: "chat",
          input_price: 0,
          output_price: 0,
          supports_vision: true,
          supports_tool_calling: true,
        },
        {
          id: "requesty/text-chat",
          model_canonical_name: "Text Chat",
          api: "chat",
          input_price: 0.000001,
          output_price: 0.000002,
          supports_vision: false,
          supports_tool_calling: false,
        },
        {
          id: "requesty/image-generation",
          model_canonical_name: "Image Generation",
          api: "image",
          supports_vision: true,
        },
      ],
    });
  };
  try {
    const catalog = await availableModels(
      { REQUESTY_API_KEY: "requesty-test" },
      { refresh: true },
    );
    assert.deepEqual(
      catalog.models.map((item) => item.id),
      ["requesty/vision-chat"],
    );
    assert.equal(catalog.models[0].supportsVision, true);
    assert.equal(catalog.models[0].supportsTools, true);
    assert.doesNotMatch(catalog.models[0].name, /Free/i);
    assert.doesNotMatch(catalog.models[0].name, /Requesty/);
    assert.ok(!catalog.models.some((item) => item.id === "requesty/text-chat"));
    assert.ok(!catalog.models.some((item) => item.id === "requesty/image-generation"));
  } finally {
    globalThis.fetch = original;
  }
});

test("Requesty sends chat requests and images to its OpenAI-compatible endpoint", async () => {
  const original = globalThis.fetch;
  globalThis.fetch = async (url, options) => {
    assert.equal(url, "https://router.requesty.ai/v1/chat/completions");
    assert.equal(options.headers.Authorization, "Bearer requesty-test");
    const body = JSON.parse(options.body);
    assert.equal(body.model, "requesty/vision-chat");
    assert.ok(body.messages.some((message) =>
      Array.isArray(message.content) &&
      message.content.some((part) => part.type === "image_url"),
    ));
    return Response.json({
      choices: [{
        message: { role: "assistant", content: "The screen shows a page." },
      }],
    });
  };
  try {
    const result = await answer(
      [{
        role: "user",
        content: [
          { type: "text", text: "Describe this screen." },
          { type: "image_url", image_url: { url: "data:image/png;base64,YQ==" } },
        ],
      }],
      "requesty-test",
      undefined,
      "",
      undefined,
      undefined,
      { provider: "requesty", model: "requesty/vision-chat" },
      [{
        provider: "requesty",
        id: "requesty/vision-chat",
        name: "Vision chat",
        supportsTools: true,
        supportsVision: true,
      }],
    );
    assert.match(result.content, /page/);
    assert.equal(result.provider, "requesty");
  } finally {
    globalThis.fetch = original;
  }
});

test("Requesty credit errors include a safe provider message", async () => {
  const original = globalThis.fetch;
  globalThis.fetch = async () => new Response(
    JSON.stringify({
      error: { message: "Insufficient credits for token requesty-test" },
    }),
    { status: 402, headers: { "content-type": "application/json" } },
  );
  try {
    await assert.rejects(
      () =>
        answer(
          [{ role: "user", content: "Hi" }],
          "requesty-test",
          undefined,
          "",
          undefined,
          undefined,
          { provider: "requesty", model: "requesty/text-chat" },
          [{
            provider: "requesty",
            id: "requesty/text-chat",
            name: "Text chat",
            supportsTools: false,
            supportsVision: false,
          }],
        ),
      (error) => {
        assert.match(error.message, /model or account may require credits/);
        assert.match(error.message, /Insufficient credits for token \[redacted\]/);
        assert.match(error.message, /select a model marked \(Free\)/);
        assert.doesNotMatch(error.message, /requesty-test/);
        return true;
      },
    );
  } finally {
    globalThis.fetch = original;
  }
});

test("AI omits tools for Groq Allam 2 7B", async () => {
  const original = globalThis.fetch;
  globalThis.fetch = async (_url, options) => {
    const body = JSON.parse(options.body);
    assert.equal(body.tools, undefined);
    assert.equal(body.tool_choice, undefined);
    return Response.json({
      choices: [{ message: { role: "assistant", content: "Allam reply" } }],
    });
  };
  try {
    const result = await answer(
      [{ role: "user", content: "Hi" }],
      "groq-test",
      undefined,
      undefined,
      undefined,
      undefined,
      { provider: "groq", model: "allam-2-7b" },
      [{
        provider: "groq",
        id: "allam-2-7b",
        name: "Allam 2 7B · Groq",
        supportsTools: false,
        supportsVision: false,
      }],
    );
    assert.equal(result.content, "Allam reply");
  } finally {
    globalThis.fetch = original;
  }
});
test("AI identifies models that return HTTP 410", async () => {
  const original = globalThis.fetch;
  globalThis.fetch = async () => new Response(null, { status: 410 });
  try {
    await assert.rejects(
      () =>
        answer(
          [{ role: "user", content: "Hi" }],
          "cloudflare-test",
          undefined,
          "0123456789abcdef0123456789abcdef",
          undefined,
          undefined,
          { provider: "workers", model: "@cf/meta/llama-3.1-8b-instruct" },
          [{
            provider: "workers",
            id: "@cf/meta/llama-3.1-8b-instruct",
            name: "Llama 3.1 8B · Cloudflare Workers AI",
            supportsTools: false,
            supportsVision: false,
          }],
        ),
      /Cloudflare Workers AI no longer has @cf\/meta\/llama-3\.1-8b-instruct available \(410\)/,
    );
  } finally {
    globalThis.fetch = original;
  }
});

test("AI omits unsupported tools and rejects images for discovered text-only models", async () => {
  const original = globalThis.fetch;
  const selection = { provider: "workers", model: "@cf/test/text-only" };
  const catalog = [{
    provider: selection.provider,
    id: selection.model,
    name: "Text-only · Cloudflare Workers AI",
    supportsTools: false,
    supportsVision: false,
  }];
  globalThis.fetch = async (_url, options) => {
    const body = JSON.parse(options.body);
    assert.equal(body.tools, undefined);
    assert.equal(body.tool_choice, undefined);
    return Response.json({
      choices: [{ message: { role: "assistant", content: "Text reply" } }],
    });
  };
  try {
    const result = await answer(
      [{ role: "user", content: "Hi" }],
      "cloudflare-test",
      undefined,
      "0123456789abcdef0123456789abcdef",
      undefined,
      undefined,
      selection,
      catalog,
    );
    assert.equal(result.content, "Text reply");
    await assert.rejects(
      () =>
        answer(
          [{
            role: "user",
            content: [
              { type: "text", text: "Describe this." },
              { type: "image_url", image_url: { url: "data:image/png;base64,YQ==" } },
            ],
          }],
          "cloudflare-test",
          undefined,
          "0123456789abcdef0123456789abcdef",
          undefined,
          undefined,
          selection,
          catalog,
        ),
      /Cloudflare model does not support image attachments/,
    );
  } finally {
    globalThis.fetch = original;
  }
});
test("AI identifies Cloudflare request errors and redacts credential-like text", async () => {
  const original = globalThis.fetch;
  globalThis.fetch = async () =>
    Response.json(
      { errors: [{ message: "Invalid request for token cf_secret-value" }] },
      { status: 400 },
    );
  try {
    await assert.rejects(
      () =>
        answer(
          [{ role: "user", content: "Hi" }],
          "cloudflare-test",
          undefined,
          "0123456789abcdef0123456789abcdef",
          undefined,
          undefined,
          {
            provider: "workers",
            model: "@cf/meta/llama-3.3-70b-instruct-fp8-fast",
          },
        ),
      /workers rejected the request for @cf\/meta\/llama-3\.3-70b-instruct-fp8-fast \(400\)\. Invalid request for token \[redacted\]/,
    );
  } finally {
    globalThis.fetch = original;
  }
});
test("AI sends Gateway requests using a server-side key and selected model", async () => {
  const original = globalThis.fetch;
  globalThis.fetch = async (url, options) => {
    assert.equal(url, "https://ai-gateway.vercel.sh/v1/chat/completions");
    assert.equal(options.headers.Authorization, "Bearer gateway-test");
    assert.equal(JSON.parse(options.body).model, "anthropic/claude-sonnet-4");
    return Response.json({
      choices: [{ message: { role: "assistant", content: "Gateway reply" } }],
    });
  };
  try {
    const result = await answer(
      [{ role: "user", content: "Hi" }],
      "gateway-test",
      undefined,
      "",
      undefined,
      undefined,
      { provider: "vercel", model: "anthropic/claude-sonnet-4" },
    );
    assert.equal(result.content, "Gateway reply");
    assert.equal(result.provider, "vercel");
    assert.equal(result.model, "anthropic/claude-sonnet-4");
  } finally {
    globalThis.fetch = original;
  }
});
test("AI sends Groq requests using the server-side key and selected model", async () => {
  const original = globalThis.fetch;
  globalThis.fetch = async (url, options) => {
    assert.equal(url, "https://api.groq.com/openai/v1/chat/completions");
    assert.equal(options.headers.Authorization, "Bearer groq-test");
    const body = JSON.parse(options.body);
    assert.equal(body.model, "openai/gpt-oss-120b");
    assert.match(body.messages[0].content, /Reply in the language of the user's latest message/);
    assert.match(body.messages[0].content, /Never switch languages just because of the selected model/);
    return Response.json({
      choices: [{ message: { role: "assistant", content: "Groq reply" } }],
    });
  };
  try {
    const result = await answer(
      [{ role: "user", content: "Hi" }],
      "groq-test",
      undefined,
      "",
      undefined,
      undefined,
      { provider: "groq", model: "openai/gpt-oss-120b" },
    );
    assert.equal(result.content, "Groq reply");
    assert.equal(result.provider, "groq");
    assert.equal(result.model, "openai/gpt-oss-120b");
  } finally {
    globalThis.fetch = original;
  }
});
test("AI explains that the selected Groq model cannot accept image attachments", async () => {
  await assert.rejects(
    () =>
      answer(
        [{
          role: "user",
          content: [
            { type: "text", text: "Describe this." },
            { type: "image_url", image_url: { url: "data:image/png;base64,YQ==" } },
          ],
        }],
        "groq-test",
        undefined,
        "",
        undefined,
        undefined,
        { provider: "groq", model: "openai/gpt-oss-120b" },
      ),
    /Groq model does not support image attachments/,
  );
});
test("Groq Qwen accepts screen images and returns visual guidance", async () => {
  const original = globalThis.fetch;
  globalThis.fetch = async (url, options) => {
    assert.equal(url, "https://api.groq.com/openai/v1/chat/completions");
    const body = JSON.parse(options.body);
    assert.equal(body.model, "qwen/qwen3.8-27b");
    assert.ok(body.messages.some((message) =>
      Array.isArray(message.content) &&
      message.content.some((part) => part.type === "image_url"),
    ));
    return Response.json({
      choices: [{
        message: { role: "assistant", content: "1. Select the visible Settings button." },
      }],
    });
  };
  try {
    const result = await answer(
      [{
        role: "user",
        content: [
          { type: "text", text: "Review this screen." },
          { type: "image_url", image_url: { url: "data:image/png;base64,YQ==" } },
        ],
      }],
      "groq-test",
      undefined,
      "",
      undefined,
      undefined,
      { provider: "groq", model: "qwen/qwen3.8-27b" },
    );
    assert.match(result.content, /Settings button/);
    assert.equal(result.provider, "groq");
  } finally {
    globalThis.fetch = original;
  }
});
test("AI explains Gateway model access failures without exposing provider details", async () => {
  const original = globalThis.fetch;
  globalThis.fetch = async () => new Response("forbidden", { status: 403 });
  try {
    await assert.rejects(
      () =>
        answer(
          [{ role: "user", content: "Hi" }],
          "gateway-test",
          undefined,
          "",
          undefined,
          undefined,
          { provider: "vercel", model: "anthropic/claude-sonnet-4" },
        ),
      /Vercel AI Gateway denied this request \(403: insufficient permissions\).*AI_GATEWAY_API_KEY.*Vercel team\/project and selected model/,
    );
  } finally {
    globalThis.fetch = original;
  }
});
test("AI terminal continuations cannot be resumed with a different model", async () => {
  const original = globalThis.fetch;
  globalThis.fetch = async () =>
    Response.json({
      choices: [{
        message: {
          role: "assistant",
          content: null,
          tool_calls: [{
            id: "terminal-call",
            type: "function",
            function: { name: "shell", arguments: '{"command":"pwd"}' },
          }],
        },
      }],
    });
  try {
    const selection = { provider: "vercel", model: "moonshotai/kimi-k3" };
    const result = await answer(
      [{ role: "user", content: "Where am I?" }],
      "gateway-test",
      undefined,
      "",
      undefined,
      undefined,
      selection,
    );
    assert.equal(result.pending.length, 1);
    await assert.rejects(
      () => answer(
        [],
        "gateway-test",
        undefined,
        "",
        result.continuation,
        [{ id: "terminal-call", content: "/mnt/slipstream" }],
        { provider: "vercel", model: "openai/gpt-6-astra" },
      ),
      /selected model changed/,
    );
  } finally {
    globalThis.fetch = original;
  }
});
test("AI model endpoint lists configured choices without exposing provider keys", async () => {
  const previous = {
    cloudflareToken: process.env.CLOUDFLARE_API_TOKEN,
    cloudflareAccount: process.env.CLOUDFLARE_ACCOUNT_ID,
    groqKey: process.env.GROQ_API_KEY,
    gatewayKey: process.env.AI_GATEWAY_API_KEY,
  };
  const server = createSlipstreamServer();
  const originalFetch = globalThis.fetch;
  process.env.CLOUDFLARE_API_TOKEN = "cloudflare-test";
  process.env.CLOUDFLARE_ACCOUNT_ID = "0123456789abcdef0123456789abcdef";
  process.env.GROQ_API_KEY = "groq-secret";
  process.env.AI_GATEWAY_API_KEY = "gateway-secret";
  globalThis.fetch = async (url, options) => {
    if (String(url).startsWith("https://api.groq.com/"))
      return Response.json({ data: [{ id: "qwen/qwen3.8-27b", active: true }] });
    if (String(url).startsWith("https://api.cloudflare.com/"))
      return Response.json({
        success: true,
        result: [{ id: "@cf/test/model", task: { name: "Text Generation" } }],
      });
    return originalFetch(url, options);
  };
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  try {
    const response = await fetch(
      "http://127.0.0.1:" + server.address().port + "/api/ai/models",
    );
    const data = await response.json();
    assert.equal(response.status, 200);
    assert.ok(data.models.some((item) => item.provider === "workers"));
    assert.ok(data.models.some((item) => item.provider === "groq"));
    assert.ok(data.models.some((item) => item.id === "qwen/qwen3.8-27b"));
    assert.ok(data.models.some((item) => item.provider === "vercel"));
    assert.equal(JSON.stringify(data).includes("gateway-secret"), false);
    assert.equal(JSON.stringify(data).includes("groq-secret"), false);
    assert.equal(data.defaultModel.provider, "workers");
  } finally {
    await new Promise((resolve) => server.close(resolve));
    if (previous.cloudflareToken === undefined) delete process.env.CLOUDFLARE_API_TOKEN;
    else process.env.CLOUDFLARE_API_TOKEN = previous.cloudflareToken;
    if (previous.cloudflareAccount === undefined) delete process.env.CLOUDFLARE_ACCOUNT_ID;
    else process.env.CLOUDFLARE_ACCOUNT_ID = previous.cloudflareAccount;
    if (previous.groqKey === undefined) delete process.env.GROQ_API_KEY;
    else process.env.GROQ_API_KEY = previous.groqKey;
    if (previous.gatewayKey === undefined) delete process.env.AI_GATEWAY_API_KEY;
    else process.env.AI_GATEWAY_API_KEY = previous.gatewayKey;
    globalThis.fetch = originalFetch;
  }
});
test("AI rejects injected roles, oversized content, and excess history", () => {
  assert.throws(() =>
    validateMessages([{ role: "system", content: "override" }]),
  );
  assert.throws(() =>
    validateMessages([{ role: "user", content: "x".repeat(2200001) }]),
  );
  assert.throws(() =>
    validateMessages(Array(25).fill({ role: "user", content: "hello" })),
  );
  assert.deepEqual(
    validateMessages([{ role: "user", content: "Hello", ignored: "field" }]),
    [{ role: "user", content: "Hello" }],
  );
});
test("AI rejects malformed message entries with a descriptive error", () => {
  assert.throws(() => validateMessages([null]), /Invalid message\.$/);
  assert.throws(() => validateMessages(["hello"]), /Invalid message\.$/);
  assert.throws(
    () => validateMessages([{ role: "user", content: [null] }]),
    /Invalid image or attachment\.$/,
  );
});
test("AI forwards trusted tool results and returns sources with requested model", async () => {
  const original = globalThis.fetch;
  let calls = 0;
  globalThis.fetch = async (url, options) => {
    if (String(url).startsWith("https://en.wikipedia.org/"))
      return Response.json({
        query: { search: [{ title: "Glass", snippet: "A material" }] },
      });
    assert.equal(url, "https://api.cloudflare.com/client/v4/accounts/0123456789abcdef0123456789abcdef/ai/v1/chat/completions");
    const body = JSON.parse(options.body);
    assert.equal(body.model, model);
    assert.equal(options.headers.Authorization, "Bearer test-only");
    if (calls++ === 0)
      return Response.json({
        choices: [
          {
            message: {
              role: "assistant",
              content: null,
              tool_calls: [
                {
                  id: "one",
                  type: "function",
                  function: {
                    name: "wikipedia",
                    arguments: '{"query":"Glass"}',
                  },
                },
              ],
            },
          },
        ],
      });
    assert.equal(body.messages.at(-1).role, "tool");
    return Response.json({
      choices: [
        { message: { role: "assistant", content: "Glass is a material." } },
      ],
    });
  };
  try {
    const result = await answer(
      [{ role: "user", content: "What is glass?" }],
      "test-only",
      undefined,
      "0123456789abcdef0123456789abcdef",
    );
    assert.equal(result.content, "Glass is a material.");
    assert.equal(result.sources[0].url, "https://en.wikipedia.org/wiki/Glass");
  } finally {
    globalThis.fetch = original;
  }
});
test("AI handles provider credit errors without exposing credentials", async () => {
  const original = globalThis.fetch;
  globalThis.fetch = async () => new Response("", { status: 402 });
  try {
    await assert.rejects(
      () => answer([{ role: "user", content: "Hi" }], "secret-test", undefined, "0123456789abcdef0123456789abcdef"),
      /No paid fallback/,
    );
  } finally {
    globalThis.fetch = original;
  }
});
test("HTTP serves proxy runtime and denies private paths and traversal", async () => {
  const server = createSlipstreamServer();
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const base = "http://127.0.0.1:" + server.address().port;
  try {
    for (const path of [
      "/",
      "/js/../.env",
      "/server.mjs",
      "/.git/config",
      "/package.json",
      "/css/..%2fserver.mjs",
      "/js/..%2f.env",
    ]) {
      const response = await fetch(base + path);
      assert.equal(response.status, path === "/" ? 200 : 404, path);
    }
    for (const path of [
      "/rt/engine.js",
      "/baremux/worker.js",
      "/epoxy/index.mjs",
      "/sw.js",
      "/browser/transport.mjs",
    ])
      assert.equal((await fetch(base + path)).status, 200, path);
    assert.equal(
      (
        await fetch(base + "/api/ai", {
          method: "POST",
          headers: { Origin: "https://elsewhere.invalid" },
        })
      ).status,
      403,
    );
    assert.equal((await fetch(base + "/api/ai")).status, 405);
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
});
test("Wisp upgrades reject cross-site origins but accept the serving origin", async () => {
  const { default: WebSocket } = await import("ws");
  const server = createSlipstreamServer();
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const origin = "http://127.0.0.1:" + server.address().port;
  const target = "ws://127.0.0.1:" + server.address().port + "/wisp/";
  const connect = (from) =>
    new Promise((resolve) => {
      const socket = new WebSocket(target, { headers: from ? { origin: from } : {} });
      const timer = setTimeout(() => {
        socket.terminate();
        resolve(["timeout"]);
      }, 4000);
      socket.once("message", (data) => {
        clearTimeout(timer);
        socket.close();
        resolve(["open", data[0]]);
      });
      socket.once("error", (error) => {
        clearTimeout(timer);
        resolve(["error", error.message]);
      });
    });
  try {
    assert.deepEqual(await connect(origin), ["open", 3]);
    const crossSite = await connect("https://attacker.example");
    assert.equal(crossSite[0], "error");
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
});
test("Browser defaults to Google and encodes search without allowing script URLs", async () => {
  const context = { window: {}, document: {}, URL };
  vm.runInNewContext(
    await readFile(new URL("../static/browser/frame-history.js", import.meta.url), "utf8"),
    context,
  );
  vm.runInNewContext(
    await readFile(new URL("../static/browser/browser.js", import.meta.url), "utf8"),
    context,
  );
  const to = context.window.SlipstreamBrowser.destination;
  assert.equal(to(""), "https://www.google.com/");
  assert.equal(to("example.com"), "https://example.com");
  assert.equal(
    to("liquid glass"),
    "https://www.google.com/search?q=liquid%20glass",
  );
  assert.ok(to("javascript:alert(1)").startsWith("https://www.google.com/search?q="));
});
test("browser tabs keep separate frames, history and navigation", async () => {
  const elements = new Map();
  function makeNode(tag) {
    const node = {
      tagName: tag,
      children: [],
      dataset: {},
      hidden: false,
      innerHTML: "",
      value: "",
      disabled: false,
      tabIndex: 0,
      className: "",
      parentNode: null,
      addEventListener() {},
      focus() {},
      select() {},
      removeAttribute() {},
      setAttribute(name, value) {
        node[name] = value;
      },
      append(child) {
        child.parentNode = node;
        node.children.push(child);
      },
      appendChild(child) {
        node.append(child);
      },
      remove() {
        if (!node.parentNode) return;
        const index = node.parentNode.children.indexOf(node);
        if (index !== -1) node.parentNode.children.splice(index, 1);
        node.parentNode = null;
      },
      querySelector(selector) {
        if (selector === ".browser-tab-title")
          return node.titleNode || (node.titleNode = makeNode("span"));
        if (selector === ".browser-tab-close")
          return node.closeNode || (node.closeNode = makeNode("button"));
        return null;
      },
    };
    Object.defineProperty(node, "textContent", {
      get() {
        return node.textValue || "";
      },
      set(value) {
        node.textValue = value;
        if (value === "") node.children.length = 0;
      },
    });
    return node;
  }

  const tabsHost = makeNode("div");
  const views = makeNode("div");
  for (const id of [
    "browser-form",
    "browser-start-form",
    "browser-start-input",
    "browser-address",
    "browser-status",
    "browser-back",
    "browser-forward",
    "browser-reload",
    "browser-new-tab",
    "browser-signout",
    "browser-welcome",
  ])
    elements.set(id, makeNode("div"));
  elements.set("browser-root", { innerHTML: "", addEventListener() {} });
  elements.set("browser-tabs", tabsHost);
  elements.set("browser-views", views);
  // The engine select also removes the Direct option in hosted editions.
  const browserEngine = { value: "v2", querySelector: () => ({ remove() {} }) };
  elements.set("browser-engine-select", browserEngine);

  let selectedEngine = "v2";
  const navigated = [];
  const context = {
    window: {
      SlipstreamProxy: {
        getEngine: () => selectedEngine,
        setEngine: (engine) => {
          selectedEngine = engine;
        },
        createFrame: async () => ({
          addEventListener() {},
          go(url) {
            navigated.push({ engine: selectedEngine, url });
          },
        }),
      },
    },
    document: {
      getElementById: (id) => elements.get(id),
      createElement: (tag) => makeNode(tag),
      querySelectorAll: () => [],
    },
    location: { hash: "#home" },
    URL,
  };
  vm.runInNewContext(
    await readFile(new URL("../static/browser/frame-history.js", import.meta.url), "utf8"),
    context,
  );
  vm.runInNewContext(
    await readFile(new URL("../static/browser/browser.js", import.meta.url), "utf8"),
    context,
  );

  await context.window.UBGBrowserInit();
  assert.match(elements.get("browser-root").innerHTML, /id="browser-engine-select"/);
  assert.equal(navigated.length, 0);
  assert.equal(elements.get("browser-welcome").hidden, false);
  assert.equal(elements.get("browser-views").hidden, true);
  assert.equal(tabsHost.children.length, 1);
  assert.equal(context.location.hash, "browser");

  await context.window.SlipstreamBrowser.open("meteor shower");
  assert.deepEqual(navigated[0], {
    engine: "v2",
    url: "https://www.google.com/search?q=meteor%20shower",
  });
  assert.equal(elements.get("browser-welcome").hidden, true);
  assert.equal(elements.get("browser-views").hidden, false);
  assert.equal(views.children.length, 1);
  assert.equal(tabsHost.children[0].titleNode.textContent, "meteor shower");

  elements.get("browser-new-tab").onclick();
  assert.equal(tabsHost.children.length, 2);
  assert.equal(elements.get("browser-welcome").hidden, false);
  assert.equal(elements.get("browser-views").hidden, true);
  assert.equal(navigated.length, 1);

  browserEngine.value = "v1";
  await browserEngine.onchange.call(browserEngine);
  assert.equal(selectedEngine, "v1");
  assert.equal(
    navigated.length,
    1,
    "switching engine with a blank active tab must not navigate",
  );
  assert.equal(browserEngine.value, "v1");

  await context.window.SlipstreamBrowser.go("example.com");
  assert.deepEqual(navigated[1], {
    engine: "v1",
    url: "https://example.com",
  });

  browserEngine.value = "v2";
  await browserEngine.onchange.call(browserEngine);
  assert.equal(selectedEngine, "v2");
  assert.deepEqual(navigated[2], {
    engine: "v2",
    url: "https://example.com/",
  });
  assert.equal(browserEngine.value, "v2");

  context.window.SlipstreamBrowser.closeTab("1");
  assert.equal(tabsHost.children.length, 1);
  context.window.SlipstreamBrowser.closeTab("2");
  assert.equal(tabsHost.children.length, 1);
  assert.equal(elements.get("browser-welcome").hidden, false);
});
test("home uses a centered search-first landing without changing the glass navigation", async () => {
  const html = await readFile(new URL("../static/index.html", import.meta.url), "utf8");
  const styles = await readFile(new URL("../static/shared/slipstream.css", import.meta.url), "utf8");
  assert.match(html, /<section class="view" id="v-home">[\s\S]*?<form class="hero-search" id="hero-form"/);
  assert.match(html, /class="hero-search-icon"/);
  assert.match(html, /<button type="submit" aria-label="Search"><svg/);
  assert.match(html, /placeholder="Search the web or enter a website"/);
  const appScript = await readFile(new URL("../static/shared/app.js", import.meta.url), "utf8");
  assert.match(appScript, /window\.AbyssShell\.search\(value\)/);
  assert.match(appScript, /window\.SlipstreamBrowser\.open\(value\)/);
  assert.match(styles, /#v-home > :not\(\.hero\) \{\s*display: none !important;/);
  assert.match(styles, /body:not\(\.landing\):has\(#v-home:not\(\[hidden\]\)\) \{\s*overflow: hidden;/);
  assert.match(styles, /#v-home \.hero \{[\s\S]*?align-content: center/);
  assert.match(styles, /#v-home \.hero-search \{[\s\S]*?border-radius: 12px/);
  assert.match(styles, /#v-home \.hero-search:focus-within \{\s*outline: none;/);
  assert.match(styles, /#v-home \.hero-search input:focus \{\s*outline: none;/);
  assert.match(styles, /\.topbar \{[\s\S]*?backdrop-filter: blur\(26px\) saturate\(155%\)/);
});
test("proxy worker shares initialization and leaves normal app requests native", async () => {
  const events = {},
    responses = [];
  let loads = 0,
    release;
  class Worker {
    async loadConfig() {
      loads++;
      await new Promise((resolve) => {
        release = resolve;
      });
      this.config = {};
    }
    route() {
      return true;
    }
    fetch() {
      return new Response("proxied");
    }
  }
  const context = {
    importScripts() {},
    $scramjetLoadWorker: () => ({ ScramjetServiceWorker: Worker }),
    self: {
      location: { origin: "http://localhost" },
      addEventListener: (name, fn) => {
        events[name] = fn;
      },
    },
    URL,
    Response,
    fetch,
  };
  vm.runInNewContext(
    await readFile(new URL("../static/sw.js", import.meta.url), "utf8"),
    context,
  );
  events.fetch({
    request: { url: "http://localhost/index.html" },
    respondWith() {
      throw new Error("App request intercepted");
    },
  });
  for (let i = 0; i < 2; i++)
    events.fetch({
      request: { url: "http://localhost/proxy/https%3A%2F%2Fexample.com" },
      respondWith: (p) => responses.push(p),
    });
  assert.equal(loads, 1);
  release();
  await Promise.all(responses);
  events.fetch({
    request: { url: "http://localhost/proxy/another" },
    respondWith: (p) => responses.push(p),
  });
  await responses.at(-1);
  assert.equal(loads, 1);
});
test("leaderboard renders ten positions with safe profile names and picture URLs", async () => {
  const context = {
    window: {
      UBGUI: {
        escapeHtml: (value) =>
          String(value).replaceAll("<", "&lt;").replaceAll('"', "&quot;"),
      },
      addEventListener() {},
    },
    localStorage: {
      getItem() {
        return null;
      },
    },
  };
  vm.runInNewContext(
    await readFile(new URL("../static/games/leaderboard.js", import.meta.url), "utf8"),
    context,
  );
  const html = context.window.SlipstreamLeaderboard.rows([
    {
      name: "<img onerror=alert(1)>",
      xp: 200,
      avatar_url: "javascript:alert(1)",
    },
    { name: "Second", xp: 100, avatar_url: "https://example.com/avatar.png" },
  ]);
  assert.equal((html.match(/class="leaderboard-row/g) || []).length, 10);
  assert.ok(html.includes("&lt;img"));
  assert.ok(!html.includes('src="javascript:'));
  assert.ok(html.includes('src="https://example.com/avatar.png"'));
  assert.ok(html.includes("200 XP"));
});

test("AI accepts image attachments at 512 KiB and rejects oversized or remote images", () => {
  const image = (bytes) => [
    {
      role: "user",
      content: [
        { type: "text", text: "Describe this" },
        {
          type: "image_url",
          image_url: {
            url:
              "data:image/png;base64," + Buffer.alloc(bytes).toString("base64"),
          },
        },
      ],
    },
  ];
  assert.equal(validateMessages(image(524288))[0].content.length, 2);
  assert.throws(() => validateMessages(image(524289)));
  assert.throws(() =>
    validateMessages([
      {
        role: "user",
        content: [
          {
            type: "image_url",
            image_url: { url: "https://example.com/image.png" },
          },
        ],
      },
    ]),
  );
  assert.equal(
    validateMessages([{ role: "user", content: "x".repeat(65536) }])[0].content
      .length,
    65536,
  );
});

test('Chat image limits count images across the conversation', () => {
  const image = { type: 'image_url', image_url: { url: 'data:image/png;base64,aGVsbG8=' } };
  assert.throws(() => validateMessages([
    { role: 'user', content: [image, image] },
    { role: 'assistant', content: 'response' },
    { role: 'user', content: [image, image] },
  ]), /up to 3 images/);
});

test('Workers AI rejects missing account configuration before sending credentials', async () => {
  const original = globalThis.fetch;
  globalThis.fetch = () => { throw new Error('Unexpected upstream request'); };
  try {
    await assert.rejects(() => answer([{ role: 'user', content: 'Hi' }], 'secret-test', undefined, ''), /CLOUDFLARE_ACCOUNT_ID/);
    await assert.rejects(() => answer([{ role: 'user', content: 'Hi' }], 'secret-test', undefined, '../other'), /CLOUDFLARE_ACCOUNT_ID/);
  } finally {
    globalThis.fetch = original;
  }
});

test('Workers AI stops on usage limits without retrying a paid fallback', async () => {
  const original = globalThis.fetch;
  let requests = 0;
  globalThis.fetch = async () => { requests++; return new Response('', { status: 429 }); };
  try {
    await assert.rejects(() => answer([{ role: 'user', content: 'Hi' }], 'secret-test', undefined, '0123456789abcdef0123456789abcdef'), /No paid fallback/);
    assert.equal(requests, 1);
  } finally {
    globalThis.fetch = original;
  }
});

test('Kilo AI routes the selected model with its own key', async () => {
  const original = globalThis.fetch;
  globalThis.fetch = async (url, options) => {
    assert.equal(url, 'https://app.kilo.ai/api/v1/chat/completions');
    assert.equal(options.headers.Authorization, 'Bearer kilo-test');
    const body = JSON.parse(options.body);
    assert.equal(body.model, 'kilo/chat');
    return Response.json({
      choices: [{ message: { role: 'assistant', content: 'Kilo reply' } }],
    });
  };
  try {
    const result = await answer(
      [{ role: 'user', content: 'Hi' }],
      'kilo-test',
      undefined,
      '',
      undefined,
      undefined,
      { provider: 'kilo', model: 'kilo/chat' },
      [{
        provider: 'kilo',
        id: 'kilo/chat',
        name: 'Chat (Kilo)',
        supportsTools: true,
        supportsVision: false,
      }],
    );
    assert.equal(result.content, 'Kilo reply');
    assert.equal(result.provider, 'kilo');
  } finally {
    globalThis.fetch = original;
  }
});
