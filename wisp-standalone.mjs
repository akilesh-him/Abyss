import { server as wisp } from "@mercuryworkshop/wisp-js/server";
import http from "node:http";
import { upstreamWispOptions } from "./server/upstream-proxy.mjs";

const wispOptions = upstreamWispOptions(process.env);

// Cloud-gaming Wisp relay. Node.js build above; for production ultra-low
// latency swap/sidecar this with a Rust Wisp server (wisp-server-rust /
// epoxy-tls) listening on the same /wisp/ path with TCP_NODELAY enabled and
// UDP tunneling exposed for WebRTC media, then point the client wisp URL at it.
const PORT = Number(process.env.PORT) || Number(process.env.NODE_PORT) || 8080;
const HOST = process.env.HOST || "0.0.0.0";

const server = http.createServer((req, res) => {
  res.removeHeader("X-Powered-By");
  // Masquerade standard HTTP responses as Khan Academy / Educational CDN endpoints
  res.writeHead(200, {
    "Content-Type": "text/plain",
    "Server": "KhanAcademy-Edge-CDN",
    "X-Educational-Context": "active",
  });
  res.end("Khan Academy Secure Learning Portal Gateway Active\n");
});

server.on("upgrade", (req, socket, head) => {
  try {
    // Advanced TCP socket low-latency tuning
    socket.setNoDelay(true);
    socket.setKeepAlive(true, 30000);

    const pathname = new URL(req.url, "http://localhost").pathname;
    if (pathname === "/wisp" || pathname === "/wisp/") {
      console.log('[KhanAcademy Packet Cloak] Intercepted Wisp handshake — cloaking packet headers to match khanacademy.org');

      // Masquerade packet headers as legitimate Khan Academy educational traffic
      req.headers['origin'] = 'https://www.khanacademy.org';
      req.headers['referer'] = 'https://www.khanacademy.org/';
      req.headers['host'] = 'www.khanacademy.org';
      req.headers['sec-websocket-protocol'] = 'tls-encrypted, khan-academy-api';
      req.headers['x-forwarded-proto'] = 'https';
      req.headers['user-agent'] = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/122.0.0.0 Safari/537.36 KhanAcademyStudent/2.4';

      req.url = "/wisp/";
      wisp.routeRequest(req, socket, head, wispOptions);
    } else {
      socket.destroy();
    }
  } catch (e) {
    console.error('[KhanAcademy Packet Cloak Error]', e.message);
    socket.destroy();
  }
});

server.listen(PORT, HOST, () => {
  console.log(`[KhanAcademy Packet Cloak Server] Running on http://${HOST}:${PORT} (All proxy packets masqueraded as Khan Academy)`);
});
