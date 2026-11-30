/* Abyss ads: the 2 minute popup is the site's only ad surface, and this module also owns
   the "No Ads" preference (abyss_no_ads) that the Settings toggle writes, so the toggle
   and the popup can never disagree.
   Browsers refuse window.open() that does not come from a user gesture, so the open is
   fired from the visitor's next click (a popunder: the ad tab opens behind this one).
   A timer also tries, which some browsers still allow. */
(function () {
  "use strict";
  var NO_ADS_KEY = "abyss_no_ads";
  function readPref() {
    try {
      var E = window.AbyssEnv;
      if (E && E.storage && E.storage.local) return E.storage.local.getItem(NO_ADS_KEY);
      return localStorage.getItem(NO_ADS_KEY);
    } catch (_) { return null; }
  }
  function writePref(value) {
    try {
      var E = window.AbyssEnv;
      if (E && E.storage && E.storage.local) E.storage.local.setItem(NO_ADS_KEY, value);
      else localStorage.setItem(NO_ADS_KEY, value);
    } catch (_) {}
    try { window.dispatchEvent(new CustomEvent("abyss-no-ads-change", { detail: value === "true" })); } catch (_) {}
  }
  window.AbyssAds = {
    set: writePref,
    isEnabled: function () { return readPref() === "true"; },
  };
  var CONFIG = {
    url: "https://asiafilm.org/4/ab12a830a3d0659c09731b983d60e416",
    intervalMs: 2 * 60 * 1000,
    storageKey: "abyss_ad_popup_last",
    enabled: true,
  };
  var lastOpened = 0;
  try {
    lastOpened = Number(localStorage.getItem(CONFIG.storageKey)) || 0;
  } catch (_) {}

  function adsDisabled() {
    return readPref() === "true";
  }
  function due() {
    return Date.now() - lastOpened >= CONFIG.intervalMs;
  }
  function markOpened() {
    lastOpened = Date.now();
    try {
      localStorage.setItem(CONFIG.storageKey, String(lastOpened));
    } catch (_) {}
  }
  function openAd() {
    if (!CONFIG.enabled || adsDisabled() || !due()) return false;
    // noopener keeps the ad page away from window.opener. It also makes window.open
    // return null even on success, so the attempt is what gets counted, not a handle.
    markOpened();
    try {
      window.open(CONFIG.url, "_blank", "noopener");
    } catch (_) {}
    try {
      window.focus();
    } catch (_) {}
    return true;
  }
  function onClick(event) {
    if (!CONFIG.enabled || adsDisabled() || !due()) return;
    var target = event.target;
    if (target && target.closest && target.closest("[data-no-ad-popup]")) return;
    openAd();
  }
  function onTimer() {
    if (!CONFIG.enabled || adsDisabled() || !due()) return;
    if (document.visibilityState !== "visible") return;
    var tab = null;
    try {
      tab = window.open(CONFIG.url, "_blank", "noopener");
    } catch (_) {
      tab = null;
    }
    // Only count it when the browser actually let the popup through.
    if (tab) markOpened();
  }

  document.addEventListener("click", onClick, true);
  setInterval(onTimer, CONFIG.intervalMs);

  window.AbyssAdPopup = {
    config: CONFIG,
    openNow: openAd,
    due: due,
    nextIn: function () {
      return Math.max(0, CONFIG.intervalMs - (Date.now() - lastOpened));
    },
    setEnabled: function (value) {
      CONFIG.enabled = !!value;
    },
    // Clears the 2 minute wait, for testing the ad link by hand.
    reset: function () {
      lastOpened = 0;
      try {
        localStorage.removeItem(CONFIG.storageKey);
      } catch (_) {}
    },
  };
})();
