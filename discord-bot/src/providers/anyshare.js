import { getOptimizedSite, zipDirectory, requestJson } from './site-build.js';

/**
 * anyshare — anonymous site publish, no account or API key.
 * Limits: 50 MB per upload (all files combined), 1,000 files per link, and an
 * anonymous link lasts 1 hour. A single .zip file is unpacked into the site.
 */
export async function deployAnyShare() {
  const site = await getOptimizedSite('web');
  const zip = await zipDirectory(site.dir);
  const form = new FormData();
  form.append('file', new Blob([zip], { type: 'application/zip' }), 'site.zip');

  const data = await requestJson(
    'https://anyshare.ai/api/v1/sites',
    {
      method: 'POST',
      headers: { 'x-anyshare-source': 'api', 'x-anyshare-client': 'abyss-discord-bot' },
      body: form,
    },
    'anyshare',
  );
  const url = data?.url;
  if (!url) throw new Error('anyshare returned no live URL');

  return {
    url,
    note: `no login · temporary link, lasts 1 hour · ${site.files} files, ${Math.round(site.bytes / 1048576)} MB (optimized covers)`,
  };
}
