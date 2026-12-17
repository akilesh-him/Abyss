import crypto from 'node:crypto';
import fs from 'node:fs';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import mime from 'mime-types';
import { env, resolveBuildDir, truncate } from '../config.js';
import { LITE_SKIP_DIRS, LITE_SKIP_FILES, collectSiteFiles, mapLimit, uniqueToken } from './shared.js';

/**
 * deed.page (https://deed.page) — permanent static hosting with no signup.
 * Free: 25 sites, 25 MB per site, one request body capped at 4 MB, so this
 * uses the manifest/blob upload flow: create an upload session, PUT each
 * missing blob, then finalize. The first publish returns a token; later runs
 * reuse the same slug and token so the link stays permanent.
 */
const ORIGIN = 'https://deed.page';
const CLIENT = 'abyss-discord-bot';
let savedSite = null;

async function readJson(res) {
  const text = await res.text();
  try {
    return text ? JSON.parse(text) : {};
  } catch {
    return { message: truncate(text, 240) };
  }
}

export async function deployDeed() {
  const buildDir = resolveBuildDir();
  if (!fs.existsSync(path.join(buildDir, 'index.html'))) {
    throw new Error(`No index.html in SITE_BUILD_DIR (${buildDir}). Run "npm run build" at the repo root.`);
  }

  const { files, bytes, skipped } = await collectSiteFiles(buildDir, {
    skipDirs: LITE_SKIP_DIRS,
    skipFiles: LITE_SKIP_FILES,
    maxFileBytes: 20 * 1024 * 1024,
    maxTotalBytes: 25 * 1024 * 1024,
  });
  if (!files.some((file) => file.rel === 'index.html')) throw new Error('deed.page needs a root index.html.');

  const prepared = [];
  await mapLimit(files, 6, async (file) => {
    const buffer = await readFile(file.absolute);
    const sha256 = crypto.createHash('sha256').update(buffer).digest('hex');
    prepared.push({
      file,
      buffer,
      sha256,
      contentType: mime.contentType(path.extname(file.rel)) || 'application/octet-stream',
    });
  });

  const slug = env('DEEDPAGE_SLUG') || savedSite?.slug || `abyss-${uniqueToken()}`;
  const token = env('DEEDPAGE_TOKEN') || savedSite?.token || '';
  const authHeaders = {
    'content-type': 'application/json',
    'X-Client': CLIENT,
    ...(token ? { authorization: `Bearer ${token}` } : {}),
  };

  const sessionRes = await fetch(`${ORIGIN}/v1/uploads?ref=discord-bot`, {
    method: 'POST',
    headers: authHeaders,
    body: JSON.stringify({
      slug,
      files: prepared.map((entry) => ({
        path: entry.file.rel,
        sha256: entry.sha256,
        size: entry.file.size,
        content_type: entry.contentType,
      })),
    }),
    signal: AbortSignal.timeout(120 * 1000),
  });
  const session = await readJson(sessionRes);
  if (!sessionRes.ok || !session.finalize_url) {
    const detail = session.message || session.error || session.code || `HTTP ${sessionRes.status}`;
    throw new Error(`deed.page upload session failed (${sessionRes.status}): ${truncate(detail, 240)}`);
  }

  const byHash = new Map(prepared.map((entry) => [entry.sha256, entry]));
  const missing = Array.isArray(session.missing) ? session.missing : [];
  await mapLimit(missing, 6, async (entry) => {
    const source = byHash.get(entry.sha256);
    const upload = entry.upload;
    if (!source || !upload?.url) throw new Error(`deed.page did not return an upload URL for ${entry.paths?.[0] || entry.sha256}.`);
    const res = await fetch(upload.url, {
      method: upload.method || 'PUT',
      headers: upload.headers || { 'content-type': 'application/octet-stream' },
      body: source.buffer,
      signal: AbortSignal.timeout(180 * 1000),
    });
    if (!res.ok) {
      throw new Error(`deed.page blob upload failed (${res.status}): ${truncate(await res.text(), 160)}`);
    }
  });

  const finRes = await fetch(session.finalize_url, {
    method: 'POST',
    headers: authHeaders,
    body: '{}',
    signal: AbortSignal.timeout(120 * 1000),
  });
  const finalized = await readJson(finRes);
  if (!finRes.ok) {
    const detail = finalized.message || finalized.error || finalized.code || `HTTP ${finRes.status}`;
    throw new Error(`deed.page finalize failed (${finRes.status}): ${truncate(detail, 240)}`);
  }

  const finalSlug = finalized.slug || session.slug || slug;
  if (finalized.token) savedSite = { slug: finalSlug, token: finalized.token };
  else if (token) savedSite = { slug: finalSlug, token };

  const reused = Math.max(0, prepared.length - missing.length);
  return {
    url: finalized.url || `https://${finalSlug}.deed.page/`,
    note: [
      'permanent link',
      `lite mirror, ${prepared.length} files, ${(bytes / 1048576).toFixed(1)} MB`,
      `${missing.length} uploaded, ${reused} reused`,
      skipped ? `${skipped} file(s) skipped` : '',
    ]
      .filter(Boolean)
      .join(' · '),
  };
}
