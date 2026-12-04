# Surge mirrors

The `Deploy Surge mirrors` GitHub Actions workflow builds `dist/` and deploys it to every domain listed below whenever `main` is updated. It can also be started manually from the repository's Actions tab.

- https://abyss-cc-brisk-falcon-hidden-brook.surge.sh
- https://abyss-cc-cosmic-otter-frosty-willow.surge.sh
- https://abyss-cc-electric-heron-mossy-canyon.surge.sh
- https://abyss-cc-fearless-crane-silent-pebble.surge.sh
- https://abyss-cc-fluffy-dragon-swift-island.surge.sh
- https://abyss-cc-honest-raven-warm-spruce.surge.sh
- https://abyss-cc-jolly-bison-misty-tulip.surge.sh
- https://abyss-cc-lucky-foxglove-neat-rocket.surge.sh
- https://abyss-cc-mighty-glacier-quiet-orchid.surge.sh
- https://abyss-cc-polished-seashell-zesty-voyage.surge.sh
- https://abyss-cc-proud-maple-wooden-meteor.surge.sh
- https://abyss-cc-patient-canyon-marble-starling.surge.sh
- https://abyss-cc-fearless-sunbeam-young-glacier.surge.sh
- https://abyss-cc-tiny-window-bright-sparrow.surge.sh
- https://abyss-cc-velvet-acorn-super-pebble.surge.sh
- https://abyss-cc-gentle-badger-witty-yonder.surge.sh
- https://abyss-cc-kind-bamboo-crystal-pebble.surge.sh
- https://abyss-cc-proud-acorn-quiet-breeze.surge.sh
- https://abyss-cc-velvet-pebble-golden-island.surge.sh
- https://abyss-cc-calm-river-lively-valley.surge.sh
- https://abyss-cc-honest-orchid-fancy-yonder.surge.sh
- https://abyss-cc-proud-canyon-fancy-daisy.surge.sh
- https://abyss-cc-fluffy-meteor-warm-lantern.surge.sh
- https://abyss-cc-silent-orchid-super-orchid.surge.sh
- https://abyss-cc-fearless-bluebird-cobalt-zephyr.surge.sh
- https://abyss-cc-mighty-seashell-mellow-heron.surge.sh
- https://abyss-cc-emerald-tulip-fancy-window.surge.sh
- https://abyss-cc-cosmic-zinnia-witty-finch.surge.sh
- https://abyss-cc-wooden-woodland-swift-bison.surge.sh
- https://abyss-cc-golden-lantern-rapid-ocean.surge.sh
- https://abyss-cc-cobalt-falcon-electric-comet.surge.sh
- https://abyss-cc-wooden-planet-frosty-harbor.surge.sh
- https://abyss-cc-bright-river-silky-finch.surge.sh
- https://abyss-cc-honest-sparrow-golden-rocket.surge.sh
- https://abyss-cc-dreamy-daisy-tiny-spruce.surge.sh
## Configure deployment

1. Sign in to Surge locally with the Surge CLI and obtain its deployment token. Do not commit the token or paste it into source files.
2. In GitHub, open **Settings → Secrets and variables → Actions** and add repository secrets named `SURGE_LOGIN` (the Surge account email) and `SURGE_TOKEN` (the CLI token).
3. Run **Actions → Deploy Surge mirrors → Run workflow**, or push a change to `main`.

The workflow requires both secrets and reports an error if either is missing.

## Add randomized mirror names

Run `npm run surge:add -- 5` to add five new domains made from randomized words. The count is optional (defaults to one; maximum 50). The command updates the shared mirror list and this document, so the AI API allowlist stays in sync. Commit and push the changes to `main` to deploy all mirrors. New names use four randomized words to make collisions unlikely; if Surge reports that a name is already claimed, remove that host from `shared/surge-mirrors.mjs` and this list, then run the command again.

Surge publishes with the repository's `.gitignore` rules, so any asset Git ignores (for example the blanket `*.mp4` rule) is silently left out of every mirror upload even when it exists in `dist/`. Reference assets the site needs must be tracked, or force-included with a `!` rule.

Surge hosts the built static files. AI requests from these approved mirror domains use the `tardigrade-fr.pages.dev` Pages Function as their API; the Pages project must have the AI provider secrets configured. Other Cloudflare Pages Functions are not deployed to Surge.

The Adsterra Smartlink popup uses the configured link for the current "No NSFW content" setting and appends the current hostname as `placement_sub_id`, allowing traffic from each mirror to be distinguished in Adsterra reports when that parameter is supported by the Smartlink.
