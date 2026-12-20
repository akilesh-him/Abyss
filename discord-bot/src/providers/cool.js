import { uniqueToken } from './shared.js';
import { getOptimizedSite, zipDirectory, requestJson } from './site-build.js';

/**
 * Cool Computers — anonymous publish, no login, no API key.
 * Limits without an account: 1,000 files, 10 MiB per file, 100 MiB total,
 * 24 hours. The optimized build keeps every file under 10 MiB.
 */
export async function deployCool() {
  const site = await getOptimizedSite('web');
  const zip = await zipDirectory(site.dir);
  const name = `abyss-${uniqueToken()}`;
  const data = await requestJson(
    `https://api.cool.computer/api/publish?name=${encodeURIComponent(name)}`,
    {
      method: 'POST',
      headers: { 'content-type': 'application/zip' },
      body: zip,
    },
    'Cool Computers',
  );
  const url = data?.url || data?.computer?.url;
  if (!url) throw new Error('Cool Computers returned no live URL');

  return {
    url,
    note: `no login · temporary link, lasts 24 hours · ${site.files} files, ${Math.round(site.bytes / 1048576)} MB (optimized covers)`,
  };
}
