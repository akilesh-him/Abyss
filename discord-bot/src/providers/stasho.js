import fs from 'node:fs';
import path from 'node:path';
import { resolveBuildDir, truncate } from '../config.js';
import { LITE_SKIP_DIRS, LITE_SKIP_FILES, collectSiteFiles, zipFiles } from './shared.js';

/**
 * Stasho Drop (https://stasho.xyz/drop) — anonymous ZIP drops published to
 * IPFS. Free drops are capped at 10 MB compressed and stay claimable for
 * 4 hours unless claimed.
 */
const DROP_URL = 'https://api.stasho.xyz/api/drop';
const MAX_ZIP_BYTES = 10 * 1024 * 1024;

async function readJson(res) {
  const text = await res.text();
  try {
    return text ? JSON.parse(text) : {};
  } catch {
    return { message: truncate(text, 240) };
  }
}

export async function deployStasho() {
  const buildDir = resolveBuildDir();
  if (!fs.existsSync(path.join(buildDir, 'index.html'))) {
    throw new Error(`No index.html in SITE_BUILD_DIR (${buildDir}). Run "npm run build" at the repo root.`);
  }

  const { files, bytes, skipped } = await collectSiteFiles(buildDir, {
    skipDirs: LITE_SKIP_DIRS,
    skipFiles: LITE_SKIP_FILES,
    maxFileBytes: 10 * 1024 * 1024,
    maxTotalBytes: 40 * 1024 * 1024,
  });
  if (!files.some((file) => file.rel === 'index.html')) throw new Error('Stasho needs a root index.html.');

  const zip = await zipFiles(files);
  if (zip.byteLength > MAX_ZIP_BYTES) {
    throw new Error(
      `Stasho allows 10 MB compressed and the lite mirror zipped to ${(zip.byteLength / 1048576).toFixed(1)} MB.`,
    );
  }

  const form = new FormData();
  form.append('artifact', new Blob([zip], { type: 'application/zip' }), 'site.zip');
  form.append('source', 'abyss-discord-bot');
  const res = await fetch(DROP_URL, { method: 'POST', body: form, signal: AbortSignal.timeout(180 * 1000) });
  const body = await readJson(res);
  if (!res.ok || !body.url) {
    const detail = body.error || body.message || `HTTP ${res.status}`;
    throw new Error(`Stasho deploy failed (${res.status}): ${truncate(detail, 240)}`);
  }

  const expiresMs = typeof body.expiresAt === 'number' ? body.expiresAt : body.expiresAt ? Date.parse(body.expiresAt) : NaN;
  const expiry = Number.isFinite(expiresMs)
    ? `expires ${new Date(expiresMs).toISOString().slice(0, 16).replace('T', ' ') + ' UTC'}`
    : 'claim within 4h to keep';
  return {
    url: body.url,
    note: [
      `IPFS mirror, ${files.length} files, ${(bytes / 1048576).toFixed(1)} MB (${(zip.byteLength / 1048576).toFixed(1)} MB zipped)`,
      expiry,
      skipped ? `${skipped} file(s) skipped` : '',
    ]
      .filter(Boolean)
      .join(' · '),
  };
}
