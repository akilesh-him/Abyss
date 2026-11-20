window.SlipstreamProxyConfig = {
  // Ranked by measured browsing speed (time to render a proxied page, 4 runs
  // each): mercurywork 1891ms avg, scramjet-app 2121ms, anura 2666ms.
  // Dead endpoints are dropped by tools/build.mjs at build time.
  wispURLs: [
    "wss://wisp.mercurywork.shop/",
    "wss://scramjet-app-akilesh-him.wasmer.app/wisp/",
    "wss://anura.pro/wisp/",
  ],
};
