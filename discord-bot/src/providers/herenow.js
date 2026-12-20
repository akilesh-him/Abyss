import fsp from 'node:fs/promises';
import { mapLimit } from './shared.js';
import { getOptimizedSite, getSiteManifest, mergeHeaders, request, requestJson } from './site-build.js';

const CLIENT = 'freebuff/direct-api';

/**
 * here.now — anonymous publish, no account.
 * Limits without an account: sites expire after 24 hours; a version holds at
 * most 2,500 files and each anonymous file can be up to 250 MB.
 */
export async function deployHereNow() {
  const site = await getOptimizedSite('web');
  const files = await getSiteManifest(site.dir);
  const byPath = new Map(files.map((file) => [file.rel, file]));

  const created = await requestJson(
    'https://here.now/api/v1/publish',
    {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-herenow-client': CLIENT },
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
    'here.now create',
  );
  const slug = created?.slug;
  const upload = created?.upload || created;
  const finalizeUrl = upload?.finalizeUrl || (slug ? `https://here.now/api/v1/publish/${slug}/finalize` : '');
  if (!slug || !finalizeUrl) throw new Error('here.now returned no slug or finalize URL');

  const targets = upload?.uploads ?? [];
  await mapLimit(targets, 4, async (target) => {
    const file = byPath.get(target.path);
    if (!file) throw new Error(`here.now asked for an unknown file: ${target.path}`);
    const res = await request(
      target.url,
      {
        method: (target.method || 'PUT').toUpperCase(),
        headers: mergeHeaders({ 'content-type': file.contentType }, target.headers),
        body: await fsp.readFile(file.absolute),
      },
      `here.now upload ${file.rel}`,
    );
    await res.arrayBuffer().catch(() => {});
  });

  const finalized = await requestJson(
    finalizeUrl,
    {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-herenow-client': CLIENT },
      body: JSON.stringify({ versionId: upload?.versionId }),
    },
    'here.now finalize',
    { timeoutMs: 15 * 60 * 1000 },
  );
  const url = finalized?.siteUrl || finalized?.url || created?.siteUrl;
  if (!url) throw new Error('here.now returned no live URL');

  return {
    url,
    note: `no login · temporary link, lasts 24 hours · ${site.files} files, ${Math.round(site.bytes / 1048576)} MB (optimized covers)`,
  };
}
