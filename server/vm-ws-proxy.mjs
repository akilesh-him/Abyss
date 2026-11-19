import { WebSocketServer } from "ws";
import { execVMCommand, getVMForUser, getVMList } from "./vm-service.mjs";

let proxyServer = null;
const HEARTBEAT_INTERVAL_MS = 25000;

async function getVMUserId(request) {
  const headers = request.headers || {};
  const forwardedEmail = String(headers["x-forwarded-email"] || headers["x-auth-request-email"] || "").trim().toLowerCase();
  const forwardedUser = String(headers["x-forwarded-user"] || headers["x-auth-request-user"] || "").trim().toLowerCase();
  if (forwardedEmail) return forwardedEmail;
  if (forwardedUser) return forwardedUser;

  const authorization = headers.authorization || "";
  const tokenMatch = /^Bearer ([^\s]{1,8192})$/i.exec(authorization);
  if (tokenMatch) {
    const supabaseUrl = process.env.SUPABASE_URL;
    const supabaseKey = process.env.SUPABASE_ANON_KEY;
    if (!supabaseUrl || !supabaseKey) throw new Error("unauthorized");
    const accountBase = new URL(supabaseUrl);
    if (accountBase.protocol !== "https:" || accountBase.username || accountBase.password) throw new Error("unauthorized");
    const response = await fetch(new URL("/auth/v1/user", accountBase), {
      headers: { apikey: supabaseKey, Authorization: "Bearer " + tokenMatch[1] },
      signal: AbortSignal.timeout(5000),
    });
    if (!response.ok) throw new Error("unauthorized");
    const user = await response.json().catch(() => ({}));
    const id = String(user.email || user.id || "").trim().toLowerCase();
    if (!id) throw new Error("unauthorized");
    return id;
  }

  const requireAuth = /^(1|true|yes)$/i.test(String(process.env.VM_REQUIRE_AUTH || "")) || process.env.NODE_ENV === "production";
  if (requireAuth) throw new Error("unauthorized");
  return null; // dev/test: shared/unscoped access
}

function getProxyServer() {
  if (proxyServer) return proxyServer;
  proxyServer = new WebSocketServer({ noServer: true });

  proxyServer.on("connection", async (ws, request) => {
    ws.isAlive = true;
    ws.on("pong", () => {
      ws.isAlive = true;
    });

    try {
      const url = new URL(request.url, "http://localhost");
      const parts = url.pathname.split("/");
      const vmId = parts[3]; // /api/vms/:id/ws

      let vm;
      let userId = null;
      try { userId = await getVMUserId(request); } catch { userId = null; }
      if (userId) {
        try {
          vm = await getVMForUser(userId, vmId);
        } catch {
          vm = null;
        }
      } else {
        const vms = await getVMList();
        vm = vms.find((item) => item.id === vmId);
      }

      if (!vm) {
        ws.send(JSON.stringify({ error: "VM not found or session expired." }));
        ws.close();
        return;
      }

      ws.send(JSON.stringify({
        type: "connection_established",
        message: `Connected to virtual machine console for ${vm.name} (${vm.id})`,
        vm,
      }));

      // Interactive console: execute commands in Docker container when provider is docker, otherwise simulate.
      ws.on("message", async (message) => {
        let cmd = "";
        try {
          const data = JSON.parse(message.toString());
          if (data && data.type === "command") cmd = String(data.cmd || "");
          else cmd = message.toString();
        } catch {
          cmd = message.toString();
        }
        try {
          const output = await execVMCommand(vm.id, cmd, userId || undefined);
          const prefix = `root@${vm.name}:~# ${cmd}\n`;
          ws.send(JSON.stringify({
            type: "output",
            data: prefix + (output ? String(output) : ""),
          }));
        } catch (e) {
          ws.send(JSON.stringify({
            type: "output",
            data: `root@${vm.name}:~# ${cmd}\nError: ${String(e.message || e)}\n`,
          }));
        }
      });

      ws.on("close", () => {
        // Clean up VM session connection if needed
      });
    } catch {
      try {
        ws.send(JSON.stringify({ error: "VM not found or session expired." }));
        ws.close();
      } catch {
        /* Socket already gone. */
      }
    }
  });

  const heartbeat = setInterval(() => {
    proxyServer.clients.forEach((client) => {
      if (client.isAlive === false) {
        try { client.terminate(); } catch { /* already closed */ }
        return;
      }
      client.isAlive = false;
      try { client.ping(); } catch { /* ignore ping errors */ }
    });
  }, HEARTBEAT_INTERVAL_MS);
  if (typeof heartbeat.unref === "function") heartbeat.unref();
  proxyServer.on("close", () => clearInterval(heartbeat));

  return proxyServer;
}

export function isVMWebSocketPath(pathname) {
  return pathname.startsWith("/api/vms/") && pathname.endsWith("/ws");
}

export function handleVMWebSocketUpgrade(request, socket, head) {
  let pathname;
  try {
    pathname = new URL(request.url, "http://localhost").pathname;
  } catch {
    return false;
  }
  if (!isVMWebSocketPath(pathname)) return false;
  const wss = getProxyServer();
  wss.handleUpgrade(request, socket, head, (ws) => {
    wss.emit("connection", ws, request);
  });
  return true;
}

export function setupVMWebSocketProxy(server) {
  server.on("upgrade", (request, socket, head) => {
    if (handleVMWebSocketUpgrade(request, socket, head)) return;
  });
}
