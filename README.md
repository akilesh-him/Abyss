# Tardigrade

A games, web apps and proxied browsing portal, based on UBGForever. The original game provider, favorites, recents and profile data remain compatible.

## Local development

Requires Node 22.

```sh
npm install
cp .env.example .env
npm start
```

Open http://localhost:5186/. Set server-only provider credentials in `.env` to enable their models. Keep `.env` private; no provider key is sent to the frontend.

```sh
npm test
npm run build
```

The build checks JavaScript syntax and copies public assets to `dist/`. The Node server runs AI and Wisp locally. Cloudflare Pages includes Pages Functions for the AI API; Wisp still requires a server that supports WebSockets.

## Contributing

Read [the development guide](docs/DEVELOPING.md) for module ownership, app/game extension recipes, styling and behavioral tests.

The frontend uses plain JavaScript. Each new lifecycle has a specific owner rather than being spread across the original router. Partner styling lives in `css/slipstream.css`, layered over the original `css/app.css`. The opening screen is separate.

## Features and services

- Original games catalog with local cover mappings and a local Wispcraft client.
- Roblox section that searches all of Roblox (`/api/roblox/search`) and lists one account's public experiences (`/api/roblox/games`). Roblox has no embeddable player and its client is a native app, so every card opens the official experience page in a new tab and the visitor plays on their own Roblox account; nothing is proxied and no Roblox credentials are stored. Set `ROBLOX_USER_ID` (and optionally `ROBLOX_API_KEY` for authoritative visibility) to enable the account list. Setting `ROBLOX_WEBPORT_URL` to a self-hosted [Roblox webport](docs/ROBLOX_WEBPORT.md) additionally offers in-browser play: each visitor connects their own alt-account cookie, which the portal seals with `COOKIE_SECRET` and hands to the webport as a single-use launch ticket.
- Daily Portal: one UTC-day-shared game discovery, plus Desktop, Windows-inspired OS, Games-only and Proxy-only layouts. OS mode can save and resume the active game, app, or browser page locally on the device.
- Curated apps in independent app-style windows, plus a local HTML editor.
- Scramjet v2 alpha by default with Browser-toolbar options for stable v1 and Sherpa, plus automatic fallback to v1 and BareMux/Epoxy through `/wisp/`, with Startpage search.
- Movies page links to Internet Archive, Library of Congress, and Wikimedia Commons film collections through the built-in Browser. Check each item's rights record; collection access does not imply public-domain status.
- AI chat offers four plain-language response styles (Instant, Medium, High, and Ultrathink), mapped to configured models that support tools. Web research and the isolated browser workspace are available to those models; provider keys remain server-side.
- AI chat includes a 20-prompt daily device-local allowance and an optional screen guide that uses browser-approved, silent still frames every 30 seconds with vision-capable models. Code and file tasks can use the offline, isolated browser workspace automatically; ordinary conversation and research do not need a terminal. Optional speech replies are off until enabled; microphone dictation is user-started and leaves text in the composer for review before sending.
- Email/password accounts sync profile, progress, cosmetics, favorites, collections, history and settings through Supabase; the avatar studio and cosmetic shop also work locally. No Google OAuth is used. See [account setup](docs/DEVELOPING.md#account-sync).
- Full-page public `#general` chat with shared history and a roster of every registered account's public display name (online and offline). New signup names are confirmed once and stored as permanent chat identities. Apply `supabase-chat.sql` to enable it. Email addresses and account IDs are not shown in the roster.

Leaderboard SQL is in `supabase-leaderboard.sql`. It is supplied for manual application to the partner project. Browser-local XP and cosmetic coins are not authenticated competitive scoring; coins have no cash value, and local profile uploads are not public avatar hosting. Third-party sign-in, streaming and DRM depend on the service.

## Attribution

Game cover provenance is recorded in `tools/artwork-sources.json`. App logo sources are in `img/apps/SOURCES.md`. Wispcraft and its base client are documented in `apps/wispcraft/SOURCES.txt`. Opening assets are documented in `img/landing/SOURCES.txt`.

Local preview work is authorized. Push, merge, deployment and database migrations still require the user's explicit go.

## Azion deployment

See [the Azion guide](docs/AZION.md) for the configuration generator, containerized Node origin and required WebSocket Proxy setup. Static hosting alone cannot run AI or Wisp.

For Vercel, use the checked-in `vercel.json` and [Vercel setup guide](docs/VERCEL.md). Configure the server key and enable Fluid compute for Wisp WebSockets.

For Render, use a **Web Service** with the included `render.yaml`. See [Render setup](docs/RENDER.md). A Render Static Site cannot run Wisp or AI.

Cloudflare Pages runs the AI API through the checked-in Pages Function and `wrangler.jsonc`. Add provider credentials as server-side variables/secrets in the Pages project settings, then redeploy. Cloudflare AI requires `CLOUDFLARE_API_TOKEN` and `CLOUDFLARE_ACCOUNT_ID`; Groq models require the server-only `GROQ_API_KEY`. Groq's Qwen 3.8 27B model supports screen images, and other active Groq chat models are discovered for the picker. OpenRouter requires the server-only `OPENROUTER_API_KEY`; the app only lists models with OpenRouter's `:free` model variant, including vision-capable options when offered. Requesty models require the server-only `REQUESTY_API_KEY` and are discovered from Requesty's catalog. Gateway models require the server-only `AI_GATEWAY_API_KEY` (or `VERCEL_AI_GATEWAY_API_KEY`). Each provider appears in the model picker only when configured. Keep provider keys server-side. See [AI setup](docs/WORKERS_AI.md).

An optional account-specific unlimited **daily AI prompt** allowance can be configured with the server-only `AI_UNLIMITED_EMAILS` comma-separated allowlist, `SUPABASE_URL`, and `SUPABASE_ANON_KEY`. The app checks the signed-in Supabase session with Supabase Auth and only exempts a confirmed matching email; it never uses or stores an account password. This bypasses the browser's daily prompt cap, not provider billing, provider limits, or the server's request-rate limit. Set these variables in the local `.env` and in the deployment environment where the app runs.

The AI terminal runs Linux locally in the browser. See [AI terminal details](docs/AI_TERMINAL.md) for sandbox behavior, file handling and deployment requirements.


This stuff is very cool btw