/* Background wallpaper video.
   The build ships img/purple-thundercloud.mp4 whole on hosts that allow big
   assets (the Docker/Render server), but splits it into ~15 MiB .partN chunks
   under Cloudflare's 25 MiB per-asset cap, so dist/ on Pages/Firebase has no
   whole .mp4 at all — it has to be fetched and joined here.

   Firebase Hosting answers every unknown path with index.html and a 200 (and
   its **\/*.mp4 header rule then labels that HTML as video/mp4), so neither the
   status nor the Content-Type can be trusted: every response is sniffed for
   HTML before it is used. */

const WHOLE = "/img/purple-thundercloud.mp4";
const PART = (n) => `${WHOLE}.part${n}`;
const FALLBACK = "https://commondatastorage.googleapis.com/gtv-videos-bucket/sample/TearsOfSteel.mp4";
const MAX_PARTS = 100;
const MIN_BYTES = 1024 * 1024;

const isHtml = async (blob) =>
  /^[\s\ufeff]*(<!doctype|<html|<?xml|<head|<body)/i.test(await blob.slice(0, 256).text());

async function wholeVideo() {
  try {
    const response = await fetch(WHOLE, { headers: { Range: "bytes=0-255" } });
    if (!response.ok) return null;
    const probe = await response.blob();
    if (probe.size < 64 || (await isHtml(probe))) return null;
    return WHOLE;
  } catch {
    return null;
  }
}

async function partVideo() {
  const chunks = [];
  let total = 0;
  for (let part = 1; part <= MAX_PARTS; part++) {
    try {
      const response = await fetch(PART(part));
      if (!response.ok) break;
      const blob = await response.blob();
      if (!blob.size || (await isHtml(blob))) break;
      chunks.push(blob);
      total += blob.size;
    } catch {
      break;
    }
  }
  if (total < MIN_BYTES) return null;
  return URL.createObjectURL(new Blob(chunks, { type: "video/mp4" }));
}

(async () => {
  const video = document.querySelector("video.app-bg-video");
  if (!video) return;

  const src = (await wholeVideo()) || (await partVideo()) || FALLBACK;
  video.src = src;
  video.play().catch(() => {});
})();
