import crypto from 'node:crypto';
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import { resolveBuildDir, truncate } from '../config.js';
import { mapLimit } from './shared.js';

/**
 * beacon.host (https://beacon.host) — no login, no API key.
 *
 * Anonymous limits: 10,000 files per site, 10 GB total, 250 MB per file,
 * 5 publishes per hour per IP, and the site lasts 24 hours. The full dist/
 * (3,259 files, ~838 MB, largest file ~23 MiB) fits, so every file is sent.
 *
 * Flow (three calls, from https://beacon.host/docs):
 *   POST /v1/sites       list every file with size, content type and sha256
 *   PUT  <uploadUrl>     upload each pending file with the declared type
 *   POST <finalizeUrl>   make the version live, using X-Claim-Token
 *
 * Files already stored by beacon.host come back in uploads.skipped, so the
 * hourly refresh usually uploads nothing. No credentials are needed; the
 * bot posts a new anonymous link on each run.
 */
const API = 'https://beacon.host';
const CLIENT = 'abyss-discord-bot/1.0';
const HASH_CONCURRENCY = 4;
const UPLOAD_CONCURRENCY = 4;
const REQUEST_TIMEOUT_MS = 5 * 60 * 1000;

// beacon.host allows web and document content types. It rejects other types
// such as application/x-iso9660-image, so unknown files use octet-stream.
const MIME_BY_EXT = {
  html: 'text/html; charset=utf-8',
  htm: 'text/html; charset=utf-8',
  css: 'text/css; charset=utf-8',
  js: 'text/javascript; charset=utf-8',
  mjs: 'text/javascript; charset=utf-8',
  json: 'application/json',
  map: 'application/json',
  txt: 'text/plain; charset=utf-8',
  sh: 'text/plain; charset=utf-8',
  bash: 'text/plain; charset=utf-8',
  command: 'text/plain; charset=utf-8',
  csv: 'text/csv; charset=utf-8',
  xml: 'application/xml',
  svg: 'image/svg+xml',
  png: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  gif: 'image/gif',
  webp: 'image/webp',
  ico: 'image/x-icon',
  avif: 'image/avif',
  pdf: 'application/pdf',
  woff: 'font/woff',
  woff2: 'font/woff2',
  ttf: 'font/ttf',
  otf: 'font/otf',
  eot: 'application/vnd.ms-fontobject',
  wasm: 'application/wasm',
  mp4: 'video/mp4',
  webm: 'video/webm',
  mp3: 'audio/mpeg',
  ogg: 'audio/ogg',
};

function contentTypeFor(rel) {
  const ext = path.extname(rel).slice(1).toLowerCase();
  return MIME_BY_EXT[ext] || 'application/octet-stream';
}

async function walkFiles(dir) {
  const files = [];

  async function walk(from, prefix) {
    const entries = await fsp.readdir(from, { withFileTypes: true });
    for (const entry of entries) {
      const absolute = path.join(from, entry.name);
      const rel = prefix ? `${prefix}/${entry.name}` : entry.name;
      if (entry.isDirectory()) {
        await walk(absolute, rel);
        continue;
      }
      if (!entry.isFile()) continue;
      const info = await fsp.stat(absolute);
      files.push({ absolute, rel, size: info.size, contentType: contentTypeFor(rel) });
    }
  }

  await walk(dir, '');
  files.sort((a, b) => a.rel.localeCompare(b.rel));
  return files;
}

function hashFile(absolute) {
  return new Promise((resolve, reject) => {
    const hash = crypto.createHash('sha256');
    const stream = fs.createReadStream(absolute);
    stream.on('data', (chunk) => hash.update(chunk));
    stream.on('error', reject);
    stream.on('end', () => resolve(`sha256:${hash.digest('hex')}`));
  });
}

async function request(url, init, label) {
  let res;
  try {
    res = await fetch(url, { ...init, signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS) });
  } catch (error) {
    throw new Error(`beacon.host ${label} failed: ${error?.message || error}`);
  }
  if (!res.ok) {
    const text = await res.text();
    let detail = truncate(text, 240);
    try {
      const data = JSON.parse(text);
      detail = data.error || data.message || detail;
      if (data.hint) detail = `${detail} — ${data.hint}`;
    } catch {
      // Not JSON (for example an R2 XML error); keep the text.
    }
    throw new Error(`beacon.host ${label} failed (${res.status}): ${truncate(detail, 300)}`);
  }
  return res;
}

export async function deployBeacon() {
  const buildDir = resolveBuildDir();
  if (!fs.existsSync(path.join(buildDir, 'index.html'))) {
    throw new Error(`No index.html in SITE_BUILD_DIR (${buildDir}). Run "npm run build" at the repo root.`);
  }

  const files = await walkFiles(buildDir);
  if (!files.length) throw new Error(`No uploadable files in ${buildDir}`);

  await mapLimit(files, HASH_CONCURRENCY, async (file) => {
    file.hash = await hashFile(file.absolute);
  });

  const bytes = files.reduce((total, file) => total + file.size, 0);
  const manifest = files.map((file) => ({
    path: file.rel,
    size: file.size,
    contentType: file.contentType,
    hash: file.hash,
  }));

  const createRes = await request(
    `${API}/v1/sites`,
    {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        'x-beacon-client': CLIENT,
      },
      body: JSON.stringify({ files: manifest }),
    },
    'create',
  );
  const created = await createRes.json();

  const claimToken = created?.claimToken;
  const finalizeUrl = created?.version?.finalizeUrl;
  const versionId = created?.version?.id;
  const slug = created?.site?.slug;
  if (!claimToken || !finalizeUrl) throw new Error('beacon.host returned no claim token or finalize URL');

  const byPath = new Map(files.map((file) => [file.rel, file]));
  const pending = created.uploads?.pending ?? [];
  const skipped = created.uploads?.skipped?.length ?? 0;

  await mapLimit(pending, UPLOAD_CONCURRENCY, async (upload) => {
    const file = byPath.get(upload.path);
    if (!file) throw new Error(`beacon.host asked for an unknown file: ${upload.path}`);
    const body = await fsp.readFile(file.absolute);
    if (body.length !== file.size) {
      throw new Error(`${file.rel} changed during upload (${file.size} → ${body.length} bytes). Retry the deploy.`);
    }
    await request(
      upload.uploadUrl,
      {
        method: (upload.uploadMethod || 'put').toUpperCase(),
        headers: { 'content-type': file.contentType },
        body,
      },
      `upload ${file.rel}`,
    );
  });

  await request(
    `${API}${finalizeUrl}`,
    {
      method: 'POST',
      headers: { 'x-claim-token': claimToken, 'x-beacon-client': CLIENT },
    },
    'finalize',
  );

  const url = created?.site?.url;
  if (!url) throw new Error('beacon.host returned no live URL');

  const expiresAt = created?.site?.expiresAt;
  return {
    url,
    note: [
      'no login',
      `anonymous link, new on every run${expiresAt ? ` (expires ${expiresAt})` : ' (lasts 24h)'}`,
      `full build, ${files.length} files, ${(bytes / 1048576).toFixed(0)} MB`,
      pending.length ? `uploaded ${pending.length}, reused ${skipped}` : 'all files reused',
      slug ? `site ${slug}${versionId ? ` v${versionId.slice(0, 8)}` : ''}` : '',
    ]
      .filter(Boolean)
      .join(' · '),
  };
}
