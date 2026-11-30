# AI model providers

The AI page model picker can use Cloudflare Workers AI, Groq, OpenRouter, Requesty, and Vercel AI Gateway. The backend exposes provider models and never sends provider keys to the browser. A provider appears only when its required server settings exist.

## Cloudflare Workers AI

Set both server-only environment variables:

```dotenv
CLOUDFLARE_API_TOKEN=your-workers-ai-token
CLOUDFLARE_ACCOUNT_ID=your-32-character-account-id
```

The token needs Workers AI Run permission for inference and Workers AI Read permission for automatic model discovery. Without Read, the picker keeps its known models and shows a discovery warning. Find the Account ID in Cloudflare Dashboard → Workers AI → Use REST API. For Cloudflare Pages, add these as server-side variables/secrets in the Pages project settings and redeploy. The Pages Function at `functions/api/ai/[[path]].js` handles `/api/ai`, `/api/ai/models`, and `/api/ai/access`. For the Node deployment, configure them in that server's environment instead. Never put credentials in public scripts, Git, or frontend-prefixed variables.

The picker discovers non-experimental text-generation models from Cloudflare and labels tool and vision support where the catalog reports it. The retired Llama 3.1 8B option is excluded; Gemma 4 is the default known model and supports vision and function calls. Workers AI's daily free Neurons are shared across your account's models; larger models can consume the allowance more quickly. Web and Wikipedia tools execute on the Tardigrade backend.

The 15 Surge mirrors send AI API requests to `https://tardigrade-fr.pages.dev`. Their exact origins are allowlisted for CORS by `ai/ai-api-config.mjs`; do not replace this with a wildcard origin. Keep the Cloudflare Pages AI provider secrets configured for the Pages project.

## Groq

Set the server-only `GROQ_API_KEY` environment variable to enable Groq models:

```dotenv
GROQ_API_KEY=your-groq-api-key
```

The picker discovers the active chat-completion models available to the Groq API key and filters out audio, transcription, embedding, moderation, and retired models. The Groq-hosted [`qwen/qwen3.8-27b`](https://console.groq.com/docs/vision) model supports image input, tool use, and screen guidance; it is available as a known choice even if model discovery is temporarily unavailable. Other active Groq chat models remain selectable, but are marked text-only unless specifically supported. Groq account rate limits, prices, and model availability apply; the free tier is rate-limited and is not unlimited. Keep the key on the server; restart or redeploy after changing it. For Cloudflare Pages, add it as a server-side Pages project secret.

The picker refreshes provider catalogs every five minutes. It falls back to known compatible choices and displays a warning if discovery fails. Models are selected from provider catalogs, but account access, billing, and provider-side changes can still cause an individual inference request to fail. Tool definitions are only sent to models marked as supporting tools; image attachments require a vision-capable model.

## OpenRouter free models

Set the server-only `OPENROUTER_API_KEY` environment variable to list OpenRouter's currently available free model variants:

```dotenv
OPENROUTER_API_KEY=your-openrouter-api-key
```

Tardigrade filters the OpenRouter catalog to model IDs ending in `:free`; it does not add paid-model fallbacks. Vision and tool support are read from each model's catalog metadata, so screen sharing is offered only for free variants that advertise image input. Free model availability, throughput, and rate limits can change; an OpenRouter key does not guarantee every free model is always available. Keep the key server-side and restart/redeploy after changing it. See [OpenRouter's free model variant docs](https://openrouter.ai/docs/guides/routing/model-variants/free).

### Structured JSON output (OpenRouter)

OpenRouter free models whose catalog entry lists `response_format` in `supported_parameters` support schema-constrained responses. Include `response_format` in the `/api/ai` request body:

```json
{
  "messages": [{ "role": "user", "content": "What's the weather like in London?" }],
  "provider": "openrouter",
  "model": "provider/text-free:free",
  "response_format": {
    "type": "json_schema",
    "json_schema": {
      "name": "weather",
      "strict": true,
      "schema": {
        "type": "object",
        "properties": {
          "location": { "type": "string", "description": "City or location name" },
          "temperature": { "type": "number", "description": "Temperature in Celsius" },
          "conditions": { "type": "string", "description": "Weather conditions description" }
        },
        "required": ["location", "temperature", "conditions"],
        "additionalProperties": false
      }
    }
  }
}
```

The model then returns JSON matching the schema instead of free-form text; the completion `content` is the raw JSON string. Use `strict: true` and `additionalProperties: false`. If the selected model does not advertise `response_format` support, the server rejects the request before contacting OpenRouter. Providers other than OpenRouter ignore `response_format` in this integration. See [OpenRouter's structured outputs guide](https://openrouter.ai/docs/guides/routing/structured-outputs).

## Requesty

Set the server-only `REQUESTY_API_KEY` environment variable to discover Requesty's available chat models:

```dotenv
REQUESTY_API_KEY=your-requesty-api-key
```

Tardigrade reads chat models from Requesty's OpenAI-compatible `/v1/models` endpoint and uses `/v1/chat/completions` for inference. Image and tool support follow the catalog's `supports_vision` and `supports_tool_calling` fields. The picker shows model names without provider suffixes and only lists models whose catalog reports zero input and output prices. Verify pricing and account access in Requesty before use. Keep the key server-side and restart/redeploy after changing it.

## Vercel AI Gateway

Set either `AI_GATEWAY_API_KEY` or `VERCEL_AI_GATEWAY_API_KEY` as a server-only environment variable to enable the Gateway options. The app uses the Vercel AI Gateway OpenAI-compatible endpoint and currently offers a short, curated model list (Claude Sonnet 4, Kimi K3, GPT-6 Astra, GPT-6.1 Sol, Gemini 3.8 Flash, GLM 5.3 and Grok 4.7). Availability and charges depend on the Gateway account and model access.

Never put the Gateway key in browser code or commit it. The model endpoint returns model IDs and labels only. Gateway use is an explicit provider selection; the app does not silently fall back between providers. Configure the key in the server deployment environment and restart/redeploy before choosing a Gateway model.

## Billing and limits

### Optional account-specific daily allowance

Free accounts get 20 AI prompts a day. Confirmed Supabase accounts listed in `AI_PRO_EMAILS` get the Pro allowance (200 prompts a day, 10x Free). Accounts listed in `AI_UNLIMITED_EMAILS` bypass the local daily cap entirely.

```dotenv
AI_PRO_EMAILS=pro@example.com
AI_UNLIMITED_EMAILS=owner@example.com
SUPABASE_URL=https://your-project.supabase.co
SUPABASE_ANON_KEY=your-public-supabase-key
```

Both lists are comma-separated. The server verifies the signed-in access token against Supabase Auth and checks the confirmed account email; it does not accept a client-supplied email or store an account password. An email in both lists is treated as unlimited. `GET /api/ai/access` returns `configured`, `unlimitedUsage`, `plan` (`free`, `pro`, or `unlimited`), and `dailyLimit` (20, 200, or `null` for unlimited) without exposing the email. Keep the lists on the server and restart/redeploy after changes. These only change the app's local daily prompt cap. Provider quotas, billing, and the server request-rate limit continue to apply. If account verification is unavailable, the Free daily cap remains in effect.

The Billing page reads the same endpoint to show `Free plan`, `Pro plan`, or `Owner plan` and the matching usage meter. A Pro badge shown there is informational; it does not bypass provider quotas or create a paid subscription.

Keep this Cloudflare account on **Workers Free**, without paid-plan or AI Gateway prepaid billing. Cloudflare includes 10,000 Neurons daily, shared across account usage, resetting at 00:00 UTC. On Free, requests fail after the allowance is exhausted. On Paid, overages can be billed even for this same model. Choosing the model alone does not prevent paid-account charges.

Cloudflare requests do not fall back to the Gateway. Gateway requests can incur Gateway charges; selecting a model does not guarantee free usage.

A request has a maximum of 1,500 output tokens and up to four research rounds. Images and research follow-up requests also consume the daily allowance. The app supports at most three images across a conversation.

Configuration tests and mocked provider/tool tests can run without credentials. A live Cloudflare completion requires both account ID and token; a live Gateway completion requires its key and model access. Do not report a live completion as tested when only configuration has been checked.

Official references: [pricing and free allowance](https://developers.cloudflare.com/workers-ai/platform/pricing/), [REST setup](https://developers.cloudflare.com/workers-ai/get-started/rest-api/), [Gemma model](https://developers.cloudflare.com/workers-ai/models/gemma-4-26b-a4b-it/).
