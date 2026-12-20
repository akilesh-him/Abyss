import { getOptimizedSite, tarGzDirectory, requestJson } from './site-build.js';

/**
 * ZeroDeploy Drop API — no login, no CLI, no account.
 * Limits: 100 MB total, 5,000 files, 50 MB per file, 72 hours.
 * The optimized build inlines compressed covers so it fits under 100 MB.
 */
export async function deployZeroDeploy() {
  const site = await getOptimizedSite('web');
  const archive = await tarGzDirectory(site.dir);
  const data = await requestJson(
    'https://api.zerodeploy.dev/drop',
    {
      method: 'POST',
      headers: { 'content-type': 'application/gzip' },
      body: archive,
    },
    'ZeroDeploy',
  );
  const url = data?.data?.url || data?.url;
  if (!url) throw new Error('ZeroDeploy returned no live URL');

  return {
    url,
    note: `no login · temporary link, lasts 72 hours · ${site.files} files, ${Math.round(site.bytes / 1048576)} MB (optimized covers)`,
  };
}
