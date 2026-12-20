import fsp from 'node:fs/promises';
import { mapLimit } from './shared.js';
import { getOptimizedSite, getSiteManifest, mergeHeaders, request, requestJson } from './site-build.js';

/**
 * SimpleHost — anonymous publish, no account or API key.
 * Free limits: 200 MB storage, 200 MB max file, 1,000 files per site, 24h,
 * and 5 requests/hour per IP (create + finalize = 2 requests per run).
 */
export async function deploySimpleHost() {
  const site = await getOptimizedSite('web');
  const files = await getSiteManifest(site.dir);
  const byPath = new Map(files.map((file) => [file.rel, file]));

  const created = await requestJson(
    'https://simplehost.dev/api/v1/publish',
    {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        files: files.map((file) => ({
          path: file.rel,
          size: file.size,
          contentType: file.contentType,
          hash: file.hash,
        })),
        viewer: { title: 'Abyss' },
      }),
    },
    'SimpleHost create',
  );
  const upload = created?.upload;
  const slug = created?.slug;
  if (!slug || !upload?.versionId) throw new Error('SimpleHost returned no slug or version');

  const targets = upload.uploads ?? [];
  await mapLimit(targets, 4, async (target) => {
    const file = byPath.get(target.path);
    if (!file) throw new Error(`SimpleHost asked for an unknown file: ${target.path}`);
    const res = await request(
      target.url,
      {
        method: (target.method || 'PUT').toUpperCase(),
        headers: mergeHeaders({ 'content-type': file.contentType }, target.headers),
        body: await fsp.readFile(file.absolute),
      },
      `SimpleHost upload ${file.rel}`,
    );
    await res.arrayBuffer().catch(() => {});
  });

  const finalizeUrl =
    upload.finalizeUrl || `https://simplehost.dev/api/v1/publish/${encodeURIComponent(slug)}/finalize`;
  const finalized = await requestJson(
    finalizeUrl,
    {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ versionId: upload.versionId }),
    },
    'SimpleHost finalize',
  );
  const url = finalized?.siteUrl || created?.siteUrl;
  if (!url) throw new Error('SimpleHost returned no live URL');

  return {
    url,
    note: `no login · temporary link, lasts 24 hours · ${site.files} files, ${Math.round(site.bytes / 1048576)} MB (optimized covers)`,
  };
}
