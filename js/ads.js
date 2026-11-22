(() => {
  // Smartlink ad logic: one ad per minute of use.
  //
  // The old counter needed 40 clicks in a single session (it reset on every
  // reload), so most visits never reached it. A minute is time-based, and the
  // ad itself is opened from the next real click: browsers block window.open()
  // from a timer, so firing it from the timer alone would never show anything.

  const AD_URL = "https://araplhn.org/4/4efcbf1fe8f5022bbde698258ef3a8aa";
  const INTERVAL_MS = 60 * 1000;

  let due = false;

  function isPlaying() {
    const player = document.getElementById("v-player");
    return !!player && !player.hidden;
  }

  function openSmartlink() {
    const smartlink = new URL(AD_URL);
    smartlink.searchParams.set("placement_sub_id", window.location.hostname);
    window.open(smartlink.href, "_blank", "noopener,noreferrer");
  }

  setInterval(() => {
    // Don't queue an ad that would interrupt a running game; it will be armed
    // again a minute later.
    if (isPlaying()) return;
    due = true;
  }, INTERVAL_MS);

  window.addEventListener(
    "click",
    (event) => {
      if (!event.isTrusted || !due) return;
      if (isPlaying()) return;
      due = false;
      openSmartlink();
    },
    true,
  );
})();
