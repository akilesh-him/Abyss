import fsp from 'node:fs/promises';
import { mapLimit } from './shared.js';
import { getOptimizedSite, getSiteManifest, request, requestJson } from './site-build.js';

const API = 'https://api.xdr.no';

/**
 * wh-drop (Webhuset / xdr.no) — anonymous publish, no account.
 * Limits: 25 MB per file, 100 MB total, 1,000 files, 24 hours.
 */
export async function deployWhDrop() {
  const site = await getOptimizedSite('web');
  const files = await getSiteManifest(site.dir);
  const byPath = new Map(files.map((file) => [file.rel, file]));

  const created = await requestJson(
    `${API}/api/v1/publish`,
    {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        files: files.map((file) => ({
          path: file.rel,
          size: file.size,
          contentType: file.contentType,
          sha256: file.hash,
        })),
      }),
    },
    'wh-drop create',
  );
  const slug = created?.slug;
  if (!slug) throw new Error('wh-drop returned no slug');

  const targets = created?.uploads ?? [];
  await mapLimit(targets, 4, async (target) => {
    const file = byPath.get(target.path);
    if (!file) throw new Error(`wh-drop asked for an unknown file: ${target.path}`);
    const res = await request(
      target.putUrl,
      {
        method: (target.method || 'PUT').toUpperCase(),
        body: await fsp.readFile(file.absolute),
      },
      `wh-drop upload ${file.rel}`,
    );
    await res.arrayBuffer().catch(() => {});
  });

  const finalizeRaw = created?.finalize || `/api/v1/publish/${encodeURIComponent(slug)}/finalize`;
  const finalize = /^https?:\/\//i.test(finalizeRaw) ? finalizeRaw : `${API}${finalizeRaw}`;
  const done = await requestJson(finalize, { method: 'POST' }, 'wh-drop finalize');
  const url = done?.url || created?.url || `https://${slug}.xdr.no`;
  if (!url) throw new Error('wh-drop returned no live URL');

  return {
    url,
    note: `no login · temporary link, lasts 24 hours · ${site.files} files, ${Math.round(site.bytes / 1048576)} MB (optimized covers)`,
  };
}
