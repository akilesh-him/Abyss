import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import { BOT_DIR } from '../config.js';
import { uniqueToken } from './shared.js';
import { getOptimizedSite, zipDirectory, requestJson } from './site-build.js';

const CACHE_DIR = path.join(BOT_DIR, '.cache');
const CACHE_FILE = path.join(CACHE_DIR, 'zipsite.json');
const REGISTER_URL = 'https://zipsite.eu/api/register';
const DEPLOY_URL = 'https://zipsite.eu/api/site/deploy';

/**
 * zipsite.eu — free anonymous site, no email/login needed to register.
 * Registration returns a bearer token once; the bot stores it in
 * discord-bot/.cache/zipsite.json (gitignored). Limits: 100 MB zip,
 * 250 MB unpacked, 10,000 files, 60 deploys/hour.
 */
async function loadSaved() {
  try {
    const saved = JSON.parse(await fsp.readFile(CACHE_FILE, 'utf8'));
    if (saved?.token && saved?.subdomain) return saved;
  } catch {
    // No saved registration yet.
  }
  return null;
}

async function registerSite() {
  const subdomain = `abyss-${uniqueToken()}`.slice(0, 40);
  const data = await requestJson(
    REGISTER_URL,
    {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ subdomain }),
    },
    'zipsite register',
  );
  const token = data?.token || data?.site?.token;
  const saved = {
    token,
    subdomain: data?.subdomain || data?.site?.subdomain || subdomain,
    registeredAt: new Date().toISOString(),
  };
  if (!token) throw new Error('zipsite register returned no token');
  await fsp.mkdir(CACHE_DIR, { recursive: true });
  await fsp.writeFile(CACHE_FILE, JSON.stringify(saved, null, 2), { mode: 0o600 });
  return saved;
}

export async function deployZipsite() {
  const site = await getOptimizedSite('web');
  const zip = await zipDirectory(site.dir);

  const existing = await loadSaved();
  let fresh = !existing;
  let saved = existing || (await registerSite());

  for (let attempt = 0; attempt < 2; attempt += 1) {
    try {
      const data = await requestJson(
        DEPLOY_URL,
        {
          method: 'POST',
          headers: {
            authorization: `Bearer ${saved.token}`,
            'content-type': 'application/zip',
          },
          body: zip,
        },
        'zipsite deploy',
        { timeoutMs: 15 * 60 * 1000 },
      );
      const url = data?.url || data?.site?.url || `https://${saved.subdomain}.zipsite.eu`;
      return {
        url,
        note: `no login · free site, lasts while used · ${site.files} files, ${Math.round(site.bytes / 1048576)} MB (optimized covers)`,
      };
    } catch (error) {
      const authFailed = /\((401|403)\)/.test(error?.message || '');
      if (fresh || !authFailed || attempt > 0) throw error;
      // Saved token is no longer valid (for example an old site was removed).
      saved = await registerSite();
      fresh = true;
    }
  }
  throw new Error('zipsite deploy failed');
}
