# Developing Tardigrade

Tardigrade is plain HTML, CSS and JavaScript served by Node 22. There is no frontend framework, bundler or generated application source. The direct runtime dependencies provide the proxy stack. Do not add a framework to make a small feature change.

## Run and verify

```sh
npm install
cp .env.example .env
npm start
npm test
npm run build
```

The preview is http://localhost:5186/. Set the server-only provider credentials documented in [AI setup](./WORKERS_AI.md) to enable AI models. Never put them in a public script. The build validates JavaScript syntax, checks local entry assets and module paths, and copies public assets to `dist/`. It does not replace the Node server needed for AI and Wisp. Reload the page after frontend edits. Restart Node after backend or shared AI policy changes.

The [Surge mirrors](./SURGE_MIRRORS.md) workflow deploys the static build to every domain in the shared mirror list when `main` is updated. Add randomized names with `npm run surge:add -- 5`; the command updates the list, mirror docs, and AI allowlist. It requires the `SURGE_LOGIN` and `SURGE_TOKEN` GitHub Actions secrets; Cloudflare Pages Functions are not included in those mirrors.

## Ownership

Paths in this table are relative to the folder that owns them: frontend files live under `static/`, server files under `src/`, and SQL/deploy inputs under `config/`.

| Change | Owner |
| --- | --- |
| Add a web app | `shared/web-apps.js` |
| App window, loading, Close | `games/app-player.js` |
| Frame navigation history | `browser/frame-history.js` |
| Scramjet v1/v2, Sherpa, and Ultraviolet initialization | `browser/proxy-runtime.js`, `sw.js`, `proxy-v2/sw.js`, `proxy-sherpa/sw.js` |
| Browser toolbar and address/search | `browser/browser.js` |
| Existing game catalog and player | `games/games.js` |
| Game title snapshot | `games/games-data.js` |
| Cover artwork mapping | `games/game-art.js` |
| Home rows and flips | `shared/home-motion.mjs` |
| Taskbar and effects switch | `os/taskbar.js` |
| AI messages, request lifecycle | `ai/ai.js` |
| AI uploads and pasted images | `ai/ai-attachments.mjs` |
| AI scrolling | `ai/ai-scroll.mjs` |
| AI model and limits, client and server | `ai/ai-policy.mjs` |
| AI providers, model allowlist and research tools | `src/ai-service.mjs`, `ai/ai-policy.mjs` |
| Profile and cosmetic shop | `account/profile.js`, `account/profile-picture.mjs`, `shared/storage.js` |
| Email/password auth and account sync | `account/account-sync.mjs`, `config/supabase-account-data.sql` |
| Shared motion preference and effects toggle | `shared/ui-preferences.mjs` |
| Profile and settings panels | `account/profile.js`, `shared/core.js` |
| Modal/search keyboard handling | `os/overlay-controls.js` |
| Startup screen | `js/entrance.js`, `css/entrance.css` |
| What's new feed | `shared/whats-new.js`, `shared/slipstream.css` |
| Partner UI styles | `shared/slipstream.css` |
| HTTP, public-file routing, Wisp | `src/server.mjs` |

`shared/app.js` retains the original application routing, catalog rendering and detail pages. New feature lifecycles should live with the owning component instead of expanding that controller. Browser and app windows share the proxy runtime but do not mount each other's interfaces.

The Avatar Studio builds portraits locally from built-in designs or cropped uploads. Cosmetic ownership and earned coins are stored only in the local profile; each game launch awards 15 coins. They have no cash value and are not shared by the leaderboard.

When shipping a site update, add a concise, visitor-friendly entry at the top of the `updates` array in `shared/whats-new.js` with a unique ID, ISO date, title and summary. The feed is bundled with the site and appears after deployment; it does not monitor GitHub pushes or send external notifications.

## Account sync

The Profile **Account** tab uses Supabase email/password authentication, not Google OAuth. Run `config/supabase-account-data.sql` once in the existing Supabase project's SQL Editor. Keep Supabase email confirmation and password policies configured in the Supabase dashboard; passwords are handled by Supabase Auth and are never stored in the Tardigrade profile.

After sign-in, the app loads the account's private JSON data and merges local favorites, collections, friends, history, activity and achievements. Cloud profile fields take precedence; XP, coins and cosmetic ownership keep the higher/combined values. Changes sync after a short debounce. Signed-out users continue using local browser storage. The existing publishable Supabase key is intended for browser use; row-level security restricts account rows to their owner.

Confirmation emails must point at the deployed site, not `localhost`. Supabase only honours `emailRedirectTo` when it matches the project's allowed redirect list, and otherwise falls back to **Authentication → URL Configuration → Site URL**, which defaults to `http://localhost:3000`. Set Site URL to the production origin (for example `https://abyss-cc.pages.dev`) and add the deployed origins plus `http://localhost:<dev port>` to **Redirect URLs**. A signup that lands back on `localhost` means that dashboard setting is still the default.

Both Cloudflare Pages (`wrangler.jsonc`) and Firebase Hosting (`firebase.json`) serve `dist/`, so `npm run build` must run before deploying. Publishing the repository root instead of `dist/` keeps serving an old copy of the feature folders and brings back bugs that are already fixed in source.

## Loading and integration

The original application uses classic scripts and global compatibility APIs. Their explicit order is in `index.html`. `proxy-runtime.js` and `frame-history.js` load before either frame interface. `web-apps.js` loads before `app.js`. `taskbar.js` imports the Home motion module and shared UI preferences. AI uses a module script and imports its policy, attachments and scroll helpers.

Keep the existing public APIs, storage keys, IDs and backend payload names unless a change includes migration. Modules using ESM have `.mjs` extensions so Node tests can import them directly. No browser-only object is accessed at module evaluation in the pure controllers.

## Add an app

Add a record to `shared/web-apps.js`:

```js
{
  id: 'tardigrade-example',
  name: 'Example',
  category: 'Tools',
  developer: 'Example',
  img: 'img/apps/example.svg',
  description: 'A factual description of what the app does.',
  proxy_url: 'https://example.com/'
}
```

Use `proxy_url` for external sites and `app_url` for local documents such as `/apps/editor.html`. Do not fetch a local document and convert it to `srcdoc`, which changes relative URL behavior. `html_code` remains supported for existing backend records. Bundle the actual logo and record its source in `img/apps/SOURCES.md`. App window Close routes to `#apps`. Back and Forward navigate only the embedded app.

## Add a game or artwork

The original provider list is refreshed by `setGames()` in `games/games.js`. Covers are independent of the game provider. Add known artwork to `static/games/game-art.js`, save the image under `static/game-pictures/` (path it as `game-pictures/<file>`), and record provenance. `node tools/regen-game-art.js` rebuilds the manifest from that directory and keeps every existing mapping. Missing artwork uses the first two alphanumeric title characters. The catalog sorts real covers first, then alphabetically. Recents retain chronology.

Endis Assets is the one provider whose pages live in the repository: `node tools/import-endis.mjs <path-to-endis-assets>` copies `html/` to `static/games/endis/` and `covers/` to `static/game-pictures/endis/`, writes the `endis` entries and, because those games play through a `mount` rather than the game proxy, they are served straight from `/games/endis/...`. Re-run it instead of `tools/fetch-games.mjs`, which is told to skip the provider so the library is not downloaded twice.

Wispcraft is the explicit local-game exception in `games.js`. Its local document must keep its relative bootstrap/assets paths. Source details are in `apps/wispcraft/SOURCES.txt`. A future second local game should introduce a small local-game registry rather than another scattered ID check.

## Change Home motion

`HomeRow` owns its track animation and active flips. `reset()` cancels motion and restores three base cards. `dispose()` also prevents restarting. The mount controller reconciles replacement rows and resets travel on resize. Always cancel a departing card's flip before removing it. Do not attach animation state directly to DOM elements.

Travel is 36 layout pixels per second, top left and bottom right. Flips run every 2400 ms. Text and cover move together. Hidden/offscreen/player/reduced-effects states pause row travel. Native tests cover recycle, pause/resume and cancellation without a real browser.

## Change AI attachments

`createAttachmentQueue()` serializes reads. Submit must await `ready()` before building the request, and New chat calls `reset()` to invalidate old reads. Both picker and clipboard use this same path. The request lifecycle disables attachment selection during submission. Failures restore the sent attachments and input.

`ai-policy.mjs` is the shared source of limits and model. Image parts are validated again server-side. Do not put data URLs in rendered HTML strings. Previews use DOM image properties. The attachment queue accepts an injected reader for deterministic tests.

## Change styling

Load order is `app.css` (original project), `slipstream.css` (partner UI), then `entrance.css` (startup screen). The retired glass/polish patch files must not be reintroduced. Keep current component rules in `slipstream.css` and edit the existing declaration instead of appending another correction. Responsive and accessibility conditions remain separate rules.

Search for the component selector before editing. Shared surfaces and input groups intentionally have combined selectors. Preserve reduced motion, reduced transparency, forced colors, focus indicators and themed horizontal scrollbars. The approved dock uses `#dock-lens` from `index.html`, affecting only its backdrop. Keep labels outside the distortion filter.

## Verification scope

`tests/frontend-lifecycle.test.mjs` covers attachment readiness/reset/limits, scroll-follow behavior, frame history, proxy setup independence and row lifecycle. `tests/slipstream.test.mjs` covers backend validation/tools, HTTP boundaries, worker initialization, entrance gating and leaderboard rendering.

For UI changes also review desktop and a narrow phone layout. Exercise failure/recovery states relevant to the feature. Tests do not prove third-party login, video DRM, every game, a Supabase migration, physical-device frame rate or accessibility certification.

## Contribution style

Use readable multiline source and descriptive ownership. Default to no comments. Keep only short lowercase explanations of a non-obvious constraint or workaround, without semicolons or em dashes. Preserve original/vendor comments and attribution. Avoid generic emoji icons, decorative slogans, fake statistics and arbitrary gradients. A handoff must describe current behavior, not ask the next developer to reconstruct previous implementations.

Browser engine assets in `scramjet/`, `scramjet-v2/`, `controller-v2/`, `sherpa/`, `baremux/` and `epoxy/` are checked in so static deployments that publish the repository root can load them. Ultraviolet assets are served directly from the locked npm dependency by the Node server and copied from it during the static build, rather than duplicated in the repository. After updating the other proxy packages, run `npm run sync:proxy-assets` and commit the generated files. Scramjet v2 remains the default; Sherpa, stable Scramjet v1, and Ultraviolet are selectable in the Browser toolbar. Scramjet v1 remains the automatic fallback if v2 or Sherpa initialization/frame creation fails. Sherpa 1.1.0 and Ultraviolet are released under AGPL-3.0-only; Scramjet v2's core and controller and Epoxy Transport are also AGPL-3.0-only. Review those licenses when distributing or hosting changes. The default Wisp endpoint is in `browser/proxy-config.js`. The build-time `WISP_URL` variable overrides it for `dist/`.

The Browser toolbar's proxy selector switches between Scramjet v2 alpha, stable v1, Sherpa, and Ultraviolet. The preference is saved on the device. Switching engines recreates the current Browser frame and reopens its address; on a new tab, it only changes which engine the next page uses. If v2 or Sherpa fails during setup or frame creation, the Browser falls back to v1.
