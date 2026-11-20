/* The hero video is ~40 MiB, above the 25 MiB per-asset limit Cloudflare
   Pages applies to the build output, so the build ships
   img/purple-thundercloud.mp4.partN parts; other hosts (the Docker/Render
   path) serve the single img/purple-thundercloud.mp4 from the repo. Play
   whichever is present: the single file as its direct URL so playback can
   start as soon as data arrives, or the parts assembled into a blob.

   Cloudflare Pages answers a request for an asset it does not have with
   index.html and status 200 (the SPA fallback), so a bare `response.ok`
   check mistakes that HTML for the video and never reaches the parts.
   Only a response whose Content-Type is neither HTML nor JSON counts as
   the asset. */
(async () => {
  const video = document.querySelector("video.app-bg-video");
  if (!video) return;

  function isAsset(response) {
    const type = (response.headers.get("content-type") || "").toLowerCase();
    return (
      response.ok &&
      !type.includes("text/html") &&
      !type.includes("application/json")
    );
  }

  async function exists(url) {
    try {
      const response = await fetch(url);
      const asset = isAsset(response);
      // The probe only needs the headers; drop the body so it does not
      // download an asset the <video> element will request itself.
      if (response.body) await response.body.cancel().catch(function () {});
      return asset;
    } catch (error) {
      return false;
    }
  }

  if (await exists("img/purple-thundercloud.mp4")) {
    // Serve the real URL: the browser can start playing as soon as it has
    // enough data, rather than waiting for the whole file as a blob.
    video.src = "img/purple-thundercloud.mp4";
    return;
  }
  const chunks = [];
  for (let part = 1; part <= 100; part++) {
    let response;
    try {
      response = await fetch("img/purple-thundercloud.mp4.part" + part);
    } catch (error) {
      break;
    }
    // A missing part is an HTML fallback (or a 404), never a video.
    if (!isAsset(response)) break;
    chunks.push(await response.blob());
  }
  if (chunks.length) video.src = URL.createObjectURL(new Blob(chunks));
})();
