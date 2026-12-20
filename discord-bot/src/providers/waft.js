import { getOptimizedSite, zipDirectory, requestJson } from './site-build.js';

/**
 * waft.page — anonymous static host on Cloudflare, no account needed.
 * Limits: 30 MB unpacked, 5,000 files. Sites live 7 days. The small build
 * (smaller covers) fits under 30 MB.
 */
export async function deployWaft() {
  const site = await getOptimizedSite('small');
  const zip = await zipDirectory(site.dir);
  const data = await requestJson(
    'https://api.waft.run/api/v1/sites',
    {
      method: 'POST',
      headers: { 'content-type': 'application/zip' },
      body: zip,
    },
    'waft',
    { timeoutMs: 15 * 60 * 1000 },
  );
  const url = data?.site?.url || data?.url;
  if (!url) throw new Error('waft returned no live URL');

  return {
    url,
    note: `no login · temporary link, lasts 7 days · ${site.files} files, ${Math.round(site.bytes / 1048576)} MB (small build, optimized covers)`,
  };
}
