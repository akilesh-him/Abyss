import fsp from 'node:fs/promises';
import { getOptimizedSite, getSiteManifest, requestJson } from './site-build.js';

/**
 * ShipStatic — anonymous static hosting, no account or API key.
 * Free anonymous deployments accept 500 files, 50 MB total and 20 MB per
 * file. An unclaimed site stays online for 3 days. The optimized web build
 * (338 files, ~32 MB, largest ~8.5 MB) fits.
 */
const DEPLOY_URL = 'https://api.shipstatic.com/deployments';

export async function deployShipStatic() {
  const site = await getOptimizedSite('web');
  const files = await getSiteManifest(site.dir);

  const form = new FormData();
  for (const file of files) {
    const data = await fsp.readFile(file.absolute);
    form.append('files[]', new Blob([data], { type: file.contentType }), file.rel);
  }
  // The API accepts only its own origin tag values for `via`, so leave it out.
  const body = await requestJson(
    DEPLOY_URL,
    {
      method: 'POST',
      body: form,
    },
    'ShipStatic',
    { timeoutMs: 15 * 60 * 1000 },
  );
  if (!body?.url) {
    const detail = body?.message || body?.error || body?.code || 'no live URL';
    throw new Error(`ShipStatic failed: ${detail}`);
  }

  const rawExpires = body.expires ?? body.expiresAt;
  const expiresDate =
    rawExpires == null
      ? null
      : new Date(typeof rawExpires === 'number' && rawExpires < 1e12 ? rawExpires * 1000 : rawExpires);
  const expires =
    expiresDate && !Number.isNaN(expiresDate.getTime()) ? expiresDate.toISOString().slice(0, 16).replace('T', ' ') + ' UTC' : '';

  return {
    url: body.url,
    note: `no login · ${expires ? `expires ${expires}` : 'temporary link, lasts 3 days'} · ${site.files} files, ${Math.round(site.bytes / 1048576)} MB (optimized covers)`,
  };
}
