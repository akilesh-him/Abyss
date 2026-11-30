#!/usr/bin/env node
/* Adds web game ports from the Ultimate Catalog of Web Game Ports into the
 * bundled provider catalog. Web ports already present under any provider are
 * skipped by normalized game name. Sources without a playable page or repository
 * link are skipped. Run with: node tools/add-webports.mjs [--dry-run] */
import { readFile, writeFile } from "node:fs/promises";
import { resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const catalogPath = resolve(root, "static/shared/provider-catalog.json");
const listUrl =
  "https://raw.githubusercontent.com/Carter54git/Ultimate-Catalog-Of-Web-Game-Ports/main/README.md";
const provider = "ultimate-catalog";
const dryRun = process.argv.includes("--dry-run");

function normOf(value) {
  return String(value || "")
    .toLowerCase()
    .replace(/[^a-z0-9]/g, "");
}

function shortId(value) {
  let hash = 0;
  const input = String(value);
  for (let i = 0; i < input.length; i++) {
    hash = (hash * 31 + input.charCodeAt(i)) | 0;
  }
  return (hash >>> 0).toString(16).padStart(8, "0").slice(0, 8);
}

async function fetchText(url) {
  const response = await fetch(url, {
    redirect: "follow",
    headers: { "User-Agent": "Mozilla/5.0 (compatible; SlipstreamWebPorts/1.0)" },
    signal: AbortSignal.timeout(30000),
  });
  if (!response.ok) throw new Error("HTTP " + response.status);
  return response.text();
}

function parseList(markdown) {
  const sections = [];
  let current = null;
  for (const line of markdown.split(/\r?\n/)) {
    const heading = /^## ([A-Z]) <sub>· (\d+)<\/sub>$/.exec(line);
    if (heading) {
      current = { letter: heading[1], count: Number(heading[2]), games: [] };
      sections.push(current);
      continue;
    }
    if (!current) continue;
    if (!line.startsWith("|")) continue;
    const cells = line
      .trim()
      .replace(/^\||\|$/g, "")
      .split("|")
      .map((cell) => cell.trim());
    if (cells.length < 3) continue;
    const name = cells[0].replace(/^⭐\s*/, "").trim();
    if (!name || /^-+$/.test(name) || /^Game$/.test(name)) continue;
    const play = /\[[^\]]*\]\((https?:\/\/[^)]+)\)/.exec(cells[1])?.[1] || "";
    const source = /\[[^\]]*\]\((https?:\/\/[^)]+)\)/.exec(cells[2])?.[1] || "";
    current.games.push({ name, play, source });
  }
  return sections.flatMap((section) => section.games);
}

const catalog = JSON.parse(await readFile(catalogPath, "utf8"));
const markdown = await fetchText(listUrl);
const webports = parseList(markdown);
const existing = new Set(
  catalog.games.map((game) => normOf(game.norm || game.name || game.id)),
);
const additions = [];
const seen = new Set();
for (const game of webports) {
  const norm = normOf(game.name);
  if (!norm || seen.has(norm)) continue;
  seen.add(norm);
  const file = game.play || game.source;
  if (!file) continue;
  if (existing.has(norm)) continue;
  existing.add(norm);
  additions.push({
    id: provider + ":" + shortId(norm),
    provider,
    name: game.name,
    file,
    cover: null,
    norm,
  });
}

console.log("webport rows parsed:", webports.length);
console.log("additions to catalog:", additions.length);
const bySource = additions.filter((game) => !game.file.startsWith("https://github.com/"));
console.log("additions with playable page:", bySource.length);
console.log("additions source-only:", additions.length - bySource.length);

if (dryRun) process.exit(0);

catalog.games.push(...additions);
catalog.counts[provider] = additions.length;
catalog.sources[provider] = "https://github.com/Carter54git/Ultimate-Catalog-Of-Web-Game-Ports";
const counts = {};
for (const game of catalog.games) {
  counts[game.provider] = (counts[game.provider] || 0) + 1;
}
catalog.counts = counts;
await writeFile(catalogPath, JSON.stringify(catalog, null, 2) + "\n");
console.log("wrote", catalogPath, "with", additions.length, "new games");
