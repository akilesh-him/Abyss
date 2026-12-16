import fs from 'node:fs';
import path from 'node:path';
import { env, envList, resolveBuildDir } from '../config.js';
import { LITE_SKIP_DIRS, LITE_SKIP_FILES, resolvePackageBin, runCommand, findUrl, stageBuildDir, truthy } from './shared.js';

const PROJECT_NOT_FOUND = /project .*not found|could not find|does not exist|8000007|8000000/i;
const DEPLOY_TIMEOUT_MS = 8 * 60 * 1000;
// The full dist/ is ~875 MB; hourly direct uploads from a small instance time
// out. Skip the heavy folders by default; set CLOUDFLARE_EXCLUDE to override.
const DEFAULT_EXCLUDED = ['game-pictures', 'vm', 'terminal', 'boxedwine', 'apps'];

async function wrangler(args, { env: childEnv }) {
  const bin = resolvePackageBin('wrangler', path.join('bin', 'wrangler.js'));
  return runCommand(process.execPath, [bin, ...args], { env: childEnv, timeoutMs: DEPLOY_TIMEOUT_MS });
}

/** Resolve the project's canonical *.pages.dev domain (e.g. name-dxj.pages.dev). */
async function projectDomain(accountId, apiToken, projectName) {
  try {
    const response = await fetch(
      `https://api.cloudflare.com/client/v4/accounts/${accountId}/pages/projects/${projectName}`,
      { headers: { Authorization: `Bearer ${apiToken}` } },
    );
    const body = await response.json();
    const domain = body?.result?.domains?.[0];
    return typeof domain === 'string' && domain ? `https://${domain}` : null;
  } catch {
    return null;
  }
}

/**
 * Every Pages deployment also gets its own permanent URL
 * (https://<hash>.<project>.pages.dev). Reading the newest one from the API
 * makes the posted link change on every run.
 */
async function latestDeploymentUrl(accountId, apiToken, projectName) {
  try {
    const response = await fetch(
      `https://api.cloudflare.com/client/v4/accounts/${accountId}/pages/projects/${projectName}/deployments?per_page=1`,
      { headers: { Authorization: `Bearer ${apiToken}` } },
    );
    const body = await response.json();
    const url = body?.result?.[0]?.url;
    return typeof url === 'string' && url ? url : null;
  } catch {
    return null;
  }
}

export async function deployCloudflare() {
  const accountId = env('CLOUDFLARE_ACCOUNT_ID');
  const apiToken = env('CLOUDFLARE_API_TOKEN');
  const projectName = env('CLOUDFLARE_PROJECT_NAME');

  if (!accountId || !apiToken) throw new Error('Set CLOUDFLARE_ACCOUNT_ID and CLOUDFLARE_API_TOKEN in discord-bot/.env');
  if (!projectName) throw new Error('Set CLOUDFLARE_PROJECT_NAME in discord-bot/.env');

  const buildDir = resolveBuildDir();
  if (!fs.existsSync(path.join(buildDir, 'index.html'))) {
    throw new Error(`No index.html in SITE_BUILD_DIR (${buildDir}). Run "npm run build" at the repo root.`);
  }

  const childEnv = {
    ...process.env,
    CLOUDFLARE_ACCOUNT_ID: accountId,
    CLOUDFLARE_API_TOKEN: apiToken,
    // wrangler is chatty about analytics/telemetry in CI.
    WRANGLER_SEND_METRICS: 'false',
    CI: 'true',
  };

  const excluded = envList('CLOUDFLARE_EXCLUDE');
  if (!excluded.length) excluded.push(...DEFAULT_EXCLUDED);
  const stage = await stageBuildDir(buildDir, excluded, { skipFiles: LITE_SKIP_FILES });
  const deployArgs = [
    'pages',
    'deploy',
    stage.staged,
    '--project-name',
    projectName,
    '--branch',
    env('CLOUDFLARE_BRANCH', 'main'),
    '--commit-dirty=true',
  ];

  try {
    let output;
    try {
      output = await wrangler(deployArgs, { env: childEnv });
    } catch (error) {
      // First run on a fresh account: create the Pages project, then retry once.
      if (!PROJECT_NOT_FOUND.test(error.message ?? '')) throw error;
      await wrangler(['pages', 'project', 'create', projectName, '--production-branch', env('CLOUDFLARE_BRANCH', 'main')], {
        env: childEnv,
      });
      output = await wrangler(deployArgs, { env: childEnv });
    }

    // The project's public name can differ from CLOUDFLARE_PROJECT_NAME when
    // "<name>.pages.dev" is already taken, so trust the API's domain list.
    const fixedLink = truthy(env('CLOUDFLARE_FIXED_LINK'));
    const canonical = await projectDomain(accountId, apiToken, projectName);
    const deployment = fixedLink ? null : await latestDeploymentUrl(accountId, apiToken, projectName);
    const reported = findUrl(`${output.stdout}\n${output.stderr}`, /https:\/\/[a-z0-9.-]+\.pages\.dev[^\s"'<>]*/gi)[0];
    const url = deployment ?? canonical ?? reported ?? `https://${projectName}.pages.dev`;

    return {
      url,
      note: [
        `project ${projectName}`,
        deployment ? 'new link each run' : 'fixed link',
        `${stage.files} files, ${(stage.bytes / 1048576).toFixed(1)} MB`,
        `skipped ${excluded.join(', ')}`,
      ].join(' · '),
    };
  } finally {
    await stage.cleanup();
  }
}
