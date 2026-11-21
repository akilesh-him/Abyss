window.SlipstreamProxyConfig = {
  // Ranked by measured browsing speed and reliability. The first relay is
  // also the one whose egress must reach the proxied site, so a relay that
  // cannot open a stream to a host (mercurywork closes NVIDIA streams with
  // "unreachable host") is kept last. The earlier "InvalidPacketType" was a
  // client-side WebSocket wrapper, not these endpoints.
  wispURLs: [
    "wss://anura.pro/wisp/",
    "wss://wisp.mercurywork.shop/",
  ],
};
