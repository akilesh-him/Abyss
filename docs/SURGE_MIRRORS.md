# Surge mirrors

The `Deploy Surge mirrors` GitHub Actions workflow builds `dist/` and deploys it to every domain listed below whenever `main` is updated. It can also be started manually from the repository's Actions tab.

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
- https://abyss-dreamy-meteor-gentle-starling.surge.sh
- https://abyss-young-rabbit-patient-zinnia.surge.sh
- https://abyss-indigo-maple-indigo-lantern.surge.sh
- https://abyss-mellow-harbor-silver-zephyr.surge.sh
- https://abyss-lively-forest-calm-finch.surge.sh
- https://abyss-gentle-meadow-azure-comet.surge.sh
- https://abyss-faint-moon-silky-panda.surge.sh
- https://abyss-tender-quartz-golden-panda.surge.sh
- https://abyss-tidy-badger-vivid-garden.surge.sh
- https://abyss-cobalt-mosaic-indigo-jasmine.surge.sh
## Configure deployment

1. Sign in to Surge locally with the Surge CLI and obtain its deployment token. Do not commit the token or paste it into source files.
2. In GitHub, open **Settings → Secrets and variables → Actions** and add repository secrets named `SURGE_LOGIN` (the Surge account email) and `SURGE_TOKEN` (the CLI token).
3. Run **Actions → Deploy Surge mirrors → Run workflow**, or push a change to `main`.

The workflow requires both secrets and reports an error if either is missing.

## Add randomized mirror names

Run `npm run surge:add -- 5` to add five new domains made from randomized words. The count is optional (defaults to one; maximum 50). The command updates the shared mirror list and this document, so the AI API allowlist stays in sync. Commit and push the changes to `main` to deploy all mirrors. New names use four randomized words to make collisions unlikely; if Surge reports that a name is already claimed, remove that host from `js/surge-mirrors.mjs` and this list, then run the command again.

Surge hosts the built static files. AI requests from these approved mirror domains use the `tardigrade-fr.pages.dev` Pages Function as their API; the Pages project must have the AI provider secrets configured. Other Cloudflare Pages Functions are not deployed to Surge.

The Adsterra Smartlink popup uses the configured link for the current "No NSFW content" setting and appends the current hostname as `placement_sub_id`, allowing traffic from each mirror to be distinguished in Adsterra reports when that parameter is supported by the Smartlink.
