import { getOptimizedSite, zipDirectory, requestJson } from './site-build.js';

/**
 * harvis.dev — anonymous static host, no account or API key needed.
 * Limits without an account: 50 MB and 500 files per site. An unclaimed site
 * is deleted 24 hours after the last deploy. The bot republishes every hour.
 */
export async function deployHarvis() {
  const site = await getOptimizedSite('web');
  const zip = await zipDirectory(site.dir);
  const data = await requestJson(
    'https://harvis.dev/api/upload',
    {
      method: 'POST',
      headers: { 'content-type': 'application/zip' },
      body: zip,
    },
    'harvis.dev',
    { timeoutMs: 15 * 60 * 1000 },
  );
  const url = data?.url;
  if (!url) throw new Error('harvis.dev returned no live URL');

  return {
    url,
    note: `no login · temporary link, lasts 24 hours · ${site.files} files, ${Math.round(site.bytes / 1048576)} MB (optimized covers)`,
  };
}
