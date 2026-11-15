import { WebSocketServer } from "ws";
import { getVMList } from "./vm-service.mjs";

let proxyServer = null;

function getProxyServer() {
  if (proxyServer) return proxyServer;
  proxyServer = new WebSocketServer({ noServer: true });

  proxyServer.on("connection", async (ws, request) => {
    try {
      const url = new URL(request.url, "http://localhost");
      const parts = url.pathname.split("/");
      const vmId = parts[3]; // /api/vms/:id/ws

      const vms = await getVMList();
      const vm = vms.find((item) => item.id === vmId);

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

      // Interactive console event loop (simulation / noVNC/xterm bridge)
      ws.on("message", (message) => {
        try {
          const data = JSON.parse(message.toString());
          if (data.type === "command") {
            ws.send(JSON.stringify({
              type: "output",
              data: `root@${vm.name}:~# ${data.cmd}\n[Output simulated for ${vm.id}]\n`,
            }));
          }
        } catch {
          ws.send(JSON.stringify({
            type: "output",
            data: `root@${vm.name}:~# echo "${message.toString()}"\n`,
          }));
        }
      });

      ws.on("close", () => {
        // Clean up VM session connection if needed
      });
    } catch {
      try {
        ws.close();
      } catch {
        /* Socket already gone. */
      }
    }
  });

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
