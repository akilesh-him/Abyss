import crypto from 'node:crypto';
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import mime from 'mime-types';
import sharp from 'sharp';
import { resolveBuildDir, truncate } from '../config.js';
import { mapLimit, runCommand, uniqueToken } from './shared.js';

const require = createRequire(import.meta.url);
const yazl = require('yazl');

const HEAVY_DIRS = ['vm', 'terminal', 'boxedwine'];
const HEAVY_LIMIT_BYTES = 300 * 1024;

// Docs, source maps, shell scripts and VM images are not needed to run the site.
// Leaving them out keeps every optimized build below 300 files and saves space.
const SKIP_EXTENSIONS = new Set(['.ts', '.md', '.map', '.sh', '.config', '.xz', '.txt']);
const SKIP_FILES = new Set(['_headers', 'sherpa/LICENSE']);

const TIERS = {
  // Fits hosts with 100 MiB total, 1,000 files and a 10 MiB per-file cap.
  // apps/wispcraft/assets.epw is 10.8 MiB, so the engine is left out here.
  web: { imageWidth: 128, imageQuality: 35, keepWispcraft: false, imgMaxWidth: 512 },
  // Fits hosts with 30 MB total and 800 files (flypod, waft).
  small: { imageWidth: 88, imageQuality: 28, keepWispcraft: false, imgMaxWidth: 512, skipMp4: false },
  // Fits hosts with a 25 MB per-site cap (deed.page). Skips the optional
  // motion wallpaper MP4 to keep a safe margin under 25 MB, and drops .bin
  // firmware files because deed.page blocks that extension.
  tiny: { imageWidth: 64, imageQuality: 22, keepWispcraft: false, imgMaxWidth: 384, skipMp4: true, skipBin: true },
};

const optimizedCache = new Map();
const standaloneCache = new Map();
const manifestCache = new Map();

export function contentTypeFor(rel) {
  const ext = path.extname(rel).toLowerCase();
  if (ext === '.sh' || ext === '.bash' || ext === '.command') return 'text/plain; charset=utf-8';
  return mime.contentType(ext) || 'application/octet-stream';
}

export function getBuildDir() {
  const buildDir = resolveBuildDir();
  if (!fs.existsSync(path.join(buildDir, 'index.html'))) {
    throw new Error(`No index.html in SITE_BUILD_DIR (${buildDir}). Run "npm run build" at the repo root.`);
  }
  return buildDir;
}

async function walkDir(dir, prefix = '', out = []) {
  const entries = await fsp.readdir(dir, { withFileTypes: true });
  for (const entry of entries) {
    const absolute = path.join(dir, entry.name);
    const rel = prefix ? `${prefix}/${entry.name}` : entry.name;
    if (entry.isDirectory()) {
      await walkDir(absolute, rel, out);
      continue;
    }
    if (entry.isFile()) {
      const info = await fsp.stat(absolute);
      out.push({ absolute, rel, size: info.size });
    }
  }
  return out;
}

async function hashFileHex(absolute) {
  return new Promise((resolve, reject) => {
    const hash = crypto.createHash('sha256');
    const stream = fs.createReadStream(absolute);
    stream.on('data', (chunk) => hash.update(chunk));
    stream.on('error', reject);
    stream.on('end', () => resolve(hash.digest('hex')));
  });
}

/** File list with sizes, MIME types and SHA-256 hex hashes (cached per dir). */
export function getSiteManifest(dir) {
  if (!manifestCache.has(dir)) {
    const promise = (async () => {
      const raw = await walkDir(dir);
      raw.sort((a, b) => a.rel.localeCompare(b.rel));
      const files = raw.map((file) => ({ ...file, contentType: contentTypeFor(file.rel) }));
      await mapLimit(files, 6, async (file) => {
        file.hash = await hashFileHex(file.absolute);
      });
      return files;
    })().catch((error) => {
      manifestCache.delete(dir);
      throw error;
    });
    manifestCache.set(dir, promise);
  }
  return manifestCache.get(dir);
}

async function optimizeImg(abs, rel, maxWidth) {
  const ext = path.extname(rel).toLowerCase();
  if (!['.png', '.jpg', '.jpeg', '.webp'].includes(ext)) return null;
  try {
    let pipeline = sharp(abs).rotate().resize({ width: maxWidth, withoutEnlargement: true });
    if (ext === '.png') pipeline = pipeline.png({ compressionLevel: 9, palette: true });
    else if (ext === '.webp') pipeline = pipeline.webp({ quality: 72, effort: 2 });
    else pipeline = pipeline.jpeg({ quality: 72, mozjpeg: true });
    const out = await pipeline.toBuffer();
    return out.length < fs.statSync(abs).size ? out : null;
  } catch {
    return null;
  }
}

async function compressGamePicture(file, tierConfig) {
  const ext = path.extname(file.rel).toLowerCase();
  if (!['.jpg', '.jpeg', '.png', '.webp', '.gif'].includes(ext)) return null;
  try {
    const buf = await sharp(file.absolute)
      .rotate()
      .resize({ width: tierConfig.imageWidth, withoutEnlargement: true })
      .webp({ quality: tierConfig.imageQuality, effort: 2 })
      .toBuffer();
    return `data:image/webp;base64,${buf.toString('base64')}`;
  } catch {
    // A few source images use a format sharp cannot decode. Keep the bytes as-is.
    try {
      const buf = await fsp.readFile(file.absolute);
      const type = mime.contentType(ext) || 'application/octet-stream';
      return `data:${type};base64,${buf.toString('base64')}`;
    } catch {
      return null;
    }
  }
}

async function buildOptimizedSite(tier) {
  const config = TIERS[tier];
  if (!config) throw new Error(`Unknown optimized build tier: ${tier}`);
  const sourceDir = getBuildDir();
  const dir = await fsp.mkdtemp(path.join(os.tmpdir(), `abyss-${tier}-`));
  const started = Date.now();

  const sourceFiles = await walkDir(sourceDir);
  const pictures = sourceFiles.filter((file) => file.rel.startsWith('game-pictures/'));
  const pictureMap = new Map();
  let cursor = 0;
  const pictureList = pictures;
  // Compress covers with a small worker pool.
  await mapLimit(pictureList, 4, async (file) => {
    const dataUrl = await compressGamePicture(file, config);
    if (dataUrl) pictureMap.set(file.rel, dataUrl);
    cursor += 1;
    if (cursor % 500 === 0) console.log(`[site-build] ${tier}: compressed ${cursor}/${pictureList.length} covers`);
  });

  let skippedHeavy = 0;
  for (const file of sourceFiles) {
    const rel = file.rel;
    if (rel.startsWith('game-pictures/')) continue;
    // The offline single-file copy is ~21 MB and no host needs it; leaving it
    // out keeps the optimized build under the 30 MB and 20 MB per-file limits.
    if (rel === 'standalone.html') continue;
    if (SKIP_FILES.has(rel) || SKIP_EXTENSIONS.has(path.extname(rel).toLowerCase())) continue;
    if (HEAVY_DIRS.some((prefix) => rel.startsWith(`${prefix}/`)) && file.size > HEAVY_LIMIT_BYTES) {
      skippedHeavy += 1;
      continue;
    }
    if (!config.keepWispcraft && rel.startsWith('apps/wispcraft/')) continue;
    if (config.skipMp4 && rel === 'img/wallpapers/gojo-motion.mp4') continue;
    if (config.skipBin && path.extname(rel).toLowerCase() === '.bin') continue;

    const target = path.join(dir, ...rel.split('/'));
    await fsp.mkdir(path.dirname(target), { recursive: true });

    if (rel.startsWith('img/')) {
      const optimized = await optimizeImg(file.absolute, rel, config.imgMaxWidth);
      if (optimized) {
        await fsp.writeFile(target, optimized);
        continue;
      }
    }
    await fsp.copyFile(file.absolute, target);
  }

  // game-art.js and provider-catalog.json are the only files that point at
  // game-pictures/<name>. Inline the compressed covers as data URLs so the
  // same pictures load without thousands of files.
  const artPath = path.join(dir, 'games', 'game-art.js');
  let artBytes = 0;
  if (fs.existsSync(artPath)) {
    let text = await fsp.readFile(artPath, 'utf8');
    text = text.replace(/"game-pictures\/([^"]+)"/g, (match, rest) => {
      const dataUrl = pictureMap.get(`game-pictures/${rest}`);
      return dataUrl ? JSON.stringify(dataUrl) : match;
    });
    await fsp.writeFile(artPath, text);
    artBytes = Buffer.byteLength(text);
  }

  const catalogPath = path.join(dir, 'shared', 'provider-catalog.json');
  if (fs.existsSync(catalogPath)) {
    const catalog = JSON.parse(await fsp.readFile(catalogPath, 'utf8'));
    const rewrite = (value) => {
      if (typeof value === 'string') {
        if (!value.startsWith('game-pictures/')) return value;
        return pictureMap.get(value) || value;
      }
      if (Array.isArray(value)) return value.map(rewrite);
      if (value && typeof value === 'object') {
        for (const key of Object.keys(value)) value[key] = rewrite(value[key]);
      }
      return value;
    };
    await fsp.writeFile(catalogPath, JSON.stringify(rewrite(catalog)));
  }

  const outFiles = await walkDir(dir);
  let bytes = 0;
  let largest = 0;
  for (const file of outFiles) {
    bytes += file.size;
    if (file.size > largest) largest = file.size;
  }
  const summary = {
    dir,
    tier,
    files: outFiles.length,
    bytes,
    largest,
    covers: pictureMap.size,
    skippedHeavy,
    artBytes,
    ms: Date.now() - started,
  };
  console.log(
    `[site-build] ${tier}: ${summary.files} files, ${(bytes / 1048576).toFixed(1)} MB, largest ${(largest / 1048576).toFixed(2)} MB, covers ${summary.covers}, skipped heavy ${skippedHeavy}, ${(summary.ms / 1000).toFixed(0)}s`,
  );
  return summary;
}

export function getOptimizedSite(tier = 'web') {
  if (!optimizedCache.has(tier)) {
    const promise = buildOptimizedSite(tier).catch((error) => {
      optimizedCache.delete(tier);
      throw error;
    });
    optimizedCache.set(tier, promise);
  }
  return optimizedCache.get(tier);
}

// standalone.html already inlines the app, styles, images and game covers.
// It still loads the proxy engines at run time, so a host needs these folders
// next to index.html for the Chrome app, service worker and proxy to work.
const STANDALONE_RUNTIME_DIRS = ['rt', 'rt2', 'rctl', 'uv', 'baremux', 'epoxy', 'sherpa', 'proxy-v2', 'proxy-sherpa', 'browser'];
const STANDALONE_SKIP_EXTENSIONS = new Set(['.ts', '.map']);

async function buildStandaloneSite() {
  const sourceDir = getBuildDir();
  const standalonePath = path.join(sourceDir, 'standalone.html');
  if (!fs.existsSync(standalonePath)) {
    throw new Error(`No standalone.html in SITE_BUILD_DIR (${sourceDir}). Run "npm run build" at the repo root.`);
  }
  const dir = await fsp.mkdtemp(path.join(os.tmpdir(), 'abyss-standalone-'));
  await fsp.copyFile(standalonePath, path.join(dir, 'index.html'));
  const swPath = path.join(sourceDir, 'sw.js');
  if (fs.existsSync(swPath)) await fsp.copyFile(swPath, path.join(dir, 'sw.js'));

  for (const folder of STANDALONE_RUNTIME_DIRS) {
    const folderPath = path.join(sourceDir, folder);
    if (!fs.existsSync(folderPath)) continue;
    const entries = await walkDir(folderPath, folder);
    for (const file of entries) {
      if (STANDALONE_SKIP_EXTENSIONS.has(path.extname(file.rel).toLowerCase())) continue;
      const target = path.join(dir, ...file.rel.split('/'));
      await fsp.mkdir(path.dirname(target), { recursive: true });
      await fsp.copyFile(file.absolute, target);
    }
  }

  const outFiles = await walkDir(dir);
  const bytes = outFiles.reduce((total, file) => total + file.size, 0);
  return { dir, tier: 'standalone', files: outFiles.length, bytes, covers: 0, skippedHeavy: 0, artBytes: 0, ms: 0 };
}

/** The offline single-file app plus the runtime files the proxy needs (about 40 files). */
export function getStandaloneSite() {
  if (!standaloneCache.has('standalone')) {
    const promise = buildStandaloneSite().catch((error) => {
      standaloneCache.delete('standalone');
      throw error;
    });
    standaloneCache.set('standalone', promise);
  }
  return standaloneCache.get('standalone');
}

/** Zip every file in a build folder (or only files where `filter(rel)` is true); returns a Buffer. */
export async function zipDirectory(dir, filter = null) {
  let files = await walkDir(dir);
  if (filter) files = files.filter((file) => filter(file.rel));
  files.sort((a, b) => a.rel.localeCompare(b.rel));
  return new Promise((resolve, reject) => {
    const zip = new yazl.ZipFile();
    for (const file of files) zip.addFile(file.absolute, file.rel, { compressionLevel: 9 });
    zip.end();
    const chunks = [];
    zip.outputStream.on('data', (chunk) => chunks.push(chunk));
    zip.outputStream.on('error', reject);
    zip.outputStream.on('end', () => resolve(Buffer.concat(chunks)));
  });
}

/** tar.gz every file in a build folder; returns a Buffer. */
export async function tarGzDirectory(dir) {
  // Use relative names inside the parent folder: GNU tar on Windows treats an
  // absolute `C:\...` archive path as a remote host name.
  const parent = path.dirname(dir);
  const archiveName = `abyss-${uniqueToken()}.tar.gz`;
  const archive = path.join(parent, archiveName);
  try {
    await runCommand('tar', ['-czf', archiveName, '-C', path.basename(dir), '.'], {
      cwd: parent,
      timeoutMs: 5 * 60 * 1000,
    });
    return await fsp.readFile(archive);
  } finally {
    await fsp.rm(archive, { force: true }).catch(() => {});
  }
}

/** Merge header objects without creating duplicate differently-cased names. */
export function mergeHeaders(...sources) {
  const headers = new Headers();
  for (const source of sources) {
    if (!source) continue;
    for (const [key, value] of Object.entries(source)) {
      if (value !== undefined && value !== null) headers.set(key, String(value));
    }
  }
  return Object.fromEntries(headers.entries());
}

const RETRY_DELAY_MS = 2000;
const RETRY_STATUS = new Set([502, 503, 504]);

function wait(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function errorDetail(text) {
  let detail = truncate(text, 280);
  try {
    const data = JSON.parse(text);
    const error = data.error;
    if (error && typeof error === 'object') {
      detail = error.message || data.message || data.detail || JSON.stringify(error);
    } else if (typeof error === 'string') {
      // Prefer the human message over a short error code tag.
      detail = data.message || data.detail || error;
    } else {
      detail = data.message || data.detail || detail;
    }
    if (data.hint && !String(detail).includes(data.hint)) detail = `${detail} — ${data.hint}`;
  } catch {
    // Keep raw text.
  }
  return truncate(String(detail), 300);
}

/**
 * fetch() with timeout, readable error messages, and short retries for
 * dropped connections and temporary 502/503/504 responses.
 */
export async function request(url, init, label, { timeoutMs = 10 * 60 * 1000, retries = 2 } = {}) {
  for (let attempt = 0; ; attempt += 1) {
    let res;
    try {
      res = await fetch(url, { ...init, signal: AbortSignal.timeout(timeoutMs) });
    } catch (error) {
      const cause = error?.cause?.code || error?.cause?.message;
      const detail = `${error?.message || error}${cause ? ` (${cause})` : ''}`;
      if (attempt < retries) {
        await wait(RETRY_DELAY_MS * (attempt + 1));
        continue;
      }
      throw new Error(`${label} failed: ${detail}`);
    }
    if (res.ok) return res;
    if (RETRY_STATUS.has(res.status) && attempt < retries) {
      await res.arrayBuffer().catch(() => {});
      await wait(RETRY_DELAY_MS * (attempt + 1));
      continue;
    }
    const text = await res.text();
    throw new Error(`${label} failed (${res.status}): ${errorDetail(text)}`);
  }
}

export async function requestJson(url, init, label, options) {
  const res = await request(url, init, label, options);
  return res.json();
}
