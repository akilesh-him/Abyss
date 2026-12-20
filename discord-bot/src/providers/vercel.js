import { sleep } from '../config.js';
import { resolvePackageBin, runCommand, findUrl, cleanError } from './shared.js';
import { getBuildDir } from './site-build.js';

/**
 * Vercel temporary deployment (no account, no token, 1 hour).
 * Anonymous limits: 100 MB per file, 1 GB total. The full dist (3,259 files,
 * ~838 MB, max file ~23 MB) fits. Uses `vercel deploy --temporary` from an
 * unlinked folder, so no login or project link is needed.
 */
export async function deployVercel() {
  const buildDir = getBuildDir();
  const entry = resolvePackageBin('vercel', 'dist/vc.js');
  // `--temporary` refuses to run in CI, and it must not pick up a logged-in
  // token from the environment. Strip those variables for the child only.
  const env = { ...process.env };
  delete env.CI;
  delete env.VERCEL_TOKEN;
  delete env.VERCEL_ORG_ID;
  delete env.VERCEL_PROJECT_ID;
  env.VERCEL_TELEMETRY_DISABLED = '1';
  env.NO_COLOR = '1';
  env.FORCE_COLOR = '0';
  // Vercel sometimes refuses an anonymous temporary deploy with "Temporary
  // deployments aren't available for this attempt" even without a login.
  // Retry that response a few times with a short backoff.
  let lastError = null;
  for (let attempt = 1; attempt <= 3; attempt += 1) {
    try {
      const { stdout, stderr } = await runCommand(
        process.execPath,
        [entry, 'deploy', '--temporary', '--yes'],
        {
          cwd: buildDir,
          timeoutMs: 30 * 60 * 1000,
          env,
        },
      );

      const output = `${stdout}\n${stderr}`;
      const urls = findUrl(output);
      const live = urls.find((url) => {
        try {
          const host = new URL(url).hostname;
          return host.endsWith('.vercel.app') || host.endsWith('.tmp.now') || host.endsWith('.now.sh');
        } catch {
          return false;
        }
      });
      if (!live) {
        throw new Error(`Vercel returned no live URL: ${cleanError(output, 280) || 'no output'}`);
      }

      return {
        url: live,
        note: 'no login · temporary link, lasts 1 hour · full build, 3,259 files, 838 MB',
      };
    } catch (error) {
      lastError = error;
      const detail = `${error?.message || ''}\n${error?.stdout || ''}\n${error?.stderr || ''}`;
      const retryable = /Temporary deployments aren't available|No existing credentials|ECONNRESET|ETIMEDOUT|fetch failed|socket hang up/i.test(detail);
      if (!retryable || attempt >= 3) throw error;
      await sleep(15000 * attempt);
    }
  }
  throw lastError || new Error('Vercel deploy failed');
}
