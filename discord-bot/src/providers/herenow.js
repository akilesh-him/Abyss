import fs from 'node:fs';
import { readdir, readFile, stat } from 'node:fs/promises';
import path from 'node:path';
import mime from 'mime-types';
import { env, resolveBuildDir, sleep, truncate } from '../config.js';
import { LITE_SKIP_DIRS, LITE_SKIP_FILES } from './shared.js';

/**
 * anonymous here.now sites: create a version, PUT every file to its presigned
 * URL, then finalize. No Authorization header is sent, so each publish is an
 * anonymous site that expires after 24 hours.
 */
const DEFAULT_API_URL = 'https://here.now/api/v1/publish';
const CLIENT_HEADER = 'abyss-discord-bot/1.0';

// Anonymous uploads are for a working site, not a full mirror: the build is
// ~875 MB mostly because of game art and VM images. Use the same lite mirror
// as the other providers so the create/upload/finalize calls finish quickly.
const SKIP_DIRECTORIES = new Set(LITE_SKIP_DIRS);
const SKIP_FILES = new Set(LITE_SKIP_FILES);
const MAX_FILE_BYTES = 25 * 1024 * 1024;
const MAX_TOTAL_BYTES = 60 * 1024 * 1024;
const UPLOAD_CONCURRENCY = 6;
const UPLOAD_ATTEMPTS = 4;
const REQUEST_TIMEOUT_MS = 120 * 1000;

/** fetch with a timeout and one retry for network errors ("fetch failed"). */
async function request(url, init = {}, { attempts = 2 } = {}) {
  let lastError;
  for (let attempt = 1; attempt <= attempts; attempt += 1) {
    try {
      return await fetch(url, { ...init, signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS) });
    } catch (error) {
      const cause = error?.cause?.code || error?.cause?.message || '';
      lastError = new Error(
        `here.now request failed (${url.replace(/^https?:\/\/[^/]+/, '')}): ${error?.message || error}${cause ? ` [${cause}]` : ''}`,
      );
      if (attempt < attempts) await sleep(1000 * attempt);
    }
  }
  throw lastError;
}

const LOW_PRIORITY_EXTENSIONS = new Set(['.iso', '.zip', '.wasm', '.bin', '.exe', '.xz', '.gz', '.img', '.mp4']);

function priority(relPath) {
  const ext = path.extname(relPath).toLowerCase();
  if (LOW_PRIORITY_EXTENSIONS.has(ext)) return 2;
  if (['.html', '.htm', '.js', '.mjs', '.css', '.json'].includes(ext)) return 0;
  return 1;
}

function contentTypeFor(relPath) {
  return mime.contentType(path.extname(relPath)) || 'application/octet-stream';
}

/** Walk the build directory, skipping heavy folders and oversized files. */
async function collectFiles(buildDir) {
  const files = [];
  let skipped = 0;

  async function walk(dir, prefix) {
    const entries = await readdir(dir, { withFileTypes: true });
    for (const entry of entries) {
      const absolute = path.join(dir, entry.name);
      const rel = prefix ? `${prefix}/${entry.name}` : entry.name;

      if (entry.isDirectory()) {
        if (!prefix && SKIP_DIRECTORIES.has(entry.name)) {
          skipped += 1;
          continue;
        }
        await walk(absolute, rel);
        continue;
      }
      if (!entry.isFile()) continue;
      if (SKIP_FILES.has(rel)) {
        skipped += 1;
        continue;
      }

      const info = await stat(absolute);
      if (info.size === 0 || info.size > MAX_FILE_BYTES) {
        skipped += 1;
        continue;
      }
      files.push({ absolute, rel, size: info.size, contentType: contentTypeFor(rel), weight: priority(rel) });
    }
  }

  await walk(buildDir, '');
  files.sort((a, b) => a.weight - b.weight || a.size - b.size || a.rel.localeCompare(b.rel));

  const selected = [];
  let total = 0;
  for (const file of files) {
    if (total + file.size > MAX_TOTAL_BYTES) {
      skipped += 1;
      continue;
    }
    selected.push(file);
    total += file.size;
  }

  return { files: selected, bytes: total, skipped };
}

async function readJson(res) {
  const text = await res.text();
  try {
    return text ? JSON.parse(text) : {};
  } catch {
    throw new Error(`here.now returned non-JSON (${res.status}): ${truncate(text, 200)}`);
  }
}

async function putFile(file, target) {
  const body = await readFile(file.absolute);

  for (let attempt = 1; attempt <= UPLOAD_ATTEMPTS; attempt += 1) {
    try {
      const res = await fetch(target.url, {
        method: target.method || 'PUT',
        headers: { ...(target.headers || {}), 'content-type': file.contentType },
        body,
        signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
      });
      if (res.ok) return;
      const detail = truncate(await res.text(), 160);
      if (attempt === UPLOAD_ATTEMPTS) throw new Error(`${res.status} ${detail}`);
    } catch (error) {
      if (attempt === UPLOAD_ATTEMPTS) throw error;
    }
    await sleep(1000 * attempt);
  }
}

async function uploadQueue(files, uploadsByPath, failures) {
  const queue = [...files];
  const targets = uploadsByPath;

  await Promise.all(
    Array.from({ length: UPLOAD_CONCURRENCY }, async () => {
      for (let file = queue.shift(); file; file = queue.shift()) {
        const target = targets.get(file.rel);
        if (!target?.url) {
          failures.push({ file, reason: 'no upload URL returned' });
          continue;
        }
        try {
          await putFile(file, target);
        } catch (error) {
          failures.push({ file, reason: truncate(error.message || error, 160) });
        }
      }
    }),
  );
}

/**
 * Start a new version. With an API key the Site keeps a fixed slug, so the
 * link is stable run to run; without one, every publish is a new anonymous
 * Site with a random slug that expires after 24 hours.
 */
async function createVersion(apiUrl, slug, apiKey, body, headers) {
  const payload = JSON.stringify(body);

  if (apiKey && slug) {
    const existing = await request(`${apiUrl}/${slug}`, { headers });
    if (existing.ok) {
      // PUT adds a version to an existing Site instead of making a new one.
      const res = await request(`${apiUrl}/${slug}`, { method: 'PUT', headers, body: payload });
      return { res, created: await readJson(res) };
    }
  }

  const res = await request(apiUrl, {
    method: 'POST',
    headers,
    body: JSON.stringify(apiKey && slug ? { ...body, slug } : body),
  });
  return { res, created: await readJson(res) };
}

export async function deployHereNow() {
  const buildDir = resolveBuildDir();
  if (!fs.existsSync(path.join(buildDir, 'index.html'))) {
    throw new Error(`No index.html in SITE_BUILD_DIR (${buildDir}). Run "npm run build" at the repo root.`);
  }

  const apiUrl = env('HERENOW_API_URL', DEFAULT_API_URL).replace(/\/+$/, '');
  const apiKey = env('HERENOW_API_KEY');
  const fixedSlug = env('HERENOW_SLUG');
  const headers = {
    'content-type': 'application/json',
    'X-HereNow-Client': CLIENT_HEADER,
    ...(apiKey ? { authorization: `Bearer ${apiKey}` } : {}),
  };

  const { files, bytes, skipped } = await collectFiles(buildDir);
  if (files.length === 0) throw new Error(`No uploadable files in ${buildDir}`);

  const { res: createRes, created } = await createVersion(
    apiUrl,
    fixedSlug,
    apiKey,
    {
      files: files.map((file) => ({ path: file.rel, size: file.size, contentType: file.contentType })),
      // dist/ ships WebAssembly; this keeps SharedArrayBuffer-based builds working.
      crossOriginIsolation: true,
    },
    headers,
  );
  if (!createRes.ok) throw new Error(`create failed ${createRes.status}: ${truncate(JSON.stringify(created), 240)}`);

  const upload = created.upload ?? created;
  const slug = created.slug ?? created.site?.slug;
  const versionId = upload.versionId ?? created.versionId;
  const uploads = upload.uploads ?? created.uploads;
  const finalizeUrl = upload.finalizeUrl ?? (slug ? `${apiUrl}/${slug}/finalize` : '');

  if (!slug || !versionId || !Array.isArray(uploads) || !finalizeUrl) {
    throw new Error(`unexpected here.now create response: ${truncate(Object.keys(created).join(', '), 200)}`);
  }

  const failures = [];
  await uploadQueue(files, new Map(uploads.map((entry) => [entry.path, entry])), failures);

  if (failures.length > 0) {
    const refreshRes = await request(`${apiUrl}/${slug}/uploads/refresh`, {
      method: 'POST',
      headers,
      body: JSON.stringify({ versionId }),
    });
    const refreshed = await readJson(refreshRes);
    const freshUploads = refreshed.uploads ?? refreshed.upload?.uploads;

    if (refreshRes.ok && Array.isArray(freshUploads)) {
      const retry = failures.map((entry) => entry.file);
      failures.length = 0;
      await uploadQueue(retry, new Map(freshUploads.map((entry) => [entry.path, entry])), failures);
    }
  }

  if (failures.length > 0) {
    const first = failures[0];
    throw new Error(
      `${failures.length}/${files.length} uploads failed (${first.file.rel}: ${first.reason}). The site was not finalized.`,
    );
  }

  const finalRes = await request(finalizeUrl, {
    method: 'POST',
    headers,
    body: JSON.stringify({ versionId }),
  });
  const finalized = await readJson(finalRes);
  if (!finalRes.ok) throw new Error(`finalize failed ${finalRes.status}: ${truncate(JSON.stringify(finalized), 240)}`);

  const siteUrl = finalized.primaryUrl || finalized.siteUrl || `https://${slug}.here.now/`;
  const expiresAt = finalized.publishStatus?.expiresAt || finalized.expiresAt;
  const expiry = expiresAt
    ? `expires ${new Date(expiresAt).toISOString().slice(0, 16).replace('T', ' ')} UTC`
    : apiKey && fixedSlug
      ? 'does not expire'
      : 'expires 24h after publish';
  const claim = finalized.claimUrl ? ` · claim: ${finalized.claimUrl}` : '';
  const trimmed = skipped > 0 ? ` · ${skipped} file(s) skipped` : '';
  const lifetime = apiKey && fixedSlug ? 'permanent link' : 'new link each run';

  return {
    url: siteUrl,
    note: `${files.length} files, ${(bytes / 1048576).toFixed(1)} MiB · ${lifetime} · ${expiry}${claim}${trimmed}`,
  };
}
