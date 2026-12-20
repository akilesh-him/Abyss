import { getOptimizedSite, zipDirectory, requestJson } from './site-build.js';

/**
 * flypod — no signup, no API key, no dashboard.
 * Free limits: 30 MB of content, 800 files per deploy, 36 MB zip; an anonymous
 * site expires 14 days after it is created. The small build removes one large
 * optional game and uses smaller covers so it fits under 30 MB.
 */
export async function deployFlypod() {
  const site = await getOptimizedSite('small');
  const zip = await zipDirectory(site.dir);
  const data = await requestJson(
    'https://flypod.dev/sites',
    {
      method: 'POST',
      headers: { 'content-type': 'application/zip', 'x-flypod-client': 'abyss-discord-bot' },
      body: zip,
    },
    'flypod',
  );
  const url = data?.url;
  if (!url) throw new Error('flypod returned no live URL');

  return {
    url,
    note: `no login · temporary link, lasts 14 days · ${site.files} files, ${Math.round(site.bytes / 1048576)} MB (small build, optimized covers)`,
  };
}
