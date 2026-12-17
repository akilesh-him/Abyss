import fs from 'node:fs';
import path from 'node:path';
import { resolveBuildDir, truncate } from '../config.js';
import { LITE_SKIP_DIRS, LITE_SKIP_FILES, collectSiteFiles, zipFiles } from './shared.js';

/**
 * BrewPage (https://brewpage.app) — anonymous static site hosting.
 * Free limits come from GET /api/limits: 200 files, 20 MiB total, 5 MiB per
 * file. Sites are private/unlisted when no public namespace is requested and
 * stay online for the requested TTL (1 day here, since the bot refreshes links).
 */
const LIMITS_URL = 'https://brewpage.app/api/limits';
const SITE_URL = 'https://brewpage.app/api/sites?ttl=1';
const EXTRA_SKIP_DIRS = ['runtimes', 'games', 'links', 'desktops-page', 'store'];

async function readJson(res) {
  const text = await res.text();
  try {
    return text ? JSON.parse(text) : {};
  } catch {
    return { message: truncate(text, 240) };
  }
}

export async function deployBrewPage() {
  const buildDir = resolveBuildDir();
  if (!fs.existsSync(path.join(buildDir, 'index.html'))) {
    throw new Error(`No index.html in SITE_BUILD_DIR (${buildDir}). Run "npm run build" at the repo root.`);
  }

  const limitsRes = await fetch(LIMITS_URL, { signal: AbortSignal.timeout(60 * 1000) });
  const limits = await readJson(limitsRes);
  const siteLimits = limits.sites || {};
  if (!limitsRes.ok || !Array.isArray(siteLimits.allowedExtensions)) {
    throw new Error(`BrewPage limits could not be read (${limitsRes.status}).`);
  }

  const { files, bytes, skipped } = await collectSiteFiles(buildDir, {
    skipDirs: [...LITE_SKIP_DIRS, ...EXTRA_SKIP_DIRS],
    skipFiles: LITE_SKIP_FILES,
    allowedExtensions: siteLimits.allowedExtensions,
    maxFiles: siteLimits.maxFiles || 200,
    maxFileBytes: siteLimits.maxFileBytes || 5 * 1024 * 1024,
    maxTotalBytes: siteLimits.maxTotalBytes || 20 * 1024 * 1024,
  });
  if (!files.some((file) => file.rel === 'index.html')) {
    throw new Error('BrewPage staging needs a root index.html.');
  }

  const zip = await zipFiles(files);
  const form = new FormData();
  form.append('archive', new Blob([zip], { type: 'application/zip' }), 'site.zip');
  const res = await fetch(SITE_URL, { method: 'POST', body: form, signal: AbortSignal.timeout(180 * 1000) });
  const body = await readJson(res);
  if (!res.ok || !body.link) {
    const detail = body.message || body.error || body.code || `HTTP ${res.status}`;
    throw new Error(`BrewPage deploy failed (${res.status}): ${truncate(detail, 240)}`);
  }

  const expires = body.expiresAt
    ? `expires ${new Date(body.expiresAt).toISOString().slice(0, 16).replace('T', ' ') + ' UTC'}`
    : 'expires in 1 day';
  return {
    url: body.link,
    note: [
      `lite mirror, ${files.length} files, ${(bytes / 1048576).toFixed(1)} MB`,
      'private (unlisted) link',
      expires,
      `skipped ${EXTRA_SKIP_DIRS.join(', ')}${skipped ? ' and over-limit files' : ''}`,
    ].join(' · '),
  };
}
