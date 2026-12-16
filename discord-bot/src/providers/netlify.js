import fs from 'node:fs';
import fsp from 'node:fs/promises';
import crypto from 'node:crypto';
import path from 'node:path';
import { BOT_DIR, env, envList, resolveBuildDir, truncate } from '../config.js';
import { stageBuildDir } from './shared.js';

/**
 * Netlify (https://netlify.com) — free plan.
 *
 * Draft/preview deploys do not use credits, but Netlify now answers them with
 * 401 for anonymous visitors, so only a production deploy gives a public link.
 * A production deploy costs 15 of the 300 monthly credits, so this provider is
 * on demand rather than in the hourly loop.
 */
const API = 'https://api.netlify.com/api/v1';
const STATE_FILE = path.join(BOT_DIR, '.netlify-site.json');
const UPLOAD_CONCURRENCY = 6;
const READY_TIMEOUT_MS = 3 * 60 * 1000;

/** Folders left out so the upload stays small and quick. */
const DEFAULT_EXCLUDED = ['game-pictures', 'vm', 'terminal', 'boxedwine', 'apps', 'standalone.html'];

function token() {
  return env('NETLIFY_TOKEN') || env('NETLIFY_AUTH_TOKEN') || env('NETLIFY_API_KEY');
}

async function api(pathname, { method = 'GET', body, contentType = 'application/json' } = {}) {
  const res = await fetch(`${API}${pathname}`, {
    method,
    headers: { authorization: `Bearer ${token()}`, ...(body ? { 'content-type': contentType } : {}) },
    body,
  });
  const text = await res.text();
  let json = null;
  try {
    json = text ? JSON.parse(text) : null;
  } catch {
    // Non-JSON error page; keep the text for the message.
  }
  if (!res.ok) {
    const detail = json?.message || json?.error || truncate(text, 200) || res.statusText;
    const error = new Error(`Netlify ${res.status}: ${detail}`);
    error.status = res.status;
    throw error;
  }
  return json;
}

/** The bot keeps one Netlify site and reuses it for every draft deploy. */
async function siteId() {
  const configured = env('NETLIFY_SITE_ID');
  if (configured) return configured;

  try {
    const saved = JSON.parse(await fsp.readFile(STATE_FILE, 'utf8'));
    if (saved?.siteId) return saved.siteId;
  } catch {
    // No saved site yet.
  }

  const name = `abyss-bot-${Math.random().toString(36).slice(2, 8)}`;
  const site = await api('/sites', { method: 'POST', body: JSON.stringify({ name }) });
  await fsp.writeFile(STATE_FILE, JSON.stringify({ siteId: site.id, name: site.name ?? name }, null, 2), 'utf8');
  return site.id;
}

/** Walk the staged build and hash every file, as Netlify's digest API needs. */
async function collectFiles(dir) {
  const files = [];
  const walk = async (from, prefix) => {
    const entries = await fsp.readdir(from, { withFileTypes: true });
    for (const entry of entries) {
      const absolute = path.join(from, entry.name);
      const rel = prefix ? `${prefix}/${entry.name}` : entry.name;
      if (entry.isDirectory()) {
        await walk(absolute, rel);
        continue;
      }
      if (!entry.isFile()) continue;
      const contents = await fsp.readFile(absolute);
      files.push({ absolute, rel, size: contents.length, sha: crypto.createHash('sha1').update(contents).digest('hex') });
    }
  };
  await walk(dir, '');
  return files;
}

async function uploadMissing(deployId, required, files) {
  const bySha = new Map(files.map((file) => [file.sha, file]));
  const queue = [...required];
  const failures = [];

  await Promise.all(
    Array.from({ length: UPLOAD_CONCURRENCY }, async () => {
      for (let sha = queue.shift(); sha; sha = queue.shift()) {
        const file = bySha.get(sha);
        if (!file) {
          failures.push(sha);
          continue;
        }
        const body = await fsp.readFile(file.absolute);
        try {
          const res = await fetch(`${API}/deploys/${deployId}/files/${encodeURI(file.rel)}`, {
            method: 'PUT',
            headers: { authorization: `Bearer ${token()}`, 'content-type': 'application/octet-stream' },
            body,
          });
          if (!res.ok) failures.push(`${file.rel} (${res.status})`);
        } catch (error) {
          failures.push(`${file.rel} (${truncate(error.message, 80)})`);
        }
      }
    }),
  );

  if (failures.length) throw new Error(`${failures.length} upload(s) failed: ${failures.slice(0, 2).join(', ')}`);
}

async function waitForDeploy(site, deployId) {
  const deadline = Date.now() + READY_TIMEOUT_MS;
  while (Date.now() < deadline) {
    const deploy = await api(`/sites/${site}/deploys/${deployId}`);
    if (deploy.state === 'ready') return deploy;
    if (deploy.state === 'error') throw new Error(deploy.error_message || 'Netlify reported a failed deploy');
    await new Promise((resolve) => setTimeout(resolve, 2000));
  }
  throw new Error('Netlify did not finish the deploy in 3 minutes');
}

export async function deployNetlify() {
  if (!token()) throw new Error('Set NETLIFY_TOKEN in discord-bot/.env (Netlify: User settings → Applications → Personal access token)');

  const buildDir = resolveBuildDir();
  if (!fs.existsSync(path.join(buildDir, 'index.html'))) {
    throw new Error(`No index.html in SITE_BUILD_DIR (${buildDir}). Run "npm run build" at the repo root.`);
  }

  const excluded = envList('NETLIFY_EXCLUDE');
  if (!excluded.length) excluded.push(...DEFAULT_EXCLUDED);

  const site = await siteId();
  const stage = await stageBuildDir(buildDir, excluded);

  try {
    const files = await collectFiles(stage.staged);
    if (!files.length) throw new Error(`No uploadable files in ${buildDir}`);

    const digest = {};
    for (const file of files) digest[`/${file.rel}`] = file.sha;

    const deploy = await api(`/sites/${site}/deploys`, {
      method: 'POST',
      body: JSON.stringify({ files: digest }),
    });

    await uploadMissing(deploy.id, deploy.required ?? [], files);
    const ready = await waitForDeploy(site, deploy.id);

    const url = ready.ssl_url || ready.url || ready.deploy_ssl_url;
    if (!url) throw new Error('Netlify returned no deploy URL');

    return {
      url,
      note: [
        'fixed link · production deploy (15 of 300 credits)',
        `${files.length} files, ${(stage.bytes / 1048576).toFixed(0)} MB`,
        excluded.length ? `skipped ${excluded.join(', ')}` : '',
      ]
        .filter(Boolean)
        .join(' · '),
    };
  } finally {
    await stage.cleanup();
  }
}
