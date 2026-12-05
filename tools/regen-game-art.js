const fs = require("fs");
const path = require("path");

const root = path.join(__dirname, "..");
const picsDir = path.join(root, "static", "game-pictures");
const artPath = path.join(root, "static", "games", "game-art.js");

function parseExisting(filePath) {
  const content = fs.readFileSync(filePath, "utf8");
  const map = {};
  const re = /^\s*"([^"]+)":\s*"([^"]+)",?\s*$/gm;
  let m;
  while ((m = re.exec(content)) !== null) {
    map[m[1]] = m[2];
  }
  return map;
}

const existing = parseExisting(artPath);

// Covers also live in subdirectories (game-pictures/endis/...), so the scan has
// to recurse; a top-level-only readdir silently dropped every nested entry.
function collect(dir, prefix, out) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const rel = prefix ? prefix + "/" + entry.name : entry.name;
    if (entry.isDirectory()) {
      collect(path.join(dir, entry.name), rel, out);
      continue;
    }
    if (entry.name === "README.txt") continue;
    out.push(rel);
  }
}

const files = [];
collect(picsDir, "", files);

const result = {};
for (const rel of files) {
  const ext = path.extname(rel);
  const base = path.basename(rel, ext);
  // Nested covers belong to the Endis import, which assigns the game id
  // (`endis/2048.png` -> `cl2048`); only refresh keys that already exist so a
  // regeneration never invents an id. Flat files are named after the id.
  const nested = rel.includes("/");
  const key = nested ? "cl" + base : base;
  if (nested && !(key in existing)) continue;
  if (!(key in result)) result[key] = `game-pictures/${rel}`;
}

// Anything the directory scan cannot reproduce (hand-maintained ids, remapped
// artwork) is carried over so a regeneration never deletes a working cover.
for (const [key, val] of Object.entries(existing)) {
  if (!(key in result)) result[key] = val;
}

const keys = Object.keys(result).sort((a, b) => a.localeCompare(b));
let out = "window.SlipstreamGameArt = {\n";
for (let i = 0; i < keys.length; i++) {
  const k = keys[i];
  const v = result[k];
  out += `  ${JSON.stringify(k)}: ${JSON.stringify(v)}${i === keys.length - 1 ? "" : ","}\n`;
}
out += "};\n";

fs.writeFileSync(artPath, out, "utf8");

const lines = out.trimEnd().split(/\r?\n/);
console.log(`ENTRIES:${keys.length}`);
console.log("FIRST5:");
for (const l of lines.slice(0, 5)) console.log(l);
console.log("LAST5:");
for (const l of lines.slice(-5)) console.log(l);
