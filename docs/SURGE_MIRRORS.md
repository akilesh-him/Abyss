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

## Configure deployment

1. Sign in to Surge locally with the Surge CLI and obtain its deployment token. Do not commit the token or paste it into source files.
2. In GitHub, open **Settings → Secrets and variables → Actions** and add repository secrets named `SURGE_LOGIN` (the Surge account email) and `SURGE_TOKEN` (the CLI token).
3. Run **Actions → Deploy Surge mirrors → Run workflow**, or push a change to `main`.

The workflow requires both secrets and reports an error if either is missing.

## Add randomized mirror names

Run `npm run surge:add -- 5` to add five new domains made from randomized words. The count is optional (defaults to one; maximum 50). The command updates the shared mirror list and this document, so the AI API allowlist stays in sync. Commit and push the changes to `main` to deploy all mirrors. New names use four randomized words to make collisions unlikely; if Surge reports that a name is already claimed, remove that host from `js/surge-mirrors.mjs` and this list, then run the command again.

Surge hosts the built static files. AI requests from these approved mirror domains use the `tardigrade-fr.pages.dev` Pages Function as their API; the Pages project must have the AI provider secrets configured. Other Cloudflare Pages Functions are not deployed to Surge.

The Adsterra Smartlink popup uses the configured link for the current "No NSFW content" setting and appends the current hostname as `placement_sub_id`, allowing traffic from each mirror to be distinguished in Adsterra reports when that parameter is supported by the Smartlink.
