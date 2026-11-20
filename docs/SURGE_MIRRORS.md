# Surge mirrors

The `Deploy Surge mirrors` GitHub Actions workflow builds `dist/` and deploys it to every domain listed below whenever `main` is updated. It can also be started manually from the repository's Actions tab.

- https://tardigrade-cobalt-meadow.surge.sh
- https://tardigrade-velvet-comet.surge.sh
- https://tardigrade-amber-otter.surge.sh
- https://tardigrade-mint-orbit.surge.sh
- https://tardigrade-silent-panda.surge.sh
- https://tardigrade-ivory-planet.surge.sh
- https://tardigrade-foxglove-river.surge.sh
- https://tardigrade-copper-moon.surge.sh
- https://tardigrade-lucky-thunder.surge.sh
- https://tardigrade-crystal-mango.surge.sh
- https://tardigrade-indigo-bison.surge.sh
- https://tardigrade-pebble-rocket.surge.sh
- https://tardigrade-solar-badger.surge.sh
- https://tardigrade-marble-falcon.surge.sh
- https://tardigrade-willow-dragon.surge.sh
- https://tardigrade-lively-orchid-witty-heron.surge.sh
- https://tardigrade-bright-panda-noble-moon.surge.sh
- https://tardigrade-silky-voyage-brisk-meteor.surge.sh
- https://tardigrade-swift-meteor-silver-brook.surge.sh
- https://tardigrade-super-yonder-tiny-quartz.surge.sh
- https://tardigrade-marble-thunder-marble-otter.surge.sh
- https://tardigrade-peppy-ocean-orange-harbor.surge.sh
- https://tardigrade-tiny-orchid-golden-lantern.surge.sh
- https://tardigrade-faint-starling-peppy-panda.surge.sh
- https://tardigrade-curious-sparrow-brisk-crane.surge.sh
- https://tardigrade-warm-thunder-swift-fern.surge.sh
- https://tardigrade-calm-island-young-garden.surge.sh
- https://tardigrade-curious-crane-rapid-daisy.surge.sh
- https://tardigrade-neat-glacier-silky-acorn.surge.sh
- https://tardigrade-kind-quartz-velvet-lantern.surge.sh
- https://tardigrade-cosmic-bamboo-super-maple.surge.sh
- https://tardigrade-young-raven-calm-brook.surge.sh
- https://tardigrade-lively-bridge-daring-bamboo.surge.sh
- https://tardigrade-frosty-sparrow-cosmic-woodland.surge.sh
- https://tardigrade-ancient-moon-bright-sparrow.surge.sh
- https://tardigrade-faint-voyage-crystal-heron.surge.sh
- https://tardigrade-polished-jasmine-emerald-bamboo.surge.sh
- https://tardigrade-emerald-badger-icy-bridge.surge.sh
- https://tardigrade-misty-valley-patient-meteor.surge.sh
- https://tardigrade-kind-dragon-silent-acorn.surge.sh
- https://tardigrade-fluffy-pebble-tidy-woodland.surge.sh
- https://tardigrade-calm-crane-fearless-river.surge.sh
- https://tardigrade-solar-copper-tidy-badger.surge.sh
- https://tardigrade-frosty-zinnia-mighty-spruce.surge.sh
- https://tardigrade-marble-glacier-distant-island.surge.sh
- https://abyss-silky-pocket-ancient-otter.surge.sh
- https://abyss-distant-pebble-vivid-island.surge.sh
- https://abyss-electric-seashell-fancy-acorn.surge.sh
- https://abyss-fluffy-seashell-silent-island.surge.sh
- https://abyss-bright-bison-modern-pocket.surge.sh
- https://abyss-jolly-zinnia-noble-wonder.surge.sh
- https://abyss-witty-zephyr-daring-forest.surge.sh
- https://abyss-fancy-falcon-kind-harbor.surge.sh
- https://abyss-dreamy-orchid-curious-meteor.surge.sh
- https://abyss-silver-ocean-velvet-zephyr.surge.sh
## Configure deployment

1. Sign in to Surge locally with the Surge CLI and obtain its deployment token. Do not commit the token or paste it into source files.
2. In GitHub, open **Settings → Secrets and variables → Actions** and add repository secrets named `SURGE_LOGIN` (the Surge account email) and `SURGE_TOKEN` (the CLI token).
3. Run **Actions → Deploy Surge mirrors → Run workflow**, or push a change to `main`.

The workflow requires both secrets and reports an error if either is missing.

## Add randomized mirror names

Run `npm run surge:add -- 5` to add five new domains made from randomized words. The count is optional (defaults to one; maximum 50). The command updates the shared mirror list and this document, so the AI API allowlist stays in sync. Commit and push the changes to `main` to deploy all mirrors. New names use four randomized words to make collisions unlikely; if Surge reports that a name is already claimed, remove that host from `js/surge-mirrors.mjs` and this list, then run the command again.

Surge hosts the built static files. AI requests from these approved mirror domains use the `tardigrade-fr.pages.dev` Pages Function as their API; the Pages project must have the AI provider secrets configured. Other Cloudflare Pages Functions are not deployed to Surge.

The Adsterra Smartlink popup uses the configured link for the current "No NSFW content" setting and appends the current hostname as `placement_sub_id`, allowing traffic from each mirror to be distinguished in Adsterra reports when that parameter is supported by the Smartlink.
