// Thin wrapper for GeForce NOW / NVIDIA / Google OAuth through the proxy.
// Loaded in the outer shell; escapes auth popups to top-level and rewrites
// postMessage origins so OAuth tokens reach the parent window.
(function () {
  "use strict";
  const AUTH_HOSTS = [
    "login.nvidia.com",
    "static-login.nvidia.com",
    "accounts.google.com",
    "oauth2.googleapis.com",
  ];
  function proxiedUrl(url) {
    try {
      if (window.__uv$config && window.__uv$config.encodeUrl) {
        return location.origin + window.__uv$config.prefix + window.__uv$config.encodeUrl(url);
      }
    } catch (e) {}
    return url;
  }

  // Escape auth navigations from iframes to a real top-level popup.
  const origOpen = window.open.bind(window);
  window.open = function (url, target, features) {
    try {
      const u = new URL(url, location.href);
      if (isAuth(u.hostname) && window.top !== window.self) {
        return window.top.open(proxiedUrl(url), "_blank", features || "popup");
      }
    } catch (e) {}
    return origOpen(url, target, features);
  };

  // Rewrite postMessage origin checks so proxied auth popups can talk back.
  const origPost = window.postMessage.bind(window);
  window.addEventListener("message", (e) => {
    // allow proxied auth origins to be treated as same-origin by the shell
    if (e.data && e.data.type === "oauth-callback" && isAuth((e.origin || "").replace(/^https?:\/\//, "").split(":")[0])) {
      window.dispatchEvent(new CustomEvent("geforce-oauth", { detail: e.data }));
    }
  }, true);
  const isAuth = (h) => AUTH_HOSTS.some((d) => h === d || h.endsWith("." + d));

  document.addEventListener("click", function (e) {
    var link = e.target.closest && e.target.closest('a[data-nav="geforce"]');
    if (!link) return;
    e.preventDefault();
    var app = (window.SlipstreamApps || []).find(function (x) { return x.id === "slipstream-geforcenow"; });
    if (app && window.SlipstreamAppPlayer) window.SlipstreamAppPlayer.open(app);
  });
})();
