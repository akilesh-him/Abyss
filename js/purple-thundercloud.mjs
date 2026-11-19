/* The hero video is ~42 MiB, above the 25 MiB per-asset limit Cloudflare
   Pages applies to the build output, so the build ships
   img/purple-thundercloud.mp4.partN parts; other hosts (the Docker/Render
   path) serve the single img/purple-thundercloud.mp4 from the repo. Play
   whichever is present: the single file as its direct URL so playback can
   start as soon as data arrives, or the parts assembled into a blob. */
(async () => {
  const video = document.querySelector("video.app-bg-video");
  if (!video) return;
  const single = await fetch("img/purple-thundercloud.mp4");
  if (single.ok) {
    // Serve the real URL: the browser can start playing as soon as it has
    // enough data, rather than waiting for the whole file as a blob.
    video.src = "img/purple-thundercloud.mp4";
    return;
  }
  const chunks = [];
  for (let part = 1; part <= 100; part++) {
    const response = await fetch("img/purple-thundercloud.mp4.part" + part);
    if (!response.ok) break;
    chunks.push(await response.blob());
  }
  if (chunks.length) video.src = URL.createObjectURL(new Blob(chunks));
})();
