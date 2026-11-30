window.SlipstreamProxyConfig = {
  // Active dynamic non-static Wisp WebSocket provider endpoints (fastest first).
  // The build overwrites this file from WISP_URL / WISP_URLS; a self-hosted
  // wisp-standalone.mjs or src/server.mjs is reachable at wss://<host>/wisp and
  // is already probed before these fallbacks. For auth popups, an optional
  // window.SlipstreamPopupConfig = { authHosts: ["sso.example.com"] } extends
  // the built-in identity-provider list.
  wispURLs: [
    "wss://abyss-wisp.wasmer.app/",
    "wss://anura.pro/wisp/"
  ],
};
