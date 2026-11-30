/* Reorganises flat game files already present in games/ into games/<provider>/<path>
 * so provider files that share a basename do not overwrite each other. */
import { readFile, readdir, mkdir, rename, stat } from "node:fs/promises";
import { resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const gamesDir = resolve(root, "games");
const catalog = JSON.parse(await readFile(resolve(root, "static/shared/provider-catalog.json"), "utf8"));

const slug = (value) =>
  value
    .split("/")
    .map((part) => part.replace(/[^a-zA-Z0-9._-]/g, "_"))
    .filter(Boolean)
    .join("/");

// provider -> local path, plus the flat name that currently holds it
const byLocal = new Map();
const byFlat = new Map();
for (const game of catalog.games || []) {
  if (game.provider === "endis") continue; // vendored at games/endis/ already
  const local = game.provider + "/" + slug(game.file);
  byLocal.set(local, game.file.split("/").pop());
  const flat = game.file.split("/").pop();
  if (!byFlat.has(flat)) byFlat.set(flat, []);
  byFlat.get(flat).push(local);
}

const entries = await readdir(gamesDir, { withFileTypes: true });
let moved = 0;
let skipped = 0;
const flatFiles = entries.filter((entry) => entry.isFile() && entry.name !== "manifest.json");

for (const entry of flatFiles) {
  const candidates = byFlat.get(entry.name);
  if (!candidates) continue;
  // pick the provider target that does not already exist
  for (const local of candidates) {
    const target = resolve(gamesDir, local);
    try {
      await stat(target);
      continue;
    } catch {}
    try {
      await mkdir(dirname(target), { recursive: true });
      await rename(resolve(gamesDir, entry.name), target);
      moved++;
      break;
    } catch {}
  }
}
console.log("moved", moved, "skipped", skipped);
