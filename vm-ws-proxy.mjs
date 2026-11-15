import { WebSocketServer } from "ws";
import { getVMList } from "./vm-service.mjs";

export function setupVMWebSocketProxy(server) {
  const wss = new WebSocketServer({ noServer: true });

  server.on("upgrade", (request, socket, head) => {
    const url = new URL(request.url, "http://localhost");
    if (url.pathname.startsWith("/api/vms/") && url.pathname.endsWith("/ws")) {
      wss.handleUpgrade(request, socket, head, (ws) => {
        wss.emit("connection", ws, request);
      });
    }
  });

  wss.on("connection", async (ws, request) => {
    const url = new URL(request.url, "http://localhost");
    const parts = url.pathname.split("/");
    const vmId = parts[3]; // /api/vms/:id/ws

    const vms = await getVMList();
    const vm = vms.find((v) => v.id === vmId);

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
  });
}
