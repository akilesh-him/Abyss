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

  window.atOptions = {
    key: "63c40e04242fcc7869c6471a420648eb",
    format: "iframe",
    height: 60,
    width: 468,
    params: {},
  };
  document.write(
    '<script src="https://bauval.org/22/63c40e04242fcc7869c6471a420648eb"><\/script>',
  );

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
      const smartlink = new URL(currentNoNsfw
        ? "https://asiafilm.org/4/ab12a830a3d0659c09731b983d60e416"
        : "https://auctionr.org/4/7df7ad959179ff2434e3819daa4e6d42");
      smartlink.searchParams.set("placement_sub_id", window.location.hostname);
      window.open(
        smartlink.href,
        "_blank",
        "noopener,noreferrer",
      );
    }
  }, true);
})();
