// Publish the main web app (static/, minus the games library) to here.now.
// Anonymous publish: no API key, the Site expires after 24h and comes with a claim URL.
import fs from 'node:fs/promises';
import path from 'node:path';

const ROOT = path.resolve('static');
const SKIP_DIRS = new Set(['games', 'game-pictures']);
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
};

const typeFor = (p) => TYPES[path.extname(p).toLowerCase()] || 'application/octet-stream';

async function walk(dir, rel = '') {
  const out = [];
  for (const entry of await fs.readdir(dir, { withFileTypes: true })) {
    const abs = path.join(dir, entry.name);
    const relPath = rel ? `${rel}/${entry.name}` : entry.name;
    if (entry.isDirectory()) {
      if (!rel && SKIP_DIRS.has(entry.name)) continue;
      out.push(...(await walk(abs, relPath)));
    } else if (entry.isFile()) {
      const stat = await fs.stat(abs);
      out.push({ abs, rel: relPath, size: stat.size, contentType: typeFor(relPath) });
    }
  }
  return out;
}

async function main() {
  const files = (await walk(ROOT)).sort((a, b) => a.rel.localeCompare(b.rel));
  const totalBytes = files.reduce((n, f) => n + f.size, 0);
  console.log(`files: ${files.length}, total: ${(totalBytes / 1048576).toFixed(1)} MiB`);

  const createRes = await fetch(`${API}/publish`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'X-HereNow-Client': CLIENT },
    body: JSON.stringify({ files: files.map((f) => ({ path: f.rel, size: f.size, contentType: f.contentType })) }),
  });
  const created = await createRes.json();
  if (!createRes.ok) {
    console.error('create failed', createRes.status, JSON.stringify(created));
    process.exit(1);
  }
  await fs.writeFile('tmp/herenow-create.json', JSON.stringify(created, null, 2));
  const slug = created.slug || created.site?.slug;
  const versionId = created.versionId || created.upload?.versionId || created.version?.id;
  const uploads = created.uploads || created.upload?.uploads;
  if (!slug || !versionId || !Array.isArray(uploads)) {
    console.error('unexpected create response keys:', Object.keys(created));
    process.exit(1);
  }
  console.log(`created slug=${slug} version=${versionId} uploads=${uploads.length}`);

  const byPath = new Map(uploads.map((u) => [u.path, u]));
  let done = 0;
  let bytes = 0;
  const failures = [];

  const putFile = async (file, target, attempt) => {
    const body = await fs.readFile(file.abs);
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 180_000);
    try {
      const res = await fetch(target.url, {
        method: 'PUT',
        headers: { ...(target.headers || {}), 'content-type': file.contentType },
        body,
        signal: controller.signal,
      });
      if (!res.ok) throw new Error(`${res.status} ${(await res.text()).slice(0, 200)}`);
    } catch (err) {
      if (attempt < 4) {
        await new Promise((r) => setTimeout(r, 1500 * attempt));
        return putFile(file, target, attempt + 1);
      }
      throw err;
    } finally {
      clearTimeout(timer);
    }
  };

  async function uploadOne(file, map = byPath) {
    const target = map.get(file.rel);
    if (!target?.url) {
      failures.push({ file, reason: 'no upload url' });
      return;
    }
    try {
      await putFile(file, target, 1);
    } catch (err) {
      failures.push({ file, reason: String(err.message || err).slice(0, 200) });
      return;
    }
    done += 1;
    bytes += file.size;
    if (done % 25 === 0 || done === files.length) {
      console.log(`uploaded ${done}/${files.length} (${(bytes / 1048576).toFixed(1)} MiB) failures=${failures.length}`);
    }
  }

  async function runQueue(list, map) {
    const queue = [...list];
    const workers = Array.from({ length: 4 }, async () => {
      for (let next = queue.shift(); next; next = queue.shift()) await uploadOne(next, map);
    });
    await Promise.all(workers);
  }

  await runQueue(files, byPath);

  // Presigned URLs can expire mid-run; refresh and retry whatever failed.
  if (failures.length) {
    console.log(`retrying ${failures.length} failed uploads after refreshing URLs`);
    const refreshed = await fetch(`${API}/publish/${slug}/uploads/refresh`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'X-HereNow-Client': CLIENT },
      body: JSON.stringify({ versionId }),
    });
    const refreshBody = await refreshed.json();
    const refreshedUploads = refreshBody.uploads || refreshBody.upload?.uploads;
    if (!refreshed.ok || !Array.isArray(refreshedUploads)) {
      console.error('refresh failed', refreshed.status, JSON.stringify(refreshBody).slice(0, 300));
    } else {
      const refreshedMap = new Map(refreshedUploads.map((u) => [u.path, u]));
      const retryFiles = failures.map((f) => f.file);
      failures.length = 0;
      await runQueue(retryFiles, refreshedMap);
    }
  }

  if (failures.length) {
    console.error('upload failures:');
    failures.forEach((f) => console.error(' -', f.file.rel, f.reason));
  }

  const finalRes = await fetch(`${API}/publish/${slug}/finalize`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'X-HereNow-Client': CLIENT },
    body: JSON.stringify({ versionId }),
  });
  const finalized = await finalRes.json();
  await fs.writeFile('tmp/herenow-finalize.json', JSON.stringify(finalized, null, 2));
  if (!finalRes.ok) {
    console.error('finalize failed', finalRes.status, JSON.stringify(finalized));
    process.exit(1);
  }
  console.log('FINALIZE', JSON.stringify({ siteUrl: finalized.siteUrl, claimUrl: finalized.claimUrl, warnings: finalized.warnings, expiresAt: finalized.expiresAt }));
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
