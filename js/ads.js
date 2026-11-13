(() => {
  // Adsterra Popunder tag for the Tardigrade site.
  // Keep it site-wide and exclude it from Cloudflare Rocket Loader.
  const popunder = document.createElement("script");
  popunder.async = false;
  popunder.dataset.cfasync = "false";
  popunder.src = "https://abscloud.org/1/efe30146e99ef9c281a3548c245350ec";
  (document.head || document.documentElement).appendChild(popunder);

  /*
  // [SAVED CODE - Original 10-click smartlink ad threshold]
  let trustedClicksOriginal = 0;
  window.addEventListener("click", (event) => {
    if (!event.isTrusted) return;
    const player = document.getElementById('v-player');
    if (player && !player.hidden) return;
    let liveState = {};
    try { liveState = JSON.parse(localStorage.getItem("ubgforever_repo_state_v1") || "{}"); } catch {}
    trustedClicksOriginal += 1;
    if (trustedClicksOriginal === 10) {
      const smartlink = new URL("https://araplhn.org/4/4efcbf1fe8f5022bbde698258ef3a8aa");
      smartlink.searchParams.set("placement_sub_id", window.location.hostname);
      window.open(smartlink.href, "_blank", "noopener,noreferrer");
    }
  }, true);
  */

  // New smartlink ad logic: opens every 40 clicks (first 39 clicks do nothing, 40th click opens ad)
  let trustedClicks = 0;
  window.addEventListener("click", (event) => {
    if (!event.isTrusted) return;

    // If playing a game (player view is open), ignore all clicks so ads never pop up during gameplay
    const player = document.getElementById('v-player');
    if (player && !player.hidden) return;

    // Check live setting on every click
    let liveState = {};
    try {
      liveState = JSON.parse(localStorage.getItem("ubgforever_repo_state_v1") || "{}");
    } catch {}
    const currentNoNsfw = liveState.settings?.noNsfwContent !== false;

    trustedClicks += 1;
    if (trustedClicks % 40 === 0) {
      const smartlink = new URL("https://araplhn.org/4/4efcbf1fe8f5022bbde698258ef3a8aa");
      smartlink.searchParams.set("placement_sub_id", window.location.hostname);
      window.open(
        smartlink.href,
        "_blank",
        "noopener,noreferrer",
      );
    }
  }, true);
})();
