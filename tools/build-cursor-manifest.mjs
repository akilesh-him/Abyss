#!/usr/bin/env node
/* Builds img/cursors/manifest.json from the SVG files in img/cursors/.
 *
 * Run with `npm run cursors:manifest` (tools/build.mjs runs it automatically).
 * Only files that really start with an <svg> element become cursors: some files
 * in this folder are saved web pages with an .svg extension and would render as
 * broken images. Identical artwork is kept once, preferring the first id in
 * PREFERRED_ORDER. Hotspots are in the cursor's CSS pixel size.
 */
import { readdir, readFile, writeFile } from "node:fs/promises";
import { createHash } from "node:crypto";
import { resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const directory = resolve(root, "static/img/cursors");
const output = resolve(directory, "manifest.json");

const PREFERRED_ORDER = ["school-circle", "crosshair", "grabbing", "hand2", "move"];
const NAMES = {
  "school-circle": "Circle",
  crosshair: "Crosshair",
  grabbing: "Grabbing",
  hand2: "Hand",
  move: "Move",
};
const HOTSPOTS = {
  "school-circle": "6 2",
  hand2: "10 4",
  grabbing: "10 6",
};

const title = (id) =>
  id
    .split(/[-_]/)
    .filter(Boolean)
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(" ");

const files = (await readdir(directory))
  .filter((name) => name.toLowerCase().endsWith(".svg"))
  .sort((a, b) => {
    const rank = (name) => {
      const id = name.replace(/\.svg$/i, "");
      const index = PREFERRED_ORDER.indexOf(id);
      return index === -1 ? PREFERRED_ORDER.length : index;
    };
    return rank(a) - rank(b) || a.localeCompare(b);
  });

const seen = new Set();
const cursors = [];

for (const file of files) {
  const source = await readFile(resolve(directory, file), "utf8");
  if (!source.trimStart().startsWith("<svg")) continue;
  const id = file.replace(/\.svg$/i, "").toLowerCase().replace(/[^a-z0-9-]+/g, "-");
  if (!id || seen.has(id)) continue;
  const hash = createHash("sha1").update(source.replace(/\s+/g, " ")).digest("hex");
  if (seen.has(hash)) continue;
  seen.add(hash);
  seen.add(id);
  const width = Number(/\bwidth="(\d+(?:\.\d+)?)"/.exec(source)?.[1]) || 24;
  const height = Number(/\bheight="(\d+(?:\.\d+)?)"/.exec(source)?.[1]) || 24;
  cursors.push({
    id,
    name: NAMES[id] || title(id),
    hotspot: HOTSPOTS[id] || `${Math.round(width / 2)} ${Math.round(height / 2)}`,
  });
}

if (!cursors.length) {
  console.error("No usable cursor SVGs found in img/cursors/.");
  process.exit(1);
}

await writeFile(output, `${JSON.stringify({ cursors }, null, 2)}\n`);
console.log(`Wrote ${cursors.length} cursors to img/cursors/manifest.json: ${cursors.map((c) => c.id).join(", ")}`);
