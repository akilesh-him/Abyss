import fsp from 'node:fs/promises';
import path from 'node:path';
import { getOptimizedSite, getSiteManifest, requestJson } from './site-build.js';

/**
 * 83blue (https://upload.83blue.com) — no signup, no account, no API key.
 * Limits: 50 MB and 300 files per site. An anonymous site lasts 30 days.
 * The optimized web build has fewer than 300 files. Files go in one JSON
 * request as `text` or `base64`, and the site is served under /s/<slug>/.
 */
const TEXT_EXTENSIONS = new Set([
  '.html', '.htm', '.css', '.js', '.mjs', '.json', '.map',
  '.txt', '.xml', '.csv', '.svg', '.md',
]);
// 83blue rejects paths with spaces and files such as .bin that it treats as
// executable or unsupported. Only plain path characters are used.
const SAFE_PATH = /^[A-Za-z0-9._\-/]+$/;
const SKIP_EXTENSIONS = new Set(['.bin']);

export async function deployBlue83() {
  const site = await getOptimizedSite('web');
  const files = (await getSiteManifest(site.dir)).filter(
    (file) => SAFE_PATH.test(file.rel) && !SKIP_EXTENSIONS.has(path.extname(file.rel).toLowerCase()),
  );
  if (files.length > 300) {
    throw new Error(`83blue allows 300 files, but the build has ${files.length}`);
  }

  const payloadFiles = [];
  let bytes = 0;
  for (const file of files) {
    const data = await fsp.readFile(file.absolute);
    bytes += data.length;
    if (TEXT_EXTENSIONS.has(path.extname(file.rel).toLowerCase())) {
      payloadFiles.push({ path: file.rel, text: data.toString('utf8') });
    } else {
      payloadFiles.push({ path: file.rel, base64: data.toString('base64') });
    }
  }

  const data = await requestJson(
    'https://upload.83blue.com/api/site',
    {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        files: payloadFiles,
        expires_days: 30,
      }),
    },
    '83blue',
    { timeoutMs: 15 * 60 * 1000 },
  );
  const url = data?.url;
  if (!url) throw new Error('83blue returned no live URL');

  return {
    url,
    note: `no login · temporary link, lasts 30 days · ${files.length} files, ${Math.round(bytes / 1048576)} MB (optimized covers)`,
  };
}
