import fs from 'node:fs';
import fsp from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import { BOT_DIR, REPO_ROOT } from '../config.js';

const require = createRequire(import.meta.url);
const yazl = require('yazl');
const MAX_BUFFERED_OUTPUT = 20000;

/** Heavy folders and duplicate image files that lite mirrors leave out. */
export const LITE_SKIP_DIRS = ['game-pictures', 'vm', 'terminal', 'boxedwine', 'apps', 'roblox', 'ide'];
export const LITE_SKIP_FILES = [
  'standalone.html',
  'img/wallpapers/gojo-motion.mp4',
  'img/logo.jpg',
  'img/Purple Graffiti ABYSS Emblem.png',
  'img/tardigrade-favicon.png',
  'img/tardigrade-icon.svg',
  'img/tardigrade-logo.png',
];

/** Collect files from the build, skipping heavy folders and over-limit files. */
export async function collectSiteFiles(
  buildDir,
  {
    skipDirs = [],
    skipFiles = [],
    blockedExtensions = [],
    allowedExtensions = null,
    maxFileBytes = Infinity,
    maxTotalBytes = Infinity,
    maxFiles = Infinity,
  } = {},
) {
  const skipDirSet = new Set(skipDirs);
  const skipFileSet = new Set(skipFiles);
  const blocked = new Set([...blockedExtensions].map((ext) => ext.toLowerCase().replace(/^\./, '')));
  const allowed = allowedExtensions ? new Set([...allowedExtensions].map((ext) => ext.toLowerCase().replace(/^\./, ''))) : null;
  const candidates = [];
  let skipped = 0;

  async function walk(dir, prefix) {
    const entries = await fsp.readdir(dir, { withFileTypes: true });
    for (const entry of entries) {
      const absolute = path.join(dir, entry.name);
      const rel = prefix ? `${prefix}/${entry.name}` : entry.name;
      if (entry.isDirectory()) {
        if (!prefix && skipDirSet.has(entry.name)) {
          skipped += 1;
          continue;
        }
        await walk(absolute, rel);
        continue;
      }
      if (!entry.isFile()) continue;
      if (skipFileSet.has(rel) || skipDirSet.has(rel)) {
        skipped += 1;
        continue;
      }
      const ext = path.extname(entry.name).slice(1).toLowerCase();
      if (blocked.has(ext) || (allowed && !allowed.has(ext))) {
        skipped += 1;
        continue;
      }
      const info = await fsp.stat(absolute);
      if (info.size === 0 || info.size > maxFileBytes) {
        skipped += 1;
        continue;
      }
      candidates.push({ absolute, rel, size: info.size });
    }
  }

  await walk(buildDir, '');
  candidates.sort((a, b) => a.rel.localeCompare(b.rel));

  const files = [];
  let total = 0;
  for (const file of candidates) {
    if (files.length >= maxFiles || total + file.size > maxTotalBytes) {
      skipped += 1;
      continue;
    }
    files.push(file);
    total += file.size;
  }
  return { files, bytes: total, skipped };
}

/** Zip the collected files at max compression; the result is a Buffer. */
export function zipFiles(files) {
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

/** Run async tasks with a small concurrency limit. */
export async function mapLimit(items, limit, worker) {
  const queue = [...items];
  await Promise.all(
    Array.from({ length: Math.min(limit, queue.length) }, async () => {
      for (let item = queue.shift(); item !== undefined; item = queue.shift()) {
        await worker(item);
      }
    }),
  );
}

/**
 * Run a CLI child process without a shell, buffering the tail of stdout/stderr
 * so failures can be reported with the real CLI message.
 */
/** Kill a CLI child and its own children (npm/node shims spawn grandchildren). */
function killProcessTree(child) {
  if (!child?.pid) return;
  if (process.platform === 'win32') {
    try {
      spawn('taskkill', ['/pid', String(child.pid), '/T', '/F'], { windowsHide: true, stdio: 'ignore' });
      return;
    } catch {
      // Fall through to child.kill.
    }
  }
  try {
    child.kill('SIGKILL');
  } catch {
    // Already gone.
  }
}

export function runCommand(
  command,
  args,
  { cwd = REPO_ROOT, env = process.env, timeoutMs = 10 * 60 * 1000, rejectOnError = true } = {},
) {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, {
      cwd,
      env,
      stdio: ['ignore', 'pipe', 'pipe'],
      windowsHide: true,
    });

    let stdout = '';
    let stderr = '';
    let settled = false;
    const keep = (current, chunk) => {
      const next = current + chunk;
      return next.length > MAX_BUFFERED_OUTPUT ? next.slice(-MAX_BUFFERED_OUTPUT) : next;
    };
    const settle = (fn, value) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      fn(value);
    };

    child.stdout.on('data', (chunk) => {
      stdout = keep(stdout, String(chunk));
    });
    child.stderr.on('data', (chunk) => {
      stderr = keep(stderr, String(chunk));
    });

    const timer = setTimeout(() => {
      killProcessTree(child);
      const error = new Error(`${path.basename(command)} timed out after ${Math.round(timeoutMs / 1000)}s`);
      error.stdout = stdout;
      error.stderr = stderr;
      settle(reject, error);
    }, timeoutMs);

    child.on('error', (error) => {
      settle(reject, error);
    });

    child.on('close', (code) => {
      if (code === 0 || !rejectOnError) {
        settle(resolve, { stdout, stderr, code });
        return;
      }
      // CLIs often print a real error to stdout and only Node warnings to
      // stderr, so drop noise before choosing the message to report.
      const clean = (text) =>
        String(text ?? '')
          .split(/\r?\n/)
          .filter((line) => !/DeprecationWarning|trace-deprecation/.test(line))
          .join('\n')
          .trim();
      const detail = clean(stderr) || clean(stdout) || 'no output';
      const error = new Error(`${path.basename(command)} exited with code ${code}: ${detail}`);
      error.stdout = stdout;
      error.stderr = stderr;
      error.code = code;
      settle(reject, error);
    });
  });
}

/**
 * Resolve a dependency's CLI entry point in this package. `node <entry>` works
 * on every platform, unlike spawning an .cmd shim on Windows.
 */
export function resolvePackageBin(packageName, fallbackBin) {
  try {
    const manifestPath = require.resolve(`${packageName}/package.json`);
    const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
    const bin = typeof manifest.bin === 'string' ? manifest.bin : manifest.bin?.[packageName];
    if (bin) {
      const resolved = path.resolve(path.dirname(manifestPath), bin);
      if (fs.existsSync(resolved)) return resolved;
    }
  } catch {
    // Some packages hide package.json behind "exports"; fall through.
  }

  const local = path.join(BOT_DIR, 'node_modules', packageName, fallbackBin);
  if (fs.existsSync(local)) return local;

  throw new Error(`${packageName} is not installed in discord-bot/. Run "npm install" inside discord-bot/.`);
}

/** Find the wasmer CLI: explicit path, then PATH, then the install-script location. */
export function resolveWasmerBin() {
  const configured = process.env.WASMER_BIN?.trim();
  // An explicit path is used as-is. A bare name like "wasmer" is only a
  // fallback: the CLI may be installed outside PATH (Render installs it in
  // /opt/render/.wasmer/bin while start commands only add $HOME/.wasmer/bin).
  if (configured && (configured.includes('/') || configured.includes('\\'))) return configured;

  const home = process.env.HOME || process.env.USERPROFILE || '';
  const wasmerDir = process.env.WASMER_DIR || '';
  const exe = process.platform === 'win32' ? 'wasmer.exe' : 'wasmer';
  const cwd = process.cwd();
  const candidates = [
    wasmerDir ? path.join(wasmerDir, 'bin', exe) : '',
    path.join(cwd, '.wasmer', 'bin', exe),
    path.join(cwd, '..', '.wasmer', 'bin', exe),
    home ? path.join(home, '.wasmer', 'bin', exe) : '',
    path.join('/opt/render/.wasmer/bin', exe),
  ].filter(Boolean);

  for (const candidate of candidates) {
    if (fs.existsSync(candidate)) return candidate;
  }
  return configured || 'wasmer';
}

/**
 * Copy the build into a temp folder while skipping the given top-level
 * directories. Files are hard-linked when the volume allows it, so a 300 MB
 * stage is almost instant. Call `cleanup()` when the deploy settles.
 */
export async function stageBuildDir(sourceDir, excludedNames = [], { skipExtensions = [], skipFiles = [] } = {}) {
  const excluded = new Set(excludedNames);
  const skipExt = new Set(skipExtensions.map((ext) => ext.toLowerCase()));
  const skipRel = new Set(skipFiles);
  const staged = await fsp.mkdtemp(path.join(os.tmpdir(), 'abyss-stage-'));
  let bytes = 0;
  let files = 0;

  const walk = async (from, to) => {
    const entries = await fsp.readdir(from, { withFileTypes: true });
    for (const entry of entries) {
      const source = path.join(from, entry.name);
      if (excluded.has(entry.name)) continue;
      if (entry.isDirectory()) {
        if (excluded.has(entry.name)) continue;
        const child = path.join(to, entry.name);
        await fsp.mkdir(child, { recursive: true });
        await walk(source, child);
        continue;
      }
      if (!entry.isFile()) continue;
      const relName = path.relative(sourceDir, source).split(path.sep).join('/');
      if (skipRel.has(relName)) continue;
      if (skipExt.has(path.extname(entry.name).toLowerCase())) continue;
      const target = path.join(to, entry.name);
      try {
        await fsp.link(source, target);
      } catch {
        await fsp.copyFile(source, target);
      }
      bytes += (await fsp.stat(target)).size;
      files += 1;
    }
  };

  await walk(sourceDir, staged);

  return {
    staged,
    bytes,
    files,
    cleanup: () => fsp.rm(staged, { recursive: true, force: true }).catch(() => {}),
  };
}

/** A short DNS-safe token that is different on every run, e.g. "m3k8f2ab1c". */
export function uniqueToken() {
  const stamp = Date.now().toString(36);
  const random = Math.random().toString(36).slice(2, 6).padEnd(4, '0');
  return `${stamp}${random}`.toLowerCase();
}

/** True for "1", "true", "yes" (used by the *_FIXED_* opt-out switches). */
export function truthy(raw) {
  return /^(1|true|yes|on)$/i.test(String(raw ?? '').trim());
}

/** Lines from CLI output that look like a live URL, most relevant first. */
export function findUrl(output, pattern = /https:\/\/[^\s"'<>]+/g) {
  const matches = String(output ?? '').match(pattern) ?? [];
  return matches.map((url) => url.replace(/[.,)]+$/, '')).filter(Boolean);
}

const ANSI_ESCAPE = /\u001b\[[0-9;]*m/g;
const CLI_NOISE = [
  /^node(\.exe)? exited with code \d+$/i,
  /^code: -?\d+$/i,
  /^at\s+\S+\s+\(/,
  /^to learn more about this error/i,
  /^-->\s/,
  /^\^+$/,
  /^-{3,}$/,
];

/**
 * Reduce a raw CLI failure (multi-line wrangler/surge dumps, stack frames,
 * colour codes, doc links) to one short, readable sentence for Discord.
 */
export function cleanError(message, max = 300) {
  const text = String(message ?? '')
    .replace(ANSI_ESCAPE, '')
    .replace(/\r/g, '')
    .replace(/^\s*node(\.exe)? exited with code \d+:\s*/i, '');
  const lines = text
    .split('\n')
    .map((line) => line.replace(/^\s*X\s*\[ERROR\]\s*/i, '').replace(/\[ERROR\]\s*/gi, '').trim())
    .filter((line) => line && !CLI_NOISE.some((pattern) => pattern.test(line)));

  const unique = [];
  for (const line of lines) {
    if (unique[unique.length - 1] !== line) unique.push(line);
  }

  const compact = unique.join(' ').replace(/\s+/g, ' ').trim();
  return compact.length > max ? `${compact.slice(0, max - 1).trimEnd()}…` : compact;
}

export { REPO_ROOT, BOT_DIR };
