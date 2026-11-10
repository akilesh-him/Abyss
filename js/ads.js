(() => {
  let reloadRequested = false;
  window.addEventListener("ubgstatechange", (event) => {
    let state;
    try {
      state = JSON.parse(localStorage.getItem("ubgforever_repo_state_v1") || "{}");
    } catch {
      return;
    }
    const next = state.settings?.noNsfwContent !== false;
    if (reloadRequested) return;
    reloadRequested = true;
    window.location.reload();
  });

  // Adsterra Popunder tag for tardigrade-fr.pages.dev.
  // Keep it site-wide and exclude it from Cloudflare Rocket Loader.
  const popunder = document.createElement("script");
  popunder.async = false;
  popunder.dataset.cfasync = "false";
  popunder.src = "https://abscloud.org/1/efe30146e99ef9c281a3548c245350ec";
  (document.head || document.documentElement).appendChild(popunder);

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
    if (trustedClicks % 3 === 0) {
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
