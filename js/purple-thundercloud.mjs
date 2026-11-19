/* The hero video is ~42 MiB, above the 25 MiB per-asset limit Cloudflare
   Pages applies to the build output, so the build ships
   img/purple-thundercloud.mp4.partN parts; other hosts (the Docker/Render
   path) serve the single img/purple-thundercloud.mp4 from the repo. Fetch
   whichever is present and hand the browser a blob URL for the whole video. */
(async () => {
  const video = document.querySelector("video.app-bg-video");
  if (!video) return;
  const single = await fetch("img/purple-thundercloud.mp4");
  if (single.ok) {
    video.src = URL.createObjectURL(await single.blob());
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
