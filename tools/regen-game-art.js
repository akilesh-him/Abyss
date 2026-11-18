const fs = require('fs');
const path = require('path');

const root = 'C:\\Users\\haris\\StudioProjects\\Tardigrade-FR3';
const picsDir = path.join(root, 'game-pictures');
const artPath = path.join(root, 'js', 'game-art.js');

function isSpecialKey(key) {
  if (key === 'wispcraft') return true;
  if (!key.startsWith('cl')) return true;
  if (/\s/.test(key)) return true;
  if (/[A-Z]/.test(key)) return true;
  return false;
}

function parseExisting(filePath) {
  const content = fs.readFileSync(filePath, 'utf8');
  const map = {};
  const re = /^\s*"([^"]+)":\s*"([^"]+)",?\s*$/gm;
  let m;
  while ((m = re.exec(content)) !== null) {
    map[m[1]] = m[2];
  }
  return map;
}

const existing = parseExisting(artPath);
const files = fs.readdirSync(picsDir).filter(f => {
  if (f === 'README.txt') return false;
  const full = path.join(picsDir, f);
  try { return fs.statSync(full).isFile(); } catch { return false; }
});

const result = {};
for (const f of files) {
  const ext = path.extname(f);
  const key = path.basename(f, ext);
  result[key] = `game-pictures/${f}`;
}

// Preserve special-case keys from existing (wispcraft and non-cl/spaces/capitals)
for (const [key, val] of Object.entries(existing)) {
  if (isSpecialKey(key)) {
    // keep existing mapping if key not produced from directory, otherwise ensure present
    if (!(key in result)) {
      result[key] = val;
    }
  }
}

const keys = Object.keys(result).sort((a, b) => a.localeCompare(b));
let out = 'window.SlipstreamGameArt = {\n';
for (let i = 0; i < keys.length; i++) {
  const k = keys[i];
  const v = result[k];
  const comma = i === keys.length - 1 ? '' : ',';
  out += `  ${JSON.stringify(k)}: ${JSON.stringify(v)}${comma}\n`;
}
out += '};\n';

fs.writeFileSync(artPath, out, 'utf8');

const lines = out.trimEnd().split(/\r?\n/);
console.log(`ENTRIES:${keys.length}`);
console.log('FIRST5:');
for (const l of lines.slice(0, 5)) console.log(l);
console.log('LAST5:');
for (const l of lines.slice(-5)) console.log(l);
