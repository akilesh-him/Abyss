// Publish 20 separate anonymous here.now Sites (each expires in 24h, each with its own claim URL).
import fs from 'node:fs/promises';
import path from 'node:path';

const ROOT = path.resolve('static');
const CLIENT = 'freebuff/codebuff';
const API = 'https://here.now/api/v1';

const TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.htm': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
  '.map': 'application/json; charset=utf-8',
  '.txt': 'text/plain; charset=utf-8',
  '.md': 'text/markdown; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.gif': 'image/gif',
  '.ico': 'image/x-icon',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.ttf': 'font/ttf',
  '.otf': 'font/otf',
  '.mp4': 'video/mp4',
  '.webm': 'video/webm',
  '.mp3': 'audio/mpeg',
  '.ogg': 'audio/ogg',
  '.wav': 'audio/wav',
  '.wasm': 'application/wasm',
  '.zip': 'application/zip',
  '.gz': 'application/gzip',
  '.xz': 'application/x-xz',
  '.tar': 'application/x-tar',
  '.iso': 'application/octet-stream',
  '.bin': 'application/octet-stream',
};
const typeFor = (p) => TYPES[path.extname(p).toLowerCase()] || 'application/octet-stream';

// Everything the SPA shell needs (games library, VMs, terminal, boxedwine and apps are excluded).
const CORE = [
  'index.html', 'ai-share.html', 'ide.html', 'vm-desktop.html', 'win32.html',
  'sw.js', 'uv.config.js', '_headers', 'CNAME', 'google27e80a49e4e7d982.html',
  'account', 'ai', 'baremux', 'browser', 'chat', 'controller-v2', 'desktops-page',
  'epoxy', 'ide', 'img', 'links', 'media', 'os', 'proxy-sherpa', 'proxy-v2',
  'public', 'runtimes', 'scramjet', 'scramjet-v2', 'shared', 'sherpa', 'store', 'uv',
  'games', // top-level JS only; subfolders are skipped below
];

const SKIP_DIRS = new Set(['game-pictures']);

async function walk(dir, rel, isTop) {
  const out = [];
  for (const entry of await fs.readdir(dir, { withFileTypes: true })) {
    const abs = path.join(dir, entry.name);
    const relPath = rel ? `${rel}/${entry.name}` : entry.name;
    if (entry.isDirectory()) {
      if (entry.name === 'games' || SKIP_DIRS.has(entry.name)) continue; // games: top-level scripts only
      out.push(...(await walk(abs, relPath, false)));
    } else if (entry.isFile()) {
      const stat = await fs.stat(abs);
      out.push({ abs, rel: relPath, size: stat.size, contentType: typeFor(relPath) });
    }
  }
  return out;
}

async function collect(entries) {
  const files = [];
  for (const entry of entries) {
    const abs = path.join(ROOT, entry);
    const stat = await fs.stat(abs);
    if (stat.isDirectory() && entry === 'games') {
      // Only the shared game scripts at games/*.js, never the multi-GB game folders.
      for (const sub of await fs.readdir(abs, { withFileTypes: true })) {
        if (!sub.isFile() || !/\.(m?js|css)$/i.test(sub.name)) continue;
        const subAbs = path.join(abs, sub.name);
        const subStat = await fs.stat(subAbs);
        files.push({ abs: subAbs, rel: `games/${sub.name}`, size: subStat.size, contentType: typeFor(sub.name) });
      }
    } else if (stat.isDirectory()) files.push(...(await walk(abs, entry, true)));
    else files.push({ abs, rel: entry, size: stat.size, contentType: typeFor(entry) });
  }
  const seen = new Set();
  return files
    .filter((f) => (seen.has(f.rel) ? false : seen.add(f.rel)))
    .sort((a, b) => a.rel.localeCompare(b.rel));
}

async function upload(file, target, attempt = 1) {
  const body = await fs.readFile(file.abs);
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 240_000);
  try {
    const res = await fetch(target.url, {
      method: 'PUT',
      headers: { ...(target.headers || {}), 'content-type': file.contentType },
      body,
      signal: controller.signal,
    });
    if (!res.ok) throw new Error(`${res.status} ${(await res.text()).slice(0, 160)}`);
  } catch (err) {
    if (attempt < 5) {
      await new Promise((r) => setTimeout(r, 1200 * attempt));
      return upload(file, target, attempt + 1);
    }
    throw err;
  } finally {
    clearTimeout(timer);
  }
}

async function publishSite(site) {
  const files = await collect(site.entries);
  const totalBytes = files.reduce((n, f) => n + f.size, 0);
  console.log(`\n=== [${site.id}] ${site.label}: ${files.length} files, ${(totalBytes / 1048576).toFixed(1)} MiB`);

  let created;
  for (let attempt = 1; ; attempt += 1) {
    const res = await fetch(`${API}/publish`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'X-HereNow-Client': CLIENT },
      body: JSON.stringify({ files: files.map((f) => ({ path: f.rel, size: f.size, contentType: f.contentType })) }),
    });
    created = await res.json();
    if (res.ok) break;
    if (attempt >= 4) throw new Error(`create failed ${res.status} ${JSON.stringify(created).slice(0, 300)}`);
    console.log(`[${site.id}] create ${res.status}, retrying in ${5 * attempt}s`);
    await new Promise((r) => setTimeout(r, 5000 * attempt));
  }

  const slug = created.slug || created.site?.slug;
  const versionId = created.versionId || created.upload?.versionId || created.version?.id;
  const uploads = created.uploads || created.upload?.uploads;
  if (!slug || !versionId || !Array.isArray(uploads)) throw new Error(`unexpected create response: ${JSON.stringify(Object.keys(created))}`);
  console.log(`[${site.id}] slug=${slug} uploads=${uploads.length}`);

  const byPath = new Map(uploads.map((u) => [u.path, u]));
  const failures = [];
  let done = 0;
  let bytes = 0;

  async function runQueue(list, map) {
    const queue = [...list];
    const workers = Array.from({ length: 6 }, async () => {
      for (let next = queue.shift(); next; next = queue.shift()) {
        const target = map.get(next.rel);
        if (!target?.url) { failures.push({ file: next, reason: 'no upload url' }); continue; }
        try {
          await upload(next, target);
          done += 1;
          bytes += next.size;
          if (done % 50 === 0 || done === files.length) {
            console.log(`[${site.id}] ${done}/${files.length} (${(bytes / 1048576).toFixed(1)} MiB) fail=${failures.length}`);
          }
        } catch (err) {
          failures.push({ file: next, reason: String(err.message || err).slice(0, 160) });
        }
      }
    });
    await Promise.all(workers);
  }

  await runQueue(files, byPath);

  if (failures.length) {
    console.log(`[${site.id}] refreshing ${failures.length} failed upload URLs`);
    const retryFiles = failures.map((f) => f.file);
    failures.length = 0;
    const refreshed = await fetch(`${API}/publish/${slug}/uploads/refresh`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'X-HereNow-Client': CLIENT },
      body: JSON.stringify({ versionId }),
    });
    const body = await refreshed.json();
    const list = body.uploads || body.upload?.uploads;
    if (refreshed.ok && Array.isArray(list)) {
      await runQueue(retryFiles, new Map(list.map((u) => [u.path, u])));
    } else {
      console.log(`[${site.id}] refresh failed ${refreshed.status}; retrying against original URLs`);
      await runQueue(retryFiles, byPath);
    }
  }

  const finalRes = await fetch(`${API}/publish/${slug}/finalize`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'X-HereNow-Client': CLIENT },
    body: JSON.stringify({ versionId }),
  });
  const finalized = await finalRes.json();
  if (!finalRes.ok) throw new Error(`finalize failed ${finalRes.status} ${JSON.stringify(finalized).slice(0, 300)}`);

  const result = {
    id: site.id,
    label: site.label,
    slug,
    siteUrl: finalized.siteUrl,
    link: `${finalized.siteUrl}${site.path}`,
    claimUrl: finalized.claimUrl,
    expiresAt: finalized.expiresAt,
    warnings: finalized.warnings || [],
    files: files.length,
    mib: Number((totalBytes / 1048576).toFixed(1)),
    uploadFailures: failures.length,
  };
  console.log(`[${site.id}] DONE ${result.link}`);
  return result;
}

const SITES = [
  { id: 'home', label: 'Main app — home', entries: CORE, path: 'index.html' },
  { id: 'ai', label: 'AI chat', entries: CORE, path: 'index.html#v-ai' },
  { id: 'apps', label: 'Apps library', entries: CORE, path: 'index.html#v-apps' },
  { id: 'movies', label: 'Movies', entries: CORE, path: 'index.html#v-movies' },
  { id: 'music', label: 'Music', entries: CORE, path: 'index.html#v-music' },
  { id: 'chat', label: 'Multiplayer chat', entries: CORE, path: 'index.html#v-chat' },
  { id: 'desktops', label: 'Cloud desktops', entries: CORE, path: 'index.html#v-desktops' },
  { id: 'firefox', label: 'Firefox browser', entries: CORE, path: 'index.html#v-firefox' },
  { id: 'settings', label: 'Settings', entries: CORE, path: 'index.html#v-settings' },
  { id: 'billing', label: 'Plans and billing', entries: CORE, path: 'index.html#v-billing' },
  { id: 'account', label: 'Account', entries: CORE, path: 'index.html#v-account' },
  { id: 'search', label: 'Search', entries: CORE, path: 'index.html#v-search' },
  { id: 'vms', label: 'Virtual machines', entries: CORE, path: 'index.html#v-vms' },
  { id: 'ide', label: 'Dev workspace', entries: CORE, path: 'ide.html' },
  { id: 'ai-share', label: 'AI screen-share flowchart', entries: CORE, path: 'ai-share.html' },
  { id: 'editor', label: 'HTML editor', entries: ['apps/editor.html', 'os/cursor.css'], path: 'apps/editor.html' },
  { id: 'wispcraft', label: 'WispCraft', entries: ['apps/wispcraft'], path: 'apps/wispcraft/index.html' },
  { id: 'win32', label: 'Windows desktop', entries: ['win32'], path: 'win32/index.html' },
  { id: 'ubuntu', label: 'Ubuntu VM', entries: ['vm', 'vm-desktop.html'], path: 'vm/ubuntu.html' },
  { id: 'roblox', label: 'Roblox webport', entries: ['roblox'], path: 'roblox/webport/index.html' },
];

if (process.env.DRY) {
  for (const site of SITES) {
    const files = await collect(site.entries);
    const total = files.reduce((n, f) => n + f.size, 0);
    console.log(`${site.id}: ${files.length} files, ${(total / 1048576).toFixed(1)} MiB`);
  }
  process.exit(0);
}

const outPath = 'tmp/herenow-batch.json';
let results = [];
try {
  results = JSON.parse(await fs.readFile(outPath, 'utf8'));
} catch {}
const doneIds = new Set(results.map((r) => r.id));

for (const site of SITES) {
  if (doneIds.has(site.id)) { console.log(`skipping ${site.id} (already published)`); continue; }
  try {
    results.push(await publishSite(site));
    await fs.writeFile(outPath, JSON.stringify(results, null, 2));
  } catch (err) {
    console.error(`[${site.id}] FAILED ${String(err.message || err)}`);
    results.push({ id: site.id, label: site.label, error: String(err.message || err) });
    await fs.writeFile(outPath, JSON.stringify(results, null, 2));
  }
}

console.log('\n=== SUMMARY ===');
for (const r of results) console.log(r.error ? `x ${r.id}: ${r.error}` : `+ ${r.id}: ${r.link} (${r.mib} MiB) exp=${r.expiresAt}`);
