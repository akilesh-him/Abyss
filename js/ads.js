(() => {
  let state;
  try {
    state = JSON.parse(localStorage.getItem("ubgforever_repo_state_v1") || "{}");
  } catch {
    return;
  }
  const noNsfwContent = state.settings?.noNsfwContent === true;
  let reloadRequested = false;
  window.addEventListener("ubgstatechange", (event) => {
    const next = event.detail?.settings?.noNsfwContent === true;
    if (next === noNsfwContent || reloadRequested) return;
    try {
      const saved = JSON.parse(localStorage.getItem("ubgforever_repo_state_v1") || "{}");
      if ((saved.settings?.noNsfwContent === true) !== next) return;
    } catch {
      return;
    }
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
    trustedClicks += 1;
    if (trustedClicks % 3 === 0) {
      const smartlink = new URL(noNsfwContent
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
