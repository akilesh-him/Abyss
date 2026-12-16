import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';

/** discord-bot/ */
export const BOT_DIR = path.resolve(fileURLToPath(new URL('..', import.meta.url)));
/** Repository root (parent of discord-bot/). */
export const REPO_ROOT = path.resolve(BOT_DIR, '..');

/**
 * Load both env files: the repo-root .env first, then discord-bot/.env. A
 * non-empty value in discord-bot/.env wins; empty placeholders fall through to
 * the root file. Variables already set in the real environment always win.
 */
function loadEnv() {
  const merged = {};
  for (const file of [path.join(REPO_ROOT, '.env'), path.join(BOT_DIR, '.env')]) {
    if (!fs.existsSync(file)) continue;
    for (const [key, value] of Object.entries(dotenv.parse(fs.readFileSync(file)))) {
      if (typeof value === 'string' && value.trim() !== '') merged[key] = value;
    }
  }
  for (const [key, value] of Object.entries(merged)) {
    if (process.env[key] === undefined) process.env[key] = value;
  }
}

loadEnv();

/**
 * Read a trimmed environment value. Empty strings and whitespace fall back, so
 * an unfilled placeholder in .env behaves like an unset variable.
 */
export function env(key, fallback = '') {
  const value = process.env[key];
  if (typeof value !== 'string') return fallback;
  const trimmed = value.trim();
  return trimmed === '' ? fallback : trimmed;
}

export function envList(key) {
  return env(key)
    .split(/[\s,]+/)
    .map((item) => item.trim())
    .filter(Boolean);
}

/**
 * Resolve SITE_BUILD_DIR to an absolute path. Relative values are resolved from
 * discord-bot/ first (so `../dist` means the repo's dist/), then from the repo
 * root as a convenience for values like `dist`.
 */
export function resolveBuildDir() {
  const configured = env('SITE_BUILD_DIR', '../dist');
  if (path.isAbsolute(configured)) return path.normalize(configured);

  const fromBotDir = path.resolve(BOT_DIR, configured);
  if (fs.existsSync(fromBotDir)) return fromBotDir;

  const fromRepoRoot = path.resolve(REPO_ROOT, configured);
  if (fs.existsSync(fromRepoRoot)) return fromRepoRoot;

  return fromBotDir;
}

/** Human-readable, size-capped error text for Discord embeds and logs. */
export function truncate(value, max = 400) {
  const text = String(value ?? '').replace(/\s+/g, ' ').trim();
  return text.length > max ? `${text.slice(0, max - 1)}…` : text;
}

export const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
