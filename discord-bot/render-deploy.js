#!/usr/bin/env node
/**
 * Push discord-bot/.env into a Render Web Service and (re)deploy it.
 *
 *   node render-deploy.js        (or: npm run deploy:render)
 *
 * Requires RENDER_API_KEY. Creating a service also requires RENDER_OWNER_ID and
 * a reachable RENDER_REPO_URL (auto-detected from the git origin when empty).
 */
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';

const BOT_DIR = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(BOT_DIR, '..');
const ENV_PATH = path.join(BOT_DIR, '.env');
const API_BASE = 'https://api.render.com/v1';

const SERVICE_NAME_FALLBACK = 'abyss-discord-bot';
const BRANCH_FALLBACK = 'main';

function fail(message) {
  console.error(`render-deploy: ${message}`);
  process.exit(1);
}

if (!fs.existsSync(ENV_PATH)) fail(`missing ${ENV_PATH}. Copy discord-bot/.env.example to discord-bot/.env first.`);

const fileEnv = dotenv.parse(fs.readFileSync(ENV_PATH));
const get = (key) => (process.env[key] ?? fileEnv[key] ?? '').trim();

const apiKey = get('RENDER_API_KEY');
if (!apiKey) fail('RENDER_API_KEY is empty in discord-bot/.env. Create one at https://dashboard.render.com/u/settings.');

const ownerId = get('RENDER_OWNER_ID');
const serviceName = get('RENDER_SERVICE_NAME') || SERVICE_NAME_FALLBACK;
const branch = get('RENDER_BRANCH') || BRANCH_FALLBACK;

function detectRepoUrl() {
  const configured = get('RENDER_REPO_URL');
  if (configured) return configured;

  const remote = spawnSync('git', ['remote', 'get-url', 'origin'], { cwd: REPO_ROOT, encoding: 'utf8' });
  const raw = (remote.stdout ?? '').trim();
  if (!raw) return '';

  const ssh = raw.match(/^git@([^:]+):(.+?)(?:\.git)?$/);
  if (ssh) return `https://${ssh[1]}/${ssh[2].replace(/\.git$/, '')}`;
  return raw.replace(/\.git$/, '');
}

const repoUrl = detectRepoUrl();

async function api(method, route, body) {
  const res = await fetch(`${API_BASE}${route}`, {
    method,
    headers: {
      authorization: `Bearer ${apiKey}`,
      accept: 'application/json',
      ...(body ? { 'content-type': 'application/json' } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
  });

  const text = await res.text();
  let data = null;
  if (text) {
    try {
      data = JSON.parse(text);
    } catch {
      data = text;
    }
  }

  if (!res.ok) {
    const detail = typeof data === 'string' ? data : JSON.stringify(data);
    throw new Error(`${method} ${route} → ${res.status} ${detail?.slice(0, 400) ?? ''}`);
  }
  return data;
}

/** Every non-RENDER_* variable from .env, as Render's key/value list. */
function collectEnvVars() {
  const envVars = [];
  for (const [key, value] of Object.entries(fileEnv)) {
    if (key.startsWith('RENDER_')) continue;
    envVars.push({ key, value: value ?? '' });
  }
  return envVars;
}

async function findService() {
  let cursor;
  const seen = new Set();

  for (let page = 0; page < 50; page += 1) {
    const params = new URLSearchParams({ limit: '100' });
    if (ownerId) params.set('ownerId', ownerId);
    if (cursor) params.set('cursor', cursor);

    const result = await api('GET', `/services?${params.toString()}`);
    const items = Array.isArray(result) ? result : [];

    for (const item of items) {
      const service = item.service ?? item;
      if (!service?.id) continue;
      if (service.name === serviceName) return service;
      if (item.cursor) cursor = item.cursor;
      seen.add(service.id);
    }

    const lastCursor = items.at(-1)?.cursor;
    if (!lastCursor || lastCursor === cursor || seen.size === 0) break;
    cursor = lastCursor;
  }

  return null;
}

function buildCommand() {
  return [
    // Install the Wasmer CLI inside discord-bot/ so it survives into the runtime
    // image; files written under /opt/render during the build do not persist.
    '(curl -sSfL https://get.wasmer.io | WASMER_DIR="$PWD/.wasmer" sh) || echo "wasmer install failed; the wasmer provider will report it"',
    // Build the parent site's dist/ that the bot uploads.
    '(cd .. && (npm ci --no-audit --no-fund || npm install --no-audit --no-fund) && npm run build)',
    'npm install --no-audit --no-fund',
  ].join(' && ');
}

function startCommand() {
  return 'export WASMER_DIR="$PWD/.wasmer" PATH="$PWD/.wasmer/bin:$PATH" && node src/index.js';
}

const createPayload = () => ({
  type: 'web_service',
  name: serviceName,
  ownerId,
  repo: repoUrl,
  branch,
  rootDir: 'discord-bot',
  autoDeploy: 'yes',
  envVars: collectEnvVars(),
  serviceDetails: {
    env: 'node',
    plan: 'free',
    region: get('RENDER_REGION') || 'oregon',
    envSpecificDetails: {
      buildCommand: buildCommand(),
      startCommand: startCommand(),
    },
  },
});

async function main() {
  const envVars = collectEnvVars();
  console.log(`Render workspace env sync for "${serviceName}" (${envVars.length} variables).`);

  const existing = await findService();

  if (existing) {
    console.log(`Found service ${existing.id} (${existing.type ?? 'web_service'}). Updating environment variables…`);
    if (repoUrl && existing.repo && existing.repo.replace(/\.git$/, '') !== repoUrl.replace(/\.git$/, '')) {
      console.log(`Updating repo ${existing.repo} → ${repoUrl}…`);
      await api('PATCH', `/services/${existing.id}`, { repo: repoUrl, branch });
    }
    console.log('Updating build and start commands…');
    await api('PATCH', `/services/${existing.id}`, {
      serviceDetails: {
        env: 'node',
        plan: get('RENDER_PLAN') || existing.serviceDetails?.plan || 'free',
        envSpecificDetails: {
          buildCommand: buildCommand(),
          startCommand: startCommand(),
        },
      },
    });
    await api('PUT', `/services/${existing.id}/env-vars`, envVars);

    console.log('Triggering a new deploy…');
    const deploy = await api('POST', `/services/${existing.id}/deploys`, { clearCache: 'do_not_clear' });
    console.log(`Deploy queued: ${deploy?.id ?? '(no id returned)'}`);
    console.log(`Dashboard: https://dashboard.render.com/web/${existing.id}`);
    return;
  }

  if (!ownerId) fail('RENDER_OWNER_ID is empty and no service named "' + serviceName + '" was found.');
  if (!repoUrl) fail('RENDER_REPO_URL is empty and no git origin was found. Set it in discord-bot/.env.');

  console.log(`No service named "${serviceName}" found. Creating one from ${repoUrl} (${branch})…`);
  const service = await api('POST', '/services', createPayload());
  const url = service?.serviceDetails?.url ?? '';
  console.log(`Created service ${service?.id ?? '(unknown id)'}${url ? ` → ${url}` : ''}`);
  console.log(`Dashboard: https://dashboard.render.com/web/${service?.id ?? ''}`);
  console.log('The first deploy starts automatically; watch the Render logs for build output.');
}

main().catch((error) => {
  console.error(`render-deploy failed: ${error.message}`);
  process.exit(1);
});
