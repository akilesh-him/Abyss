import fs from 'node:fs';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { env, resolveBuildDir, sleep, truncate } from '../config.js';

/**
 * ShipSite (https://shipsite.co) — API-compatible with here.now.
 * Anonymous temporary sites last 24 hours and allow 20 files, 25 MiB each,
 * so this publishes the single-file build (dist/standalone.html) as index.html.
 */
const BASE_URL = 'https://shipsite.co';

async function readJson(res) {
  const text = await res.text();
  try {
    return text ? JSON.parse(text) : {};
  } catch {
    return { message: truncate(text, 240) };
  }
}

export async function deployShipSite() {
  const buildDir = resolveBuildDir();
  const standalone = path.join(buildDir, 'standalone.html');
  if (!fs.existsSync(standalone)) {
    throw new Error(`No standalone.html in SITE_BUILD_DIR (${buildDir}). Run "npm run build" at the repo root.`);
  }

  const buffer = await readFile(standalone);
  const size = buffer.byteLength;
  if (size > 25 * 1024 * 1024) {
    throw new Error(`ShipSite temporary file limit is 25 MiB and standalone.html is ${(size / 1048576).toFixed(1)} MiB.`);
  }

  const apiKey = env('SHIPSITE_API_KEY');
  const headers = {
    'content-type': 'application/json',
    ...(apiKey ? { authorization: `Bearer ${apiKey}` } : {}),
  };

  const createBody = JSON.stringify({
    files: [{ path: 'index.html', size, contentType: 'text/html' }],
    spa: false,
  });
  let createRes;
  let created;
  for (let attempt = 1; attempt <= 2; attempt += 1) {
    createRes = await fetch(`${BASE_URL}/api/v1/publish`, {
      method: 'POST',
      headers,
      body: createBody,
      signal: AbortSignal.timeout(180 * 1000),
    });
    created = await readJson(createRes);
    // Anonymous publishes are rate limited; wait and retry once.
    if (createRes.status !== 429 || attempt === 2) break;
    const retryAfter = Number.parseInt(createRes.headers.get('retry-after') || '', 10);
    await sleep(Math.min(Math.max(retryAfter || 30, 5), 60) * 1000);
  }
  const upload = created.upload || created;
  const slug = created.slug || upload.slug;
  const siteUrl = created.siteUrl || (slug ? `https://${slug}.shipsite.co/` : '');
  const uploads = upload.uploads || created.uploads;
  const versionId = upload.versionId || created.versionId;
  const finalizeUrl = upload.finalizeUrl || created.finalizeUrl || (slug ? `${BASE_URL}/api/v1/publish/${slug}/finalize` : '');
  const claimToken = created.claimToken || upload.claimToken;
  if (!createRes.ok || !slug || !Array.isArray(uploads) || uploads.length === 0 || !finalizeUrl) {
    const detail = created.message || created.error || `HTTP ${createRes.status}`;
    throw new Error(`ShipSite create failed: ${truncate(detail, 240)}`);
  }

  const target = uploads.find((entry) => entry.path === 'index.html') || uploads[0];
  if (!target?.url) throw new Error('ShipSite did not return an upload URL for index.html.');
  const putHeaders = { ...(target.headers || {}) };
  if (!Object.keys(putHeaders).some((key) => key.toLowerCase() === 'content-type')) putHeaders['content-type'] = 'text/html';
  const putRes = await fetch(target.url, { method: target.method || 'PUT', headers: putHeaders, body: buffer, signal: AbortSignal.timeout(180 * 1000) });
  if (!putRes.ok) throw new Error(`ShipSite upload failed (${putRes.status}): ${truncate(await putRes.text(), 160)}`);

  const finRes = await fetch(finalizeUrl, {
    method: 'POST',
    headers,
    body: JSON.stringify({ versionId, ...(claimToken ? { claimToken } : {}) }),
    signal: AbortSignal.timeout(180 * 1000),
  });
  const finalized = await readJson(finRes);
  if (!finRes.ok) {
    const detail = finalized.message || finalized.error || `HTTP ${finRes.status}`;
    throw new Error(`ShipSite finalize failed: ${truncate(detail, 240)}`);
  }

  const expires = created.expiresAt || finalized.expiresAt;
  const expiry = expires
    ? `expires ${new Date(expires).toISOString().slice(0, 16).replace('T', ' ') + ' UTC'}`
    : apiKey
      ? 'owned site'
      : 'expires 24h after publish';
  return {
    url: finalized.siteUrl || siteUrl,
    note: [
      `single-file build (index.html), ${(size / 1048576).toFixed(1)} MB`,
      apiKey ? 'owned site' : 'new link each run',
      expiry,
      'VM, terminal and game covers are not in this build',
    ].join(' · '),
  };
}
