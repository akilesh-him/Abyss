/* Upstream (residential) proxy dialing for the Wisp server.
 *
 * Wisp opens raw TCP streams on behalf of the browser, so every proxied request
 * leaves from this server's IP. Sites that score IP reputation - Google's
 * sign-in in particular - reject datacenter ranges with "This browser or app
 * may not be secure". This module lets the operator carry selected hostnames
 * (Google by default) over a SOCKS5 or HTTP CONNECT upstream instead, while all
 * other streams keep dialing directly.
 *
 * Configuration (all optional):
 *   UPSTREAM_PROXY_URL    socks5://user:pass@host:port  or  http://user:pass@host:port
 *                         (alias: GOOGLE_UPSTREAM_PROXY)
 *   UPSTREAM_PROXY_HOSTS  comma-separated suffixes, "*.example.com" or "example.com"
 *                         (default: Google + CloudMoon domains)
 *   UPSTREAM_PROXY_ALL    "1" routes every stream through the upstream
 *   UPSTREAM_PROXY_TIMEOUT_MS  connect timeout, default 15000
 */
import net from "node:net";
import tls from "node:tls";
import { NodeTCPSocket } from "../../node_modules/@mercuryworkshop/wisp-js/src/server/net.mjs";

export const DEFAULT_UPSTREAM_HOSTS = [
  "google.com",
  "googleapis.com",
  "gstatic.com",
  "googleusercontent.com",
  "googlevideo.com",
  "google-analytics.com",
  "cloudmoonapp.com",
];

export function parseUpstreamProxy(raw) {
  let value = String(raw || "").trim();
  if (!value) return null;
  if (!/^[a-z][a-z0-9+.-]*:\/\//i.test(value)) value = "socks5://" + value;
  let url;
  try {
    url = new URL(value);
  } catch {
    throw new Error("UPSTREAM_PROXY_URL is not a valid proxy URL.");
  }
  const protocol = url.protocol.replace(/:$/, "").toLowerCase();
  if (!["socks5", "socks5h", "http", "https"].includes(protocol))
    throw new Error("UPSTREAM_PROXY_URL must use socks5://, socks5h://, http:// or https://.");
  const port = Number(url.port || (protocol === "socks5" || protocol === "socks5h" ? 1080 : 8080));
  if (!url.hostname || !Number.isInteger(port) || port < 1 || port > 65535)
    throw new Error("UPSTREAM_PROXY_URL must include a host and a valid port.");
  let username = "";
  let password = "";
  if (url.username || url.password) {
    try {
      username = decodeURIComponent(url.username);
      password = decodeURIComponent(url.password);
    } catch {
      throw new Error("UPSTREAM_PROXY_URL credentials are not valid URL encoding.");
    }
  }
  return {
    protocol: protocol === "socks5h" ? "socks5" : protocol,
    host: url.hostname.replace(/^\[|\]$/g, ""),
    port,
    username,
    password,
    label: (protocol === "socks5" || protocol === "socks5h" ? "socks5" : protocol) + "://" + url.host + (username ? " (auth)" : ""),
  };
}

function parseHostPatterns(value) {
  const patterns = String(value || "")
    .split(",")
    .map((entry) => entry.trim().toLowerCase())
    .filter(Boolean)
    .map((entry) => entry.replace(/^\*\./, "").replace(/^\./, ""));
  return patterns;
}

export function loadUpstreamProxyConfig(env = process.env) {
  const raw = env.UPSTREAM_PROXY_URL || env.GOOGLE_UPSTREAM_PROXY || "";
  if (!String(raw).trim()) return null;
  const proxies = String(raw)
    .split(",")
    .map((entry) => parseUpstreamProxy(entry))
    .filter(Boolean);
  if (!proxies.length) return null;
  const hosts = parseHostPatterns(
    env.UPSTREAM_PROXY_HOSTS === undefined ? DEFAULT_UPSTREAM_HOSTS.join(",") : env.UPSTREAM_PROXY_HOSTS,
  );
  const timeoutMs = Number(env.UPSTREAM_PROXY_TIMEOUT_MS || 15000);
  return {
    proxies,
    hosts,
    routeAll: /^(1|true|yes)$/i.test(String(env.UPSTREAM_PROXY_ALL || "")),
    timeoutMs: Number.isInteger(timeoutMs) && timeoutMs > 0 ? timeoutMs : 15000,
  };
}

export function hostMatchesUpstream(hostname, config) {
  if (!config) return false;
  const host = String(hostname || "").toLowerCase().replace(/\.$/, "");
  if (!host) return false;
  if (config.routeAll) return true;
  return config.hosts.some((pattern) => host === pattern || host.endsWith("." + pattern));
}

export function proxyForHost(hostname, config) {
  if (!hostMatchesUpstream(hostname, config)) return null;
  return config.proxies[0] || null;
}

function connectSocket(proxy, timeoutMs) {
  return new Promise((resolve, reject) => {
    const useTls = proxy.protocol === "https";
    const socket = useTls
      ? tls.connect({ host: proxy.host, port: proxy.port, servername: proxy.host })
      : net.connect({ host: proxy.host, port: proxy.port });
    const timer = setTimeout(() => {
      cleanup();
      socket.destroy();
      reject(new Error("The upstream proxy did not accept a connection within " + timeoutMs + "ms."));
    }, timeoutMs);
    function cleanup() {
      clearTimeout(timer);
      socket.removeListener("connect", onConnect);
      socket.removeListener("secureConnect", onConnect);
      socket.removeListener("error", onError);
    }
    function onConnect() {
      cleanup();
      resolve(socket);
    }
    function onError(error) {
      cleanup();
      socket.destroy();
      reject(new Error("Could not reach the upstream proxy: " + error.message));
    }
    socket.once(useTls ? "secureConnect" : "connect", onConnect);
    socket.once("error", onError);
  });
}

/* Reads exactly n bytes, or everything up to a delimiter, from a socket that is
   still in its handshake phase. Bytes that arrive after the handshake are
   returned so the tunnel can replay them to the caller. */
function createHandshakeReader(socket) {
  let buffered = Buffer.alloc(0);
  let failure = null;
  let wake = null;
  const onData = (chunk) => {
    buffered = Buffer.concat([buffered, chunk]);
    if (wake) wake();
  };
  const onFailure = (error) => {
    failure = error || new Error("The upstream proxy closed the connection.");
    if (wake) wake();
  };
  socket.on("data", onData);
  socket.once("error", onFailure);
  socket.once("end", () => onFailure());
  socket.once("close", () => onFailure());
  async function waitForMore() {
    if (failure) throw failure;
    await new Promise((resolve) => {
      wake = () => {
        wake = null;
        resolve();
      };
    });
  }
  return {
    async read(n) {
      while (buffered.length < n) await waitForMore();
      const out = buffered.subarray(0, n);
      buffered = buffered.subarray(n);
      return out;
    },
    async readUntil(delimiter, limit = 16384) {
      while (buffered.indexOf(delimiter) === -1) {
        if (buffered.length > limit) throw new Error("The upstream proxy sent an oversized handshake.");
        await waitForMore();
      }
      const end = buffered.indexOf(delimiter) + delimiter.length;
      const out = buffered.subarray(0, end);
      buffered = buffered.subarray(end);
      return out;
    },
    detach() {
      socket.removeListener("data", onData);
      socket.removeListener("error", onFailure);
      socket.removeAllListeners("end");
      socket.removeAllListeners("close");
      return buffered;
    },
  };
}

function ipv6ToBytes(address) {
  const clean = address.replace(/^\[|\]$/g, "").split("%")[0];
  const [head, tail] = clean.split("::");
  const headParts = head ? head.split(":") : [];
  const tailParts = tail ? tail.split(":") : [];
  const words = headParts.concat(
    new Array(Math.max(0, 8 - headParts.length - tailParts.length)).fill("0"),
    tailParts,
  );
  const out = Buffer.alloc(16);
  words.slice(0, 8).forEach((word, index) => out.writeUInt16BE(parseInt(word, 16) || 0, index * 2));
  return out;
}

function encodeSocksAddress(hostname) {
  if (net.isIP(hostname) === 4) {
    return Buffer.from([0x01, ...hostname.split(".").map(Number)]);
  }
  if (net.isIP(hostname) === 6) {
    return Buffer.concat([Buffer.from([0x04]), ipv6ToBytes(hostname)]);
  }
  const name = Buffer.from(hostname, "utf8");
  if (name.length > 255) throw new Error("Hostname is too long for SOCKS5.");
  return Buffer.concat([Buffer.from([0x03, name.length]), name]);
}

async function socks5Handshake(socket, proxy, hostname, port, timeoutMs, reader) {
  const methods = proxy.username ? [0x00, 0x02] : [0x00];
  socket.write(Buffer.from([0x05, methods.length, ...methods]));
  const greeting = await reader.read(2);
  if (greeting[0] !== 0x05) throw new Error("The upstream proxy is not a SOCKS5 server.");
  const method = greeting[1];
  if (method === 0x02) {
    const user = Buffer.from(proxy.username, "utf8");
    const pass = Buffer.from(proxy.password, "utf8");
    if (user.length > 255 || pass.length > 255) throw new Error("SOCKS5 credentials are too long.");
    socket.write(Buffer.from([0x01, user.length, ...user, pass.length, ...pass]));
    const reply = await reader.read(2);
    if (reply[1] !== 0x00) throw new Error("The upstream SOCKS5 proxy rejected the credentials.");
  } else if (method !== 0x00) {
    throw new Error("The upstream SOCKS5 proxy offered no supported authentication method.");
  }
  const address = encodeSocksAddress(hostname);
  const portBytes = Buffer.from([(port >> 8) & 0xff, port & 0xff]);
  socket.write(Buffer.concat([Buffer.from([0x05, 0x01, 0x00]), address, portBytes]));
  const head = await reader.read(4);
  if (head[0] !== 0x05) throw new Error("The upstream SOCKS5 proxy returned an invalid reply.");
  if (head[1] !== 0x00) throw new Error("The upstream SOCKS5 proxy refused the connection (code " + head[1] + ").");
  const atyp = head[3];
  if (atyp === 0x01) await reader.read(4);
  else if (atyp === 0x04) await reader.read(16);
  else if (atyp === 0x03) {
    const length = (await reader.read(1))[0];
    await reader.read(length);
  } else throw new Error("The upstream SOCKS5 proxy returned an unknown address type.");
  await reader.read(2);
}

async function httpConnectHandshake(socket, proxy, hostname, port, reader) {
  const target = (net.isIP(hostname) === 6 ? "[" + hostname + "]" : hostname) + ":" + port;
  const headers = ["CONNECT " + target + " HTTP/1.1", "Host: " + target, "Proxy-Connection: keep-alive"];
  if (proxy.username) {
    const token = Buffer.from(proxy.username + ":" + proxy.password, "utf8").toString("base64");
    headers.push("Proxy-Authorization: Basic " + token);
  }
  socket.write(headers.join("\r\n") + "\r\n\r\n");
  const response = (await reader.readUntil(Buffer.from("\r\n\r\n"))).toString("latin1");
  const status = /^HTTP\/1\.[01]\s+(\d{3})/.exec(response);
  if (!status) throw new Error("The upstream proxy returned an invalid CONNECT response.");
  if (status[1] !== "200") throw new Error("The upstream proxy refused CONNECT with status " + status[1] + ".");
}

/* Opens a tunnelled socket to hostname:port through a SOCKS5 or HTTP proxy. */
export async function dialThroughUpstream(proxy, hostname, port, timeoutMs = 15000) {
  const socket = await connectSocket(proxy, timeoutMs);
  const reader = createHandshakeReader(socket);
  try {
    socket.setNoDelay(true);
    socket.setKeepAlive(true, 30000);
    if (proxy.protocol === "socks5") await socks5Handshake(socket, proxy, hostname, port, timeoutMs, reader);
    else await httpConnectHandshake(socket, proxy, hostname, port, reader);
    const leftover = reader.detach();
    return { socket, leftover };
  } catch (error) {
    reader.detach();
    socket.destroy();
    throw error;
  }
}

/* Returns a Wisp-compatible TCPSocket class that tunnels the configured hosts.
   Everything else falls through to the stock socket, including its private-IP
   filtering. */
export function createUpstreamTCPSocket(config) {
  if (!config) return NodeTCPSocket;
  const reported = new Set();
  return class UpstreamTCPSocket extends NodeTCPSocket {
    async connect() {
      const proxy = proxyForHost(this.hostname, config);
      if (!proxy) return super.connect();
      const { socket, leftover } = await dialThroughUpstream(proxy, this.hostname, this.port, config.timeoutMs);
      if (!reported.has(proxy.label)) {
        reported.add(proxy.label);
        console.log("[upstream-proxy] Routing selected hosts through " + proxy.label + " (" + config.hosts.join(", ") + ")");
      }
      this.socket = socket;
      this.connected = true;
      if (leftover && leftover.length) this.data_queue.put(leftover);
      socket.on("data", (data) => this.data_queue.put(data));
      socket.on("close", () => {
        this.data_queue.close();
        this.socket = null;
      });
      socket.on("error", (error) => {
        console.warn("[upstream-proxy] stream to " + this.hostname + " ended with error - " + error.message);
      });
      socket.on("end", () => {
        if (!this.socket) return;
        this.socket.destroy();
        this.socket = null;
      });
    }
  };
}

/* Options for `wisp.routeRequest(request, socket, head, options)`. */
export function upstreamWispOptions(env = process.env) {
  const config = loadUpstreamProxyConfig(env);
  if (!config) return {};
  return { TCPSocket: createUpstreamTCPSocket(config) };
}
