export function mountVMDashboard(document) {
  const container = document.getElementById("v-vms");
  if (!container) return;

  container.innerHTML = `
    <div style="max-width: 1280px; margin: 0 auto; padding: 32px 20px;">
      <header style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 30px;">
        <div>
          <h1 style="margin: 0 0 6px; font-size: 26px; color: var(--text);">Virtual Machine Fleet Manager</h1>
          <p style="margin: 0; color: var(--muted); font-size: 13px;">Bulk provision, monitor, and interact with isolated virtual machine instances via WebSocket consoles.</p>
        </div>
        <div style="display: flex; gap: 12px;">
          <button id="vm-refresh-btn" class="btn outline" type="button">Refresh Fleet</button>
          <button id="vm-bulk-delete-all" class="btn outline" style="border-color: #ef4444; color: #ef4444;" type="button">Terminate All VMs</button>
        </div>
      </header>

      <section style="background: var(--panel); border: 1px solid var(--edge); border-radius: 16px; padding: 24px; margin-bottom: 30px; box-shadow: 0 10px 30px rgba(0,0,0,0.2);">
        <h3 style="margin: 0 0 16px; font-size: 16px; color: var(--text);">Deploy New VM Batch</h3>
        <form id="vm-deploy-form" style="display: grid; grid-template-columns: repeat(auto-fit, minmax(200px, 1fr)) 160px; gap: 16px; align-items: flex-end;">
          <div>
            <label class="p-label" style="display:block; margin-bottom:6px; font-size:12px; color:var(--muted);">Number of VMs (1 - 20)</label>
            <input class="input" id="vm-count-input" type="number" min="1" max="20" value="3" required style="width:100%; padding:10px 12px; background:var(--bg); border:1px solid var(--edge); color:var(--text); border-radius:8px;">
          </div>
          <div>
            <label class="p-label" style="display:block; margin-bottom:6px; font-size:12px; color:var(--muted);">OS Template</label>
            <select class="input" id="vm-template-select" style="width:100%; padding:10px 12px; background:var(--bg); border:1px solid var(--edge); color:var(--text); border-radius:8px;">
              <option value="ubuntu-22.04-cloud">Ubuntu 22.04 LTS Cloud</option>
              <option value="debian-12-base">Debian 12 Bookworm</option>
              <option value="alpine-3.19">Alpine Linux 3.19 (Minimal)</option>
              <option value="fedora-40">Fedora Server 40</option>
            </select>
          </div>
          <div>
            <label class="p-label" style="display:block; margin-bottom:6px; font-size:12px; color:var(--muted);">Naming Prefix</label>
            <input class="input" id="vm-prefix-input" type="text" value="lab-vm-" required style="width:100%; padding:10px 12px; background:var(--bg); border:1px solid var(--edge); color:var(--text); border-radius:8px;">
          </div>
          <button class="btn accent" type="submit" style="padding: 11px 20px; font-weight: 600;">Deploy Batch</button>
        </form>
        <div id="vm-deploy-status" style="margin-top: 12px; font-size: 12px; color: var(--muted);" role="status" aria-live="polite"></div>
      </section>

      <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 16px;">
        <h2 style="margin: 0; font-size: 18px; color: var(--text);">Active Virtual Machines (<span id="vm-total-count">0</span>)</h2>
      </div>

      <div id="vm-grid" style="display: grid; grid-template-columns: repeat(auto-fill, minmax(360px, 1fr)); gap: 20px;">
        <p style="color: var(--muted); grid-column: 1 / -1; text-align: center; padding: 40px;">Loading virtual machine instances…</p>
      </div>
    </div>
  `;

  const form = document.getElementById("vm-deploy-form");
  const grid = document.getElementById("vm-grid");
  const countInput = document.getElementById("vm-count-input");
  const templateSelect = document.getElementById("vm-template-select");
  const prefixInput = document.getElementById("vm-prefix-input");
  const statusEl = document.getElementById("vm-deploy-status");
  const totalCountEl = document.getElementById("vm-total-count");
  const refreshBtn = document.getElementById("vm-refresh-btn");
  const deleteAllBtn = document.getElementById("vm-bulk-delete-all");

  const activeSockets = new Map();
  const consoleLogs = new Map();

  function paintConsole(vmId) {
    const box = document.getElementById(`console-${vmId}`);
    const log = consoleLogs.get(vmId);
    if (!box || !log || !log.length) return;
    box.replaceChildren();
    log.forEach((entry) => {
      const line = document.createElement("div");
      line.textContent = entry;
      box.appendChild(line);
    });
    box.scrollTop = box.scrollHeight;
  }

  function writeConsole(vmId, text) {
    const log = consoleLogs.get(vmId) || [];
    log.push(text);
    if (log.length > 200) log.splice(0, log.length - 200);
    consoleLogs.set(vmId, log);
    paintConsole(vmId);
  }
  let provisionPoll = null;

  function scheduleProvisionPoll(vms) {
    clearTimeout(provisionPoll);
    provisionPoll = null;
    if (!vms.some((vm) => vm.status === "Provisioning" || vm.status === "Restarting")) return;
    provisionPoll = setTimeout(fetchVMs, 3200);
  }

  async function fetchVMs() {
    try {
      const res = await fetch("/api/vms");
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to load VMs.");
      renderVMs(data.vms || []);
    } catch (err) {
      grid.innerHTML = `<p style="color:#ef4444; grid-column: 1 / -1; text-align: center; padding: 20px;">Error: ${err.message}</p>`;
    }
  }

  function renderVMs(vms) {
    totalCountEl.textContent = vms.length;
    scheduleProvisionPoll(vms);
    if (!vms.length) {
      grid.innerHTML = `<div style="grid-column: 1 / -1; text-align: center; padding: 60px; background: var(--panel); border: 1px solid var(--edge); border-radius: 12px;"><p style="margin:0 0 10px; color:var(--text); font-weight:600;">No virtual machines deployed</p><p style="margin:0; color:var(--muted); font-size:12px;">Use the batch deployer above to spin up lab VMs instantly.</p></div>`;
      return;
    }

    grid.replaceChildren();
    vms.forEach((vm) => {
      const card = document.createElement("div");
      card.className = "vm-card";
      card.style.cssText = "background: var(--panel); border: 1px solid var(--edge); border-radius: 14px; overflow: hidden; display: flex; flex-direction: column; box-shadow: 0 4px 20px rgba(0,0,0,0.15);";

      const statusColor = vm.status === "Running" ? "#10b981" : vm.status === "Provisioning" ? "#f59e0b" : "#ef4444";

      card.innerHTML = `
        <div style="padding: 14px 16px; background: var(--panel2); border-bottom: 1px solid var(--edge); display: flex; justify-content: space-between; align-items: center;">
          <div style="display: flex; align-items: center; gap: 8px;">
            <span style="width: 8px; height: 8px; border-radius: 50%; background: ${statusColor};"></span>
            <strong style="font-size: 14px; color: var(--text);">${vm.name}</strong>
          </div>
          <span style="font-size: 11px; padding: 2px 8px; border-radius: 6px; background: color-mix(in srgb, ${statusColor} 15%, transparent); color: ${statusColor}; font-weight: 600;">${vm.status}</span>
        </div>
        <div style="padding: 12px 16px; font-size: 12px; color: var(--muted); display: grid; grid-template-columns: 1fr 1fr; gap: 6px; border-bottom: 1px solid var(--edge); background: var(--bg);">
          <div>ID: <strong style="color:var(--text);">${vm.id}</strong></div>
          <div>IP: <strong style="color:var(--text);">${vm.ipAddress}</strong></div>
          <div>Template: <strong style="color:var(--text);">${vm.templateId}</strong></div>
          <div>VNC Port: <strong style="color:var(--text);">${vm.vncPort}</strong></div>
        </div>
        <div style="padding: 12px; background: #080b11; flex: 1; min-height: 120px; max-height: 180px; overflow-y: auto; font-family: monospace; font-size: 11px; color: #34d399;" id="console-${vm.id}">
          <div style="color: #6b7280; margin-bottom: 4px;">Connecting to WebSocket VNC bridge for ${vm.id}…</div>
        </div>
        <div style="padding: 12px 16px; background: var(--panel2); border-top: 1px solid var(--edge); display: flex; gap: 8px; align-items: center;">
          <button class="pip-btn vm-action-btn" data-action="start" data-id="${vm.id}" style="padding: 5px 12px; font-size: 11px; background: transparent; color: var(--text); border: 1px solid var(--edge);">Start</button>
          <button class="pip-btn vm-action-btn" data-action="stop" data-id="${vm.id}" style="padding: 5px 12px; font-size: 11px; background: transparent; color: var(--text); border: 1px solid var(--edge);">Stop</button>
          <button class="pip-btn vm-action-btn" data-action="restart" data-id="${vm.id}" style="padding: 5px 12px; font-size: 11px; background: transparent; color: var(--text); border: 1px solid var(--edge);">Restart</button>
          <button class="pip-btn vm-action-btn" data-action="delete" data-id="${vm.id}" style="padding: 5px 12px; font-size: 11px; margin-left: auto; background: transparent; color: #ef4444; border: 1px solid #ef444466;">Destroy</button>
        </div>
      `;

      grid.appendChild(card);
      connectVMWebSocket(vm.id);
    });
  }

  function connectVMWebSocket(vmId) {
    if (activeSockets.has(vmId)) {
      paintConsole(vmId);
      return;
    }
    const proto = location.protocol === "https:" ? "wss:" : "ws:";
    const wsUrl = `${proto}//${location.host}/api/vms/${vmId}/ws`;
    try {
      const ws = new WebSocket(wsUrl);
      activeSockets.set(vmId, ws);


      ws.onmessage = (event) => {
        let text = event.data;
        try {
          const msg = JSON.parse(event.data);
          text = msg.data || msg.message || event.data;
        } catch {
          /* Plain text frames are shown as-is. */
        }
        writeConsole(vmId, text);
      };

      ws.onclose = () => {
        activeSockets.delete(vmId);
      };
    } catch (e) {
      console.error("WebSocket connection error for VM:", vmId, e);
    }
  }

  form.onsubmit = async (e) => {
    e.preventDefault();
    const count = Number(countInput.value) || 1;
    const templateId = templateSelect.value;
    const prefix = prefixInput.value;

    statusEl.textContent = `Deploying batch of ${count} virtual machine(s)…`;
    try {
      const res = await fetch("/api/vms/bulk-create", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ count, templateId, prefix }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Deployment failed.");
      statusEl.textContent = `Successfully deployed ${data.vms.length} virtual machine(s).`;
      fetchVMs();
    } catch (err) {
      statusEl.textContent = `Deployment error: ${err.message}`;
    }
  };

  grid.addEventListener("click", async (e) => {
    const btn = e.target.closest(".vm-action-btn");
    if (!btn) return;
    const action = btn.dataset.action;
    const id = btn.dataset.id;

    if (action === "delete") {
      if (!confirm(`Are you sure you want to destroy virtual machine ${id}?`)) return;
      activeSockets.get(id)?.close();
      activeSockets.delete(id);
      consoleLogs.delete(id);
      await fetch(`/api/vms/${id}`, { method: "DELETE" });
      fetchVMs();
      return;
    }

    await fetch(`/api/vms/${id}/${action}`, { method: "POST" });
    setTimeout(fetchVMs, 500);
  });

  refreshBtn.onclick = fetchVMs;

  deleteAllBtn.onclick = async () => {
    if (!confirm("Are you sure you want to terminate ALL deployed virtual machines?")) return;
    const res = await fetch("/api/vms");
    const data = await res.json();
    const ids = (data.vms || []).map((v) => v.id);
    if (!ids.length) return;

    activeSockets.forEach((socket) => socket.close());
    activeSockets.clear();
    consoleLogs.clear();
    await fetch("/api/vms/bulk-delete", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ ids }),
    });
    fetchVMs();
  };

  fetchVMs();
}
