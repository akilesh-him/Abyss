import { getStandaloneSite, zipDirectory, requestJson } from './site-build.js';

/**
 * drophtml.page — anonymous static host, no account or API key.
 * Free limit: 25 MB ZIP, 100 files, 100 MB unpacked.
 * The single-file app plus proxy runtime fits (about 40 files, 14 MB ZIP).
 */
const DEPLOY_URL = 'https://drophtml.page/deploy';

export async function deployDropHTML() {
  const site = await getStandaloneSite();
  const zip = await zipDirectory(site.dir);
  const data = await requestJson(
    DEPLOY_URL,
    {
      method: 'POST',
      headers: { 'content-type': 'application/zip', 'user-agent': 'abyss-discord-bot/1.0' },
      body: zip,
    },
    'drophtml.page',
    { timeoutMs: 15 * 60 * 1000 },
  );
  if (!data?.url) throw new Error('drophtml.page returned no live URL');
  return {
    url: data.url,
    note: `no login · single-file app + proxy files · ${site.files} files, ${Math.round(zip.length / 1048576)} MB zip`,
  };
}
