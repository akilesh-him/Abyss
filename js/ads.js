/* Abyss AdManager: checks abyss_no_ads preference and removes ad slots when active. */
(function () {
  'use strict';
  var E = window.AbyssEnv;
  function getNoAds() {
    try {
      return E && E.storage && E.storage.local ? E.storage.local.getItem('abyss_no_ads') : localStorage.getItem('abyss_no_ads');
    } catch (_) { return null; }
  }
  function setNoAds(value) {
    try {
      if (E && E.storage && E.storage.local) E.storage.local.setItem('abyss_no_ads', value);
      else localStorage.setItem('abyss_no_ads', value);
    } catch (_) {}
  }
  function checkAds() {
    var noAds = getNoAds() === 'true';
    document.querySelectorAll('.ad-banner, .ad-slot, iframe[src*="adserver"], iframe[src*="adsterra"], script[src*="adsterra"]').forEach(function (el) { el.remove(); });
    if (noAds) {
      document.documentElement.classList.add('abyss-no-ads');
      document.querySelectorAll('.ad-banner, .ad-slot, iframe[src*="adserver"], iframe[src*="adsterra"], script[src*="adsterra"]').forEach(function (el) { el.remove(); });
      document.querySelectorAll('.ad-banner, .ad-slot').forEach(function (el) { el.style.display = 'none'; el.removeAttribute('width'); el.removeAttribute('height'); });
    } else {
      document.documentElement.classList.remove('abyss-no-ads');
    }
  }
  document.addEventListener('DOMContentLoaded', checkAds);
  window.addEventListener('storage', checkAds);
  window.AbyssAds = { check: checkAds, set: setNoAds, isEnabled: function () { return getNoAds() === 'true'; } };
})();
