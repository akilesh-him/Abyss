import fs from 'node:fs';
import { readdir, readFile, stat } from 'node:fs/promises';
import path from 'node:path';
import mime from 'mime-types';
import { env, envList, resolveBuildDir, truncate } from '../config.js';

/**
 * ShipStatic — anonymous static hosting (https://shipstatic.com).
 *
 * Free anonymous deployments accept 500 files, 50 MB total and 20 MB per file,
 * and stay up for 3 days. Blocked extensions come from GET /limits. The full
 * dist/ is much heavier, so this publishes a lite mirror with the core site;
 * heavy folders can be changed with SHIPSTATIC_EXCLUDE.
 */
const DEPLOY_URL = 'https://api.shipstatic.com/deployments';
const MAX_FILES = 500;
const MAX_TOTAL_BYTES = 50 * 1024 * 1024;
const MAX_FILE_BYTES = 20 * 1024 * 1024;
const DEFAULT_EXCLUDED = ['game-pictures', 'vm', 'terminal', 'boxedwine', 'apps', 'standalone.html'];
const BLOCKED_EXTENSIONS = new Set([
  'exe', 'msi', 'dll', 'scr', 'bat', 'cmd', 'com', 'pif', 'deb', 'rpm', 'pkg', 'mpkg', 'dmg',
  'iso', 'img', 'cab', 'cpl', 'chm', 'ps1', 'vbs', 'vbe', 'ws', 'wsf', 'wsc', 'wsh', 'reg',
  'jar', 'jnlp', 'apk', 'crx', 'lnk', 'inf', 'hta',
]);

async function collectFiles(buildDir, excluded) {
  const skipDirs = new Set(excluded);
  const files = [];
  let skipped = 0;

  async function walk(dir, prefix) {
    const entries = await readdir(dir, { withFileTypes: true });
    for (const entry of entries) {
      const absolute = path.join(dir, entry.name);
      const rel = prefix ? `${prefix}/${entry.name}` : entry.name;
      if (entry.isDirectory()) {
        if (skipDirs.has(entry.name)) {
          skipped += 1;
          continue;
        }
        await walk(absolute, rel);
        continue;
      }
      if (!entry.isFile()) continue;
      if (skipDirs.has(rel)) {
        skipped += 1;
        continue;
      }
      const info = await stat(absolute);
      const ext = path.extname(entry.name).slice(1).toLowerCase();
      if (info.size === 0 || info.size > MAX_FILE_BYTES || BLOCKED_EXTENSIONS.has(ext)) {
        skipped += 1;
        continue;
      }
      files.push({ absolute, rel, size: info.size });
    }
  }

  await walk(buildDir, '');
  files.sort((a, b) => a.rel.localeCompare(b.rel));

  const selected = [];
  let total = 0;
  for (const file of files) {
    if (selected.length >= MAX_FILES || total + file.size > MAX_TOTAL_BYTES) {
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
    return { message: truncate(text, 240) };
  }
}

export async function deployShipStatic() {
  const buildDir = resolveBuildDir();
  if (!fs.existsSync(path.join(buildDir, 'index.html'))) {
    throw new Error(`No index.html in SITE_BUILD_DIR (${buildDir}). Run "npm run build" at the repo root.`);
  }

  const excluded = envList('SHIPSTATIC_EXCLUDE');
  if (!excluded.length) excluded.push(...DEFAULT_EXCLUDED);

  const { files, bytes, skipped } = await collectFiles(buildDir, excluded);
  if (!files.some((file) => file.rel === 'index.html')) {
    throw new Error('ShipStatic needs a root index.html in the staged build.');
  }

  const form = new FormData();
  for (const file of files) {
    const data = await readFile(file.absolute);
    const type = mime.contentType(path.extname(file.rel)) || 'application/octet-stream';
    form.append('files[]', new Blob([data], { type }), file.rel);
  }
  form.append('via', 'abyss-discord-bot');

  const apiKey = env('SHIPSTATIC_API_KEY');
  const res = await fetch(DEPLOY_URL, {
    method: 'POST',
    headers: apiKey ? { authorization: `Bearer ${apiKey}` } : {},
    body: form,
    signal: AbortSignal.timeout(240 * 1000),
  });
  const body = await readJson(res);
  if (!res.ok || !body.url) {
    const detail = body.message || body.error || body.code || `HTTP ${res.status}`;
    throw new Error(`ShipStatic deploy failed (${res.status}): ${truncate(detail, 240)}`);
  }

  // `expires` is Unix seconds; accept ISO strings or milliseconds too.
  const rawExpires = body.expires ?? body.expiresAt;
  const expiresDate = rawExpires == null ? null : new Date(typeof rawExpires === 'number' && rawExpires < 1e12 ? rawExpires * 1000 : rawExpires);
  const expires = expiresDate && !Number.isNaN(expiresDate.getTime()) ? expiresDate.toISOString().slice(0, 16).replace('T', ' ') + ' UTC' : '';
  const lifetime = apiKey ? 'owned deployment' : expires ? `expires ${expires}` : 'expires in 3 days';
  return {
    url: body.url,
    note: [
      `lite mirror, ${files.length} files, ${(bytes / 1048576).toFixed(1)} MB`,
      lifetime,
      `skipped ${excluded.join(', ')}${skipped > excluded.length ? ' and over-limit files' : ''}`,
    ].join(' · '),
  };
}
