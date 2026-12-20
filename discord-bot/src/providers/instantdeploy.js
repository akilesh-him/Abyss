import { getOptimizedSite, zipDirectory, requestJson } from './site-build.js';

/**
 * InstantDeploy.site — anonymous static host for agents.
 * No account needed. Anonymous sites expire after 24 hours. Max file size is
 * 100 MB and the API is rate-limited per IP. The bot republishes every hour.
 */
export async function deployInstantDeploy() {
  const site = await getOptimizedSite('web');
  const zip = await zipDirectory(site.dir);
  const form = new FormData();
  form.append('file', new Blob([zip], { type: 'application/zip' }), 'site.zip');

  const data = await requestJson(
    'https://api.instantdeploy.site/v1/ship',
    {
      method: 'POST',
      body: form,
    },
    'InstantDeploy',
    { timeoutMs: 15 * 60 * 1000 },
  );
  const url = data?.url;
  if (!url) throw new Error('InstantDeploy returned no live URL');

  return {
    url,
    note: `no login · temporary link, lasts 24 hours · ${site.files} files, ${Math.round(site.bytes / 1048576)} MB (optimized covers)`,
  };
}
