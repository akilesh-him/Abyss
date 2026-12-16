import fs from 'node:fs';
import path from 'node:path';
import { BOT_DIR, env, envList, resolveBuildDir, truncate } from '../config.js';
import { findUrl, resolvePackageBin, runCommand, stageBuildDir } from './shared.js';

/**
 * Novence (https://novence.ai) — free static hosting, business use allowed.
 *
 * Free limits decide the shape of this provider:
 *  - 1 live project, so each run redeploys into the same project (fixed link).
 *  - 50 MB storage on an unverified trial, 1 GB after the email is verified.
 *  - 3 deploys a month on trial, 20 a month after verification.
 * Because of the deploy cap this provider is not part of the hourly loop; run
 * it with /deploy provider:novence.
 */
const TRIAL_STORAGE_BYTES = 50 * 1024 * 1024;

/** Heavy folders the trial cap cannot hold. Override with NOVENCE_EXCLUDE. */
const DEFAULT_EXCLUDED = ['game-pictures', 'vm', 'terminal', 'boxedwine', 'apps', 'standalone.html'];

/** Free and Pro-lite plans reject video files. */
const SKIP_EXTENSIONS = ['.mp4', '.webm', '.mov', '.mkv', '.avi'];

function parseJson(text) {
  const trimmed = String(text ?? '').trim();
  if (!trimmed) return null;
  try {
    return JSON.parse(trimmed);
  } catch {
    // Progress lines can sit in front of the envelope.
    const start = trimmed.lastIndexOf('\n{');
    if (start === -1) return null;
    try {
      return JSON.parse(trimmed.slice(start + 1));
    } catch {
      return null;
    }
  }
}

/** The one free project, so redeploys never hit the "1 project" limit. */
async function findProject(bin, childEnv) {
  const configured = env('NOVENCE_PROJECT_ID');
  if (configured) return { id: configured, url: '' };

  const output = await runCommand(process.execPath, [bin, 'projects', '--json'], {
    cwd: BOT_DIR,
    env: childEnv,
    rejectOnError: false,
  });
  const projects = parseJson(output.stdout)?.projects;
  const first = Array.isArray(projects) ? projects[0] : null;
  return first ? { id: first.id, url: first.url ?? '' } : null;
}

export async function deployNovence() {
  const apiKey = env('NOVENCE_API_KEY');
  const excluded = envList('NOVENCE_EXCLUDE');
  if (!excluded.length) excluded.push(...DEFAULT_EXCLUDED);

  const buildDir = resolveBuildDir();
  if (!fs.existsSync(path.join(buildDir, 'index.html'))) {
    throw new Error(`No index.html in SITE_BUILD_DIR (${buildDir}). Run "npm run build" at the repo root.`);
  }

  const bin = resolvePackageBin('novence', 'dist/index.js');
  const childEnv = { ...process.env, ...(apiKey ? { NOVENCE_API_KEY: apiKey } : {}), CI: 'true' };
  const stage = await stageBuildDir(buildDir, excluded, { skipExtensions: SKIP_EXTENSIONS });

  try {
    if (stage.bytes > TRIAL_STORAGE_BYTES && !env('NOVENCE_IGNORE_TRIAL_CAP')) {
      const mb = (stage.bytes / 1048576).toFixed(0);
      throw new Error(
        `Novence trial holds 50 MB and the staged build is ${mb} MB. Verify the account email for 1 GB, or add folders to NOVENCE_EXCLUDE.`,
      );
    }

    const project = await findProject(bin, childEnv);
    const args = [bin, 'deploy', stage.staged, '--json', '--no-input'];
    if (project?.id) args.push('--project', project.id);

    // The CLI can crash on exit on Windows after printing its JSON, so keep
    // the output and read the envelope instead of trusting the exit code.
    const output = await runCommand(process.execPath, args, {
      cwd: BOT_DIR,
      env: childEnv,
      rejectOnError: false,
      timeoutMs: 30 * 60 * 1000,
    });

    const plain = `${output.stdout}\n${output.stderr}`.replace(/\n?Assertion failed:[\s\S]*$/m, '');
    const parsed = parseJson(output.stdout) ?? parseJson(plain);
    if (parsed?.ok === false) throw new Error(truncate(parsed.error ?? 'deploy failed', 300));

    const url =
      (typeof parsed?.url === 'string' && parsed.url) ||
      project?.url ||
      findUrl(plain, /https:\/\/[a-z0-9.-]+\.novence\.ai[^\s"'<>]*/gi)[0];

    if (!url) throw new Error(`novence printed no URL: ${truncate(plain, 200)}`);

    return {
      url,
      note: [
        'fixed link · Free 20 deploys/mo after email verify',
        `${stage.files} files, ${(stage.bytes / 1048576).toFixed(0)} MB`,
        `trimmed: ${excluded.join(', ')}, video files`,
        apiKey ? '' : 'anonymous project',
      ]
        .filter(Boolean)
        .join(' · '),
    };
  } finally {
    await stage.cleanup();
  }
}
