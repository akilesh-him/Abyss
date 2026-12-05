// Downloads game cover art via Exa search (semantic web search with image extraction).
//   EXA_API_KEY=xxxx node tools/fetch-game-pictures-exa.js [maxGames]
// Exa is a semantic web search API (not Google image search). It returns web pages
// matching the query, and we extract image URLs from those pages via imageLinks.
const fs = require('fs'), path = require('path');
global.window = {};
require('../static/games/games-data.js');
const ids = window.UBG_GAMES_SNAPSHOT, titles = window.UBG_GAME_TITLES || {};
const EXA_API_KEY = process.env.EXA_API_KEY;
if (!EXA_API_KEY) { console.error('Set EXA_API_KEY first.'); process.exit(1); }
if (!Array.isArray(ids) || !ids.length) { console.error('Games snapshot did not load; run from a full checkout.'); process.exit(1); }
// Cover art is served from static/ alongside games/game-art.js, so it has to be
// written there; a sibling ./game-pictures directory is never published.
const out = path.join(__dirname, '..', 'static', 'game-pictures');
fs.mkdirSync(out, { recursive: true });
const max = +process.argv[2] || 50;
const missFile = path.join(__dirname, 'no-picture-exa.json');
// Write the miss list through a temp file and rename so an interrupted run can
// never leave half a JSON array behind (which silently reset every retry).
function saveMisses() {
  const tmp = missFile + '.tmp';
  fs.writeFileSync(tmp, JSON.stringify(misses));
  fs.renameSync(tmp, missFile);
}
let misses = [];
try {
  const parsed = JSON.parse(fs.readFileSync(missFile, 'utf8'));
  if (Array.isArray(parsed)) misses = parsed.filter(id => typeof id === 'string');
} catch (e) {
  if (e.code !== 'ENOENT') console.warn(`Ignoring unreadable ${path.basename(missFile)}; starting a fresh list.`);
}

// Build a human-readable name from a game id.
// ids look like "cl1", "cl1on1soccer", "clsupermariokart" etc.
const nameOf = id => {
  if (titles[id]) return titles[id];
  let n = id.replace(/^cl/i, '');
  // Insert spaces before capital letters: "superMarioKart" -> "super Mario Kart"
  n = n.replace(/([a-z])([A-Z])/g, '$1 $2');
  // Insert spaces before sequences of digits: "2048" stays, "1on1" -> "1 on 1"
  n = n.replace(/(\d)([a-zA-Z])/g, '$1 $2');
  n = n.replace(/([a-zA-Z])(\d)/g, '$1 $2');
  return n;
};

async function exaSearch(query) {
  const r = await fetch('https://api.exa.ai/search', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'x-api-key': EXA_API_KEY,
    },
    body: JSON.stringify({
      query,
      type: 'auto',
      numResults: 5,
      contents: { highlights: true, extras: { imageLinks: 3 } },
    }),
  });
  if (r.status === 429) { console.log('Exa rate limited.'); return null; }
  if (!r.ok) { console.error('Exa API error', r.status, await r.text().slice(0, 200)); return null; }
  return await r.json();
}

function looksLikeCover(url) {
  if (!url) return false;
  const u = url.toLowerCase();
  // Reject obvious non-cover images
  if (/icon|logo|favicon|avatar|sprite|banner|ad\b|thumb|crop_|_?\d+x\d+|\.96x96|\.120x630/.test(u)) return false;
  return true;
}

(async () => {
  let done = 0, searched = 0;
  for (const id of ids) {
    if (done >= max) break;
    // Skip if a picture already exists for this id (any extension)
    const existing = fs.readdirSync(out).find(f => f.startsWith(id + '.'));
    if (existing || misses.includes(id)) continue;

    const name = nameOf(id);
    const q = name + ' game cover art';
    searched++;
    process.stdout.write(`[${done}/${max}] ${id} "${name}" ... `);
    const result = await exaSearch(q);
    if (!result) { console.log('API ERROR'); misses.push(id); saveMisses(); continue; }

    // Gather candidate image URLs from all results
    const candidates = [];
    for (const item of result.results || []) {
      if (item.image) candidates.push(item.image);
      if (item.extras && Array.isArray(item.extras.imageLinks)) candidates.push(...item.extras.imageLinks);
    }
    const unique = [...new Set(candidates)].filter(u => looksLikeCover(u));

    let saved = false;
    for (const url of unique.slice(0, 4)) {
      try {
        const img = await fetch(url, { signal: AbortSignal.timeout(8000) });
        if (!img.ok) continue;
        const ct = (img.headers.get('content-type') || '').toLowerCase();
        if (!ct.startsWith('image/')) continue;
        const buf = Buffer.from(await img.arrayBuffer());
        if (buf.length < 2000) continue; // too small, likely a pixel or spacer
        const ext = ct.includes('webp') ? 'webp' : ct.includes('png') ? 'png' : 'jpg';
        fs.writeFileSync(path.join(out, id + '.' + ext), buf);
        console.log(`saved ${id}.${ext} (${url.slice(0, 60)}...)`);
        saved = true;
        break;
      } catch (e) { /* try next candidate */ }
    }
    if (!saved) {
      console.log('NO IMAGE');
      misses.push(id);
    }
    saveMisses();
    done++;
  }
  console.log(`\nDone. Searched ${searched}, saved ${done}. Misses: ${misses.length}`);
})();