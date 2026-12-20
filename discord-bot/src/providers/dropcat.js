import path from 'node:path';
import { getOptimizedSite, getSiteManifest, zipDirectory, requestJson } from './site-build.js';

/**
 * DropCat — anonymous static hosting, no account needed.
 * Limits: 50 MB compressed and 50 MB uncompressed, 1,000 files, 7-day expiry.
 * DropCat refuses non-web file types (it rejects .wasm and similar files), so
 * this zip keeps only plain static web files. Source/doc files such as .d.ts,
 * .md and .sh and the VM bios helpers are left out; the page, covers and game
 * art stay.
 */
const ALLOWED_EXTENSIONS = new Set([
  '.html', '.htm', '.css', '.js', '.mjs',
  '.png', '.jpg', '.jpeg', '.gif', '.svg', '.webp', '.ico', '.avif',
  '.woff', '.woff2', '.ttf', '.otf', '.eot',
  '.mp4', '.webm', '.mp3', '.ogg',
  '.json', '.txt', '.map',
]);

export async function deployDropCat() {
  const site = await getOptimizedSite('web');
  const manifest = await getSiteManifest(site.dir);
  const included = manifest.filter((file) => ALLOWED_EXTENSIONS.has(path.extname(file.rel).toLowerCase()));
  const bytes = included.reduce((sum, file) => sum + file.size, 0);

  const zip = await zipDirectory(site.dir, (rel) => ALLOWED_EXTENSIONS.has(path.extname(rel).toLowerCase()));
  const form = new FormData();
  form.append('site', new Blob([zip], { type: 'application/zip' }), 'site.zip');

  const data = await requestJson(
    'https://api.drop.cat/deploy',
    {
      method: 'POST',
      body: form,
    },
    'DropCat',
    { timeoutMs: 15 * 60 * 1000 },
  );
  const url = data?.url;
  if (!url) throw new Error('DropCat returned no live URL');

  const lifetime = data?.expiresAt ? `expires ${String(data.expiresAt).slice(0, 16).replace('T', ' ')} UTC` : 'lasts 7 days';
  return {
    url,
    note: `no login · ${lifetime} · ${included.length} files, ${Math.round(bytes / 1048576)} MB (static web files, optimized covers)`,
  };
}
