import fs from 'node:fs';
import path from 'node:path';
import { env, envList, resolveBuildDir } from '../config.js';
import { LITE_SKIP_FILES, resolvePackageBin, runCommand, findUrl, stageBuildDir, truthy, uniqueToken } from './shared.js';

/** Surge refuses projects over this size. */
const MAX_BYTES = 450 * 1024 * 1024;
const DEPLOY_TIMEOUT_MS = 8 * 60 * 1000;
// Uploading the full ~875 MB build takes too long; skip the heavy folders
// unless SURGE_EXCLUDE asks for something else.
const DEFAULT_EXCLUDED = ['game-pictures', 'vm', 'terminal', 'boxedwine', 'apps'];

/** Normalize SURGE_DOMAIN into a bare surge hostname. */
function normalizeDomain(raw) {
  let domain = raw.trim().replace(/^https?:\/\//i, '').replace(/\/.*$/, '');
  if (!domain) return '';
  if (!domain.includes('.')) domain = `${domain}.surge.sh`;
  return domain.toLowerCase();
}

/** Turn abyss.surge.sh into abyss-<token>.surge.sh so every run gets a new URL. */
function rotateDomain(domain) {
  const label = domain.split('.')[0].replace(/[^a-z0-9-]/g, '');
  return `${label}-${uniqueToken()}.surge.sh`;
}

export async function deploySurge() {
  const login = env('SURGE_LOGIN');
  const token = env('SURGE_TOKEN');
  const baseDomain = normalizeDomain(env('SURGE_DOMAIN'));
  const fixedDomain = truthy(env('SURGE_FIXED_DOMAIN'));
  const excluded = envList('SURGE_EXCLUDE');
  if (!excluded.length) excluded.push(...DEFAULT_EXCLUDED);

  if (!login || !token) throw new Error('Set SURGE_LOGIN and SURGE_TOKEN in discord-bot/.env');
  if (!baseDomain) throw new Error('Set SURGE_DOMAIN in discord-bot/.env (for example abyss-demo.surge.sh)');

  // A new surge project per run gives a new URL; the base name stays a prefix.
  const domain = fixedDomain ? baseDomain : rotateDomain(baseDomain);

  const buildDir = resolveBuildDir();
  if (!fs.existsSync(path.join(buildDir, 'index.html'))) {
    throw new Error(`No index.html in SITE_BUILD_DIR (${buildDir}). Run "npm run build" at the repo root.`);
  }

  const bin = resolvePackageBin('surge', path.join('bin', 'surge'));
  const stage = await stageBuildDir(buildDir, excluded, { skipFiles: LITE_SKIP_FILES });

  try {
    if (stage.bytes > MAX_BYTES) {
      const mb = (stage.bytes / 1024 / 1024).toFixed(1);
      throw new Error(
        `Surge allows 450 MB per project and the staged build is ${mb} MB. Add folders to SURGE_EXCLUDE (current: ${excluded.join(', ')}).`,
      );
    }

    const output = await runCommand(process.execPath, [bin, stage.staged, domain], {
      timeoutMs: DEPLOY_TIMEOUT_MS,
      env: {
        ...process.env,
        // The Surge CLI reads these instead of prompting for email/password.
        SURGE_LOGIN: login,
        SURGE_TOKEN: token,
        CI: 'true',
      },
    });

    const reported = findUrl(`${output.stdout}\n${output.stderr}`)[0];
    return {
      url: reported ?? `https://${domain}`,
      note: [
        fixedDomain ? 'fixed link' : 'new link each run',
        `${stage.files} files, ${(stage.bytes / 1024 / 1024).toFixed(1)} MB`,
        excluded.length ? `skipped ${excluded.join(', ')}` : '',
      ]
        .filter(Boolean)
        .join(' · '),
    };
  } finally {
    await stage.cleanup();
  }
}
