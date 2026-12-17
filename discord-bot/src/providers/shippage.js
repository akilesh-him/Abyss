import fs from 'node:fs';
import path from 'node:path';
import yazl from 'yazl';
import { env, resolveBuildDir, truncate } from '../config.js';

/**
 * ZIP drop hosts with the same anonymous API (ship.page, DropHTML).
 *
 * Free anonymous drops accept a ZIP up to 25 MB compressed (100 MB
 * decompressed) and last 7 days. The full dist/ is far larger, so this
 * publishes the single-file build (dist/standalone.html) as index.html inside
 * a one-file ZIP that stays around 10 MB.
 */
const MAX_ZIP_BYTES = 25 * 1024 * 1024;

function zipSingleFile(absolutePath, entryName) {
  return new Promise((resolve, reject) => {
    const zip = new yazl.ZipFile();
    zip.addFile(absolutePath, entryName, { compressionLevel: 9 });
    zip.end();
    const chunks = [];
    zip.outputStream.on('data', (chunk) => chunks.push(chunk));
    zip.outputStream.on('error', reject);
    zip.outputStream.on('end', () => resolve(Buffer.concat(chunks)));
  });
}

async function readJson(res) {
  const text = await res.text();
  try {
    return text ? JSON.parse(text) : {};
  } catch {
    return { message: truncate(text, 240) };
  }
}

export async function deployZipDrop({ endpoint, apiKeyEnv, label, lifetime }) {
  const buildDir = resolveBuildDir();
  const standalone = path.join(buildDir, 'standalone.html');
  if (!fs.existsSync(standalone)) {
    throw new Error(`No standalone.html in SITE_BUILD_DIR (${buildDir}). Run "npm run build" at the repo root.`);
  }

  const zipBuffer = await zipSingleFile(standalone, 'index.html');
  if (zipBuffer.byteLength > MAX_ZIP_BYTES) {
    throw new Error(
      `${label} anonymous ZIP limit is 25 MB and the single-file build zipped to ${(zipBuffer.byteLength / 1048576).toFixed(1)} MB.`,
    );
  }

  const apiKey = apiKeyEnv ? env(apiKeyEnv) : '';
  const res = await fetch(endpoint, {
    method: 'POST',
    headers: {
      'content-type': 'application/zip',
      ...(apiKey ? { authorization: `Bearer ${apiKey}` } : {}),
    },
    body: zipBuffer,
    signal: AbortSignal.timeout(180 * 1000),
  });
  const body = await readJson(res);
  if (!res.ok || !body.url) {
    const detail = body.message || body.error || `HTTP ${res.status}`;
    throw new Error(`${label} deploy failed (${res.status}): ${truncate(detail, 240)}`);
  }

  const expires = body.expires_at ? new Date(body.expires_at).toISOString().slice(0, 16).replace('T', ' ') + ' UTC' : '';
  const life = apiKey ? 'owned drop' : expires ? `expires ${expires}` : lifetime;
  return {
    url: body.url,
    note: [
      `single-file build (index.html), ${(zipBuffer.byteLength / 1048576).toFixed(1)} MB zipped`,
      life,
      'VM, terminal and game covers are not in this build',
    ].join(' · '),
  };
}

export function deployShipPage() {
  return deployZipDrop({
    endpoint: 'https://ship.page/deploy',
    apiKeyEnv: 'SHIPPAGE_API_KEY',
    label: 'ship.page',
    lifetime: 'expires in 7 days',
  });
}
