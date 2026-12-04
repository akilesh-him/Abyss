#!/usr/bin/env node
/* Imports the Hydra.Network endis-assets library into the bundled provider
 * catalog.
 *
 *   static/games/endis/            vendored game pages (html/ in the source repo)
 *   static/game-pictures/endis/    one cover per imported game (covers/)
 *   static/shared/provider-catalog.json  one `endis` entry per game
 *
 * A game that already exists under another provider is removed there instead:
 * the overlapping catalog entry, its downloaded file and its old cover are
 * dropped, and the old artwork key is repointed at the endis cover so anything
 * that still addresses the game by its old id keeps showing artwork.
 *
 * Usage: node tools/import-endis.mjs <path-to-endis-assets> [--dry-run] */
import { readFile, writeFile, readdir, cp, rm, stat, mkdir } from "node:fs/promises";
import { resolve, dirname, extname, basename } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const source = resolve(process.argv[2] || "");
const dryRun = process.argv.includes("--dry-run");

const PROVIDER = "endis";
const RAW = "https://gitlab.com/Hydra.Network/game-assets/endis-assets/-/raw/main/";
const SOURCE_PAGE = "https://gitlab.com/Hydra.Network/game-assets/endis-assets";
const MOUNT = "/games/endis/";
const PICTURES = "game-pictures/endis/";

if (!source) {
  console.error("Usage: node tools/import-endis.mjs <path-to-endis-assets> [--dry-run]");
  process.exit(1);
}

const normOf = (value) => String(value || "").toLowerCase().replace(/[^a-z0-9]/g, "");
const normId = (value) => String(value).replace(/^cl/i, "").toLowerCase().replace(/[^a-z0-9]/g, "");
function shortId(value) {
  let hash = 0;
  const input = String(value);
  for (let i = 0; i < input.length; i++) hash = (hash * 31 + input.charCodeAt(i)) | 0;
  return (hash >>> 0).toString(16).padStart(8, "0").slice(0, 8);
}

/* ---------- source books ---------- */
const books = JSON.parse(await readFile(resolve(source, "books.json"), "utf8"));
const coverFiles = await readdir(resolve(source, "covers"));
const coverByLower = new Map(coverFiles.map((file) => [file.toLowerCase(), file]));

function resolveCover(book) {
  const wanted = [book.cover, book.thumb]
    .filter(Boolean)
    .map((value) => String(value).replace(/^\/?books\//, "").replace(/^(covers|thumbs)\//, ""));
  for (const name of wanted) {
    const hit = coverByLower.get(name.toLowerCase());
    if (hit) return hit;
  }
  const stems = wanted.map((name) => basename(name, extname(name)).toLowerCase());
  for (const file of coverFiles) {
    if (stems.includes(basename(file, extname(file)).toLowerCase())) return file;
  }
  return null;
}

// Several titles are listed twice: an early numeric page plus a later full
// build of the same game. The later record is the maintained one.
const games = [];
const byNorm = new Map();
for (const book of books) {
  const norm = normOf(book.name);
  if (!norm || !book.name || !book.url) continue;
  const inner = String(book.url).replace(/^\/books\/html\//, "");
  if (!inner || inner === String(book.url)) throw new Error("Unexpected book url: " + book.url);
  const game = {
    norm,
    name: String(book.name),
    inner,
    id: shortId(norm),
    cover: resolveCover(book),
    seq: Number(book.id) || 0,
  };
  const current = byNorm.get(norm);
  if (!current) {
    byNorm.set(norm, game);
    games.push(game);
  } else if (game.seq > current.seq) {
    Object.assign(current, game);
  }
}
const seen = new Set(games.map((game) => game.id));
if (seen.size !== games.length) throw new Error("endis id collision");
console.log("source books:", books.length, "imported games:", games.length);

/* ---------- catalog ---------- */
const catalogPath = resolve(root, "static/shared/provider-catalog.json");
const catalog = JSON.parse(await readFile(catalogPath, "utf8"));
const endisNorms = new Set(games.map((game) => game.norm));
const normOfEntry = (entry) => normOf(entry.norm || entry.name || entry.id);
const removed = catalog.games.filter((entry) => endisNorms.has(normOfEntry(entry)));
const removedByProvider = {};
for (const entry of removed) removedByProvider[entry.provider] = (removedByProvider[entry.provider] || 0) + 1;
console.log("overlapping catalog entries to remove:", removed.length, removedByProvider);

const entries = games.map((game) => ({
  id: PROVIDER + ":" + game.id,
  provider: PROVIDER,
  name: game.name,
  file: RAW + "html/" + game.inner,
  mount: MOUNT + game.inner,
  cover: game.cover ? PICTURES + game.cover : null,
  norm: game.norm,
}));

/* ---------- cover artwork ---------- */
const missingCovers = games.filter((game) => !game.cover).map((game) => game.name);
console.log("games without a cover:", missingCovers.length, missingCovers.slice(0, 10).join(", "));

/* ---------- old artwork ---------- */
const artPath = resolve(root, "static/games/game-art.js");
const artSource = await readFile(artPath, "utf8");
const artLines = artSource.split("\n");
const artEntries = [];
for (const line of artLines) {
  const match = /^\s*"([^"]+)":\s*"([^"]+)",?$/.exec(line);
  if (match) artEntries.push({ key: match[1], value: match[2], line });
}
const coverOfNorm = new Map(games.map((game) => [game.norm, game.cover]));
const staleArt = artEntries.filter((entry) => endisNorms.has(normId(entry.key)));
console.log("artwork keys to replace:", staleArt.length);

if (dryRun) {
  console.log("dry run: no files written");
  process.exit(0);
}

/* ---------- copy covers ---------- */
const coversToCopy = [...new Set(games.map((game) => game.cover).filter(Boolean))];
await mkdir(resolve(root, "static/game-pictures/endis"), { recursive: true });
for (const file of coversToCopy) {
  await cp(resolve(source, "covers", file), resolve(root, "static/game-pictures/endis", file));
}
console.log("covers copied:", coversToCopy.length);

/* ---------- remove the replaced copies ---------- */
const slugOf = (value) =>
  value
    .split("/")
    .map((part) => part.replace(/[^a-zA-Z0-9._-]/g, "_"))
    .filter(Boolean)
    .join("/");
let removedFiles = 0;
for (const entry of removed) {
  const target = resolve(root, "static/games", entry.provider + "/" + slugOf(entry.file));
  await rm(target, { force: true });
  removedFiles++;
}

const flatHtml = await readdir(resolve(root, "static/games"), { withFileTypes: true });
let removedFlat = 0;
for (const dirent of flatHtml) {
  if (!dirent.isFile() || !/\.(html|htm)$/i.test(dirent.name)) continue;
  if (!endisNorms.has(normId(dirent.name.replace(/\.html?$/i, "")))) continue;
  await rm(resolve(root, "static/games", dirent.name), { force: true });
  removedFlat++;
}
console.log("local game files removed:", removedFiles, "flat UGS copies removed:", removedFlat);

/* Repoint the old artwork keys at the endis cover so the games are still
   recognizable when addressed by their previous id. */
let removedPictures = 0;
const nextArtLines = [];
const coverByKey = new Map(staleArt.map((entry) => [entry.key, coverOfNorm.get(normId(entry.key))]));
for (const line of artLines) {
  const match = /^\s*"([^"]+)":\s*"([^"]+)",?$/.exec(line);
  if (!match) {
    nextArtLines.push(line);
    continue;
  }
  const key = match[1], value = match[2];
  if (!endisNorms.has(normId(key))) {
    nextArtLines.push(line);
    continue;
  }
  const cover = coverByKey.get(key);
  if (!cover) continue;
  const indent = line.slice(0, line.indexOf('"'));
  nextArtLines.push(`${indent}${JSON.stringify(key)}: ${JSON.stringify(PICTURES + cover)},`);
}
// the map ends with a bare `};` after the last entry, which may now be the
// line we appended a trailing comma to - normalise it.
for (let i = nextArtLines.length - 1; i >= 0; i--) {
  if (/^\s*"[^"]+":\s*"[^"]+",$/.test(nextArtLines[i])) {
    nextArtLines[i] = nextArtLines[i].replace(/,$/, "");
    break;
  }
  if (/^\s*"[^"]+":\s*"[^"]+"$/.test(nextArtLines[i])) break;
}
await writeFile(artPath, nextArtLines.join("\n"), "utf8");

for (const entry of staleArt) {
  if (!entry.value.startsWith("game-pictures/")) continue;
  const relative = entry.value.slice("game-pictures/".length);
  if (relative.startsWith("endis/")) continue;
  const cover = coverOfNorm.get(normId(entry.key));
  if (cover && PICTURES + cover === entry.value) continue;
  const target = resolve(root, "static/game-pictures", relative);
  const info = await stat(target).catch(() => null);
  if (info?.isFile()) {
    await rm(target, { force: true });
    removedPictures++;
  }
}
console.log("old cover files removed:", removedPictures);

/* ---------- write the catalog ---------- */
catalog.games = catalog.games.filter((entry) => !endisNorms.has(normOfEntry(entry)));
catalog.games.push(...entries);
const counts = {};
for (const game of catalog.games) counts[game.provider] = (counts[game.provider] || 0) + 1;
catalog.counts = counts;
catalog.sources[PROVIDER] = SOURCE_PAGE;
for (const key of Object.keys(catalog.sources)) {
  if (!catalog.counts[key]) delete catalog.sources[key];
}
await writeFile(catalogPath, JSON.stringify(catalog, null, 2) + "\n", "utf8");
console.log("catalog games:", catalog.games.length, "| endis:", counts[PROVIDER]);
