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
}
