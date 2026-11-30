import { randomInt } from "node:crypto";
import { readFile, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { SURGE_MIRROR_HOSTS } from "../static/shared/surge-mirrors.mjs";

const adjectives = [
  "amber", "ancient", "azure", "bright", "brisk", "calm", "cobalt", "cosmic",
  "crystal", "curious", "daring", "distant", "dreamy", "electric", "emerald",
  "faint", "fancy", "fearless", "fluffy", "frosty", "gentle", "golden",
  "hidden", "honest", "icy", "indigo", "jolly", "kind", "lively", "lucky",
  "marble", "mellow", "mighty", "misty", "modern", "mossy", "neat", "noble",
  "orange", "patient", "peppy", "polished", "proud", "quiet", "rapid", "rustic",
  "silky", "silent", "silver", "solar", "steady", "super", "swift", "tender",
  "tidy", "tiny", "velvet", "vivid", "warm", "witty", "wooden", "yellow",
  "young", "zesty",
];

const nouns = [
  "acorn", "badger", "bamboo", "beacon", "bison", "bluebird", "breeze", "bridge",
  "brook", "canyon", "comet", "copper", "crane", "daisy", "delta", "dragon",
  "falcon", "fern", "finch", "forest", "foxglove", "garden", "glacier", "harbor",
  "heron", "island", "jasmine", "lantern", "maple", "meadow", "meteor", "moon",
  "mosaic", "mountain", "otter", "panda", "pebble", "planet", "plum", "pocket",
  "prairie", "quartz", "rabbit", "raven", "river", "rocket", "seashell", "sparrow",
  "spruce", "starling", "sunbeam", "thunder", "tulip", "valley", "willow", "window",
  "wonder", "woodland", "yonder", "zephyr", "zinnia", "voyage", "orchid", "ocean",
];

function pick(items) {
  return items[randomInt(items.length)];
}

function createHost() {
  return `abyss-cc-${pick(adjectives)}-${pick(nouns)}-${pick(adjectives)}-${pick(nouns)}.surge.sh`;
}

export function createRandomMirrorHosts(existingHosts, count) {
  const hosts = [...existingHosts];
  const known = new Set(hosts);
  while (hosts.length < existingHosts.length + count) {
    const host = createHost();
    if (!known.has(host)) {
      hosts.push(host);
      known.add(host);
    }
  }
  return hosts;
}

function usage() {
  console.error("Usage: npm run surge:add -- [count (1-50)]");
  process.exitCode = 1;
}

async function main() {
  const countArg = process.argv[2] ?? "1";
  if (!/^\d+$/.test(countArg)) return usage();
  const count = Number(countArg);
  if (count < 1 || count > 50) return usage();

  const hosts = createRandomMirrorHosts(SURGE_MIRROR_HOSTS, count);

  const moduleSource = `export const SURGE_MIRROR_HOSTS = Object.freeze(${JSON.stringify(hosts, null, 2)});\n`;
  const docs = await readFile(new URL("../docs/SURGE_MIRRORS.md", import.meta.url), "utf8");
  const listStart = docs.indexOf("\n- https://");
  const configureStart = docs.indexOf("\n## Configure deployment");
  if (listStart < 0 || configureStart < 0) {
    throw new Error("Could not locate the mirror list in docs/SURGE_MIRRORS.md.");
  }
  const updatedDocs = `${docs.slice(0, listStart)}\n${hosts.map((host) => `- https://${host}`).join("\n")}${docs.slice(configureStart)}`;

  await writeFile(new URL("../static/shared/surge-mirrors.mjs", import.meta.url), moduleSource);
  await writeFile(new URL("../docs/SURGE_MIRRORS.md", import.meta.url), updatedDocs);
  console.log(`Added ${count} mirror${count === 1 ? "" : "s"}:`);
  for (const host of hosts.slice(-count)) console.log(`https://${host}`);
  console.log("Commit and push these changes to main to deploy them.");
}

if (process.argv[1] && fileURLToPath(import.meta.url) === resolve(process.argv[1])) {
  await main();
}
