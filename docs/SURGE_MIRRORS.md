# Surge mirrors

The `Deploy Surge mirrors` GitHub Actions workflow builds `dist/` and deploys it to these 15 Surge domains whenever `main` is updated. It can also be started manually from the repository's Actions tab.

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

The workflow requires both secrets and reports an error if either is missing. Surge domains must be available to the account; if a generated name is already claimed, change that domain in `.github/workflows/deploy-surge-mirrors.yml` and this list, then rerun the workflow.

Surge hosts the built static files. Cloudflare Pages Functions are not deployed to Surge, so features that depend on those server-side endpoints (including the AI API) still need the primary Cloudflare Pages deployment.
