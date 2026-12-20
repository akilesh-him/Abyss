import fsp from 'node:fs/promises';
import { mapLimit, uniqueToken } from './shared.js';
import { getOptimizedSite, getSiteManifest, request, requestJson } from './site-build.js';

/**
 * deed.page — no signup, no email code, no claim link, no API key.
 * Free plan: 25 sites, 25 MB per site, 60 publishes/hour. A site is permanent.
 * Big sites use the three-step flow:
 *   POST /v1/uploads       send the manifest (path, sha256, size)
 *   PUT  <upload.url>      send only the missing files
 *   POST <finalize_url>    make the version live
 */
const API = 'https://deed.page';
const CLIENT = 'abyss-discord-bot';

export async function deployDeedPage() {
  const site = await getOptimizedSite('tiny');
  const files = await getSiteManifest(site.dir);
  const byPath = new Map(files.map((file) => [file.rel, file]));
  const slug = `abyss-${uniqueToken()}`;

  const plan = await requestJson(
    `${API}/v1/uploads`,
    {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        'x-client': CLIENT,
        'idempotency-key': `abyss-${uniqueToken()}`,
      },
      body: JSON.stringify({
        slug,
        files: files.map((file) => ({
          path: file.rel,
          sha256: file.hash,
          size: file.size,
          content_type: file.contentType,
        })),
      }),
    },
    'deed.page manifest',
    { timeoutMs: 15 * 60 * 1000 },
  );

  const missing = (plan?.missing ?? []).filter((item) => !item.stored);
  await mapLimit(missing, 4, async (item) => {
    const rel = item.paths?.[0];
    const file = byPath.get(rel);
    if (!file) throw new Error(`deed.page asked for an unknown file: ${rel}`);
    const upload = item.upload || {};
    if (!upload.url) throw new Error(`deed.page returned no upload URL for ${rel}`);
    await request(
      upload.url,
      {
        method: 'PUT',
        headers: upload.headers || {},
        body: await fsp.readFile(file.absolute),
      },
      `deed.page upload ${rel}`,
      { timeoutMs: 15 * 60 * 1000 },
    );
  });

  const finalizeUrl = plan?.finalize_url;
  if (!finalizeUrl) throw new Error('deed.page returned no finalize URL');
  const result = await requestJson(
    finalizeUrl,
    {
      method: 'POST',
      headers: { 'x-client': CLIENT },
    },
    'deed.page finalize',
    { timeoutMs: 15 * 60 * 1000 },
  );
  const url = result?.url;
  if (!url) {
    const detail = result?.message || result?.code || 'no live URL';
    throw new Error(`deed.page failed: ${detail}`);
  }

  return {
    url,
    note: `no login · permanent link · ${site.files} files, ${Math.round(site.bytes / 1048576)} MB (tiny build, optimized covers)`,
  };
}
