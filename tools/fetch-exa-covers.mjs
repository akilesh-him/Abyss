#!/usr/bin/env node
/* Finds real cover art with Exa for visible games that have no cover in
 * shared/provider-catalog.json and no local artwork in game-pictures/.
 *
 * Usage: node --env-file-if-exists=.env tools/fetch-exa-covers.mjs [options]
 *   --limit=25          only look up this many games (default: all)
 *   --concurrency=4     parallel Exa searches (default: 4)
 *   --provider=a,b      restrict to these provider ids
 *   --max-cost=25       stop searching once Exa has billed this many dollars
 *   --dry-run           print matches without writing the catalog
 *
 * Each search costs money on the Exa account. The script is resumable: games
 * that already have a cover are skipped on the next run. A candidate is only
 * stored when its result page title contains every word of the game name and
 * the image itself returns an image content type, so a similarly named game's
 * box art never replaces the generated cover.
 */
import { readFile, writeFile } from "node:fs/promises";
import { resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import vm from "node:vm";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const catalogPath = resolve(root, "static/shared/provider-catalog.json");
const argv = process.argv.slice(2);
const option = (name, fallback) => {
  const hit = argv.find((value) => value.startsWith(`--${name}=`));
  return hit ? hit.slice(name.length + 3) : fallback;
};
const limit = Number(option("limit", "0")) || Infinity;
const concurrency = Math.max(1, Number(option("concurrency", "4")) || 4);
const maxCost = Number(option("max-cost", "0")) || Infinity;
const providerFilter = option("provider", "");
const dryRun = argv.includes("--dry-run");
const apiKey = process.env.EXA_API_KEY;
if (!apiKey) {
  console.error("Set EXA_API_KEY first (or run with --env-file-if-exists=.env).");
  process.exit(1);
}

const catalog = JSON.parse(await readFile(catalogPath, "utf8"));

const providersContext = { window: {} };
vm.runInNewContext(
  await readFile(resolve(root, "static/games/games-providers.js"), "utf8"),
  providersContext,
);
const priority = Object.fromEntries(
  (providersContext.window.UBG_GAME_PROVIDERS || []).map((provider) => [
    provider.id,
    provider.priority == null ? 99 : provider.priority,
  ]),
);
const artContext = { window: {} };
vm.runInNewContext(await readFile(resolve(root, "static/games/game-art.js"), "utf8"), artContext);
const localArt = new Set(
  Object.keys(artContext.window.AbyssCCGameArt || {}).map((id) =>
    String(id).toLowerCase().replace(/[^a-z0-9]/g, "").replace(/^cl/, ""),
  ),
);
const norm = (value) => String(value || "").toLowerCase().replace(/[^a-z0-9]/g, "");

const chosen = new Map();
for (const game of catalog.games) {
  const key = game.norm || norm(game.name || game.id);
  const rank = priority[game.provider] == null ? 99 : priority[game.provider];
  const current = chosen.get(key);
  if (!current || rank < (priority[current.provider] == null ? 99 : priority[current.provider])) {
    chosen.set(key, game);
  }
}

const missing = [...chosen.values()].filter((game) => {
  const key = game.norm || norm(game.name || game.id);
  return !game.cover && !localArt.has(key);
});
const wanted = providerFilter ? new Set(providerFilter.split(",")) : null;
const targets = (wanted ? missing.filter((game) => wanted.has(game.provider)) : missing)
  .sort((a, b) => a.name.localeCompare(b.name, "en", { sensitivity: "base" }))
  .slice(0, limit);
console.log(
  `Missing covers: ${missing.length} visible games; looking up ${targets.length} (concurrency ${concurrency}).`,
);

function resultMatchesGame(game, item) {
  // Compare only the punctuation-free title against the game name, in order.
  // "3 Dash" must not match "Cooking Dash 3", and "13 Bones" must not match
  // "Mr. Bones"; both did with looser word matching.
  const name = norm(game.name);
  if (name.length < 3) return false;
  return norm(item.title || "").includes(name);
}

const objective =
  "Find official box art or a promotional cover image for this game. Rank official stores, Wikipedia, MobyGames, IGDB and LaunchBox first. Exclude screenshots, fan art, memes and video thumbnails.";
const isRateLimited = (response) => response.status === 429;

let spent = 0;
async function exaSearch(name) {
  for (let attempt = 0; attempt < 3; attempt += 1) {
    const response = await fetch("https://api.exa.ai/search", {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-api-key": apiKey },
      body: JSON.stringify({
        query: `${name} game cover art`,
        type: "auto",
        objective,
        contents: { highlights: true, extras: { imageLinks: 6 } },
      }),
      signal: AbortSignal.timeout(30000),
    });
    if (isRateLimited(response)) {
      await new Promise((done) => setTimeout(done, 2000 * (attempt + 1)));
      continue;
    }
    if (!response.ok) throw new Error(`Exa responded ${response.status}.`);
    const data = await response.json();
    if (data.costDollars?.total) spent += data.costDollars.total;
    return data;
  }
  throw new Error("Exa rate limit persisted.");
}

function scoreImage(url) {
  const lower = url.toLowerCase();
  let score = 0;
  if (/cover|boxart|box-art|box_art|keyart|key-art|poster|packshot/.test(lower)) score += 4;
  if (/mobygames|igdb|launchbox|steamstatic|wikimedia|wikipedia/.test(lower)) score += 3;
  if (/screenshot|screen-shot|thumb|avatar|favicon|banner|header|sprite|emoji/.test(lower)) score -= 4;
  if (/\.(png|jpe?g|webp)(\?|$)/.test(lower)) score += 1;
  if (/\.gif(\?|$)/.test(lower)) score -= 2;
  if (/logo/.test(lower)) score -= 1;
  return score;
}

async function imageIsUsable(url) {
  try {
    const response = await fetch(url, {
      method: "HEAD",
      headers: { "User-Agent": "Abyss/1.0 (cover lookup)" },
      signal: AbortSignal.timeout(12000),
    });
    if (!response.ok) return false;
    if (!/^image\/(png|jpeg|webp)/i.test(response.headers.get("content-type") || "")) return false;
    const size = Number(response.headers.get("content-length"));
    return !Number.isFinite(size) || size === 0 || size >= 4000;
  } catch {
    return false;
  }
}

let saved = 0;
let skipped = 0;
let errors = 0;
const log = [];

// One writer at a time, throttled: each save rewrites the whole catalog.
let saveChain = Promise.resolve();
let unsaved = 0;
function scheduleSave() {
  unsaved += 1;
  if (unsaved < 25) return;
  unsaved = 0;
  saveChain = saveChain
    .then(() => writeFile(catalogPath, JSON.stringify(catalog)))
    .catch((error) => console.error("Could not save catalog:", error.message));
}

async function coverFor(game) {
  if (spent >= maxCost) throw new Error("max cost reached");
  const data = await exaSearch(game.name);
  const relevant = (data.results || []).filter((item) => resultMatchesGame(game, item));
  const candidates = new Map();
  for (const item of relevant) {
    // Exa's own page image is usually the page's best artwork.
    if (item.image) {
      const score = 5 + scoreImage(item.image);
      if (!candidates.has(item.image) || candidates.get(item.image).score < score)
        candidates.set(item.image, { score, page: item.title });
    }
    for (const link of item.extras?.imageLinks || []) {
      if (!/^https?:\/\//.test(link)) continue;
      const score = scoreImage(link);
      if (!candidates.has(link) || candidates.get(link).score < score) {
        candidates.set(link, { score, page: item.title });
      }
    }
  }
  const ranked = [...candidates.entries()]
    .filter(([, info]) => info.score >= 2)
    .sort((a, b) => b[1].score - a[1].score)
    .slice(0, 4);
  for (const [url, info] of ranked) {
    if (await imageIsUsable(url)) return { url, page: info.page };
  }
  return null;
}

const queue = targets.slice();
async function worker() {
  while (queue.length) {
    const game = queue.shift();
    try {
      const match = await coverFor(game);
      if (!match) {
        skipped += 1;
        log.push(["none", game.name]);
        continue;
      }
      game.cover = match.url;
      saved += 1;
      log.push(["ok", `${game.name} -> ${match.url}  [page: ${match.page}]`]);
      if (!dryRun) scheduleSave();
    } catch (error) {
      errors += 1;
      log.push(["error", `${game.name}: ${error.message}`]);
    }
  }
}

await Promise.all(Array.from({ length: concurrency }, () => worker()));
if (!dryRun) {
  unsaved = 25;
  scheduleSave();
  await saveChain;
}

console.log(log.map(([kind, line]) => `${kind.padEnd(5)} ${line}`).join("\n"));
console.log(
  `Added ${saved}, ${skipped} with no matching cover, ${errors} errors, Exa cost $${spent.toFixed(3)}${dryRun ? " (dry run, not written)" : ""}.`,
);
