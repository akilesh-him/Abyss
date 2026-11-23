(async () => {
  const video = document.querySelector("video.app-bg-video");
  if (!video) return;

  const videoSources = [
    "/img/purple-thundercloud.mp4",
    "https://commondatastorage.googleapis.com/gtv-videos-bucket/sample/TearsOfSteel.mp4"
  ];

  for (const src of videoSources) {
    try {
      const res = await fetch(src, { method: 'HEAD' });
      if (res.ok) {
        video.src = src;
        return;
      }
    } catch (e) {}
  }
  video.src = videoSources[0];
})();
