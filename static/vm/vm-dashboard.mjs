export function mountVMDashboard(document) {
  const container = document.getElementById("v-vms");
  if (!container) return;
  // Fleet provisioning talks to the hosted VM service. A downloaded edition
  // has no backend, so let the browser machines (which run locally) own the
  // page instead of painting a fleet form that can only fail.
  try {
    if (location.protocol === "file:" || window.origin === "null") return;
  } catch (error) {}

  // Route /api/* calls through the remote backend in standalone mode (null
  // origin) so the VM dashboard works from file://, data: and about:blank.
  const apiFetch = (path, opts) => {
    const E = window.AbyssEnv;
    return E && E.net && E.net.fetch ? E.net.fetch(path, opts) : fetch(path, opts);
  };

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
        <form id="vm-deploy-form" style="display: grid; grid-template-columns: repeat(auto-fit, minmax(180px, 1fr)) 160px; gap: 16px; align-items: flex-end;">
          <div>
            <label class="p-label" style="display:block; margin-bottom:6px; font-size:12px; color:var(--muted);">Provider</label>
            <select class="input" id="vm-provider-select" style="width:100%; padding:10px 12px; background:var(--bg); border:1px solid var(--edge); color:var(--text); border-radius:8px;">
              <option value="local">Local / Lab (template, console bridge)</option>
              <option value="xcloud">X-Cloud (provider-managed)</option>
            </select>
          </div>
          <div>
            <label class="p-label" style="display:block; margin-bottom:6px; font-size:12px; color:var(--muted);">Number of VMs (1 - 20)</label>
            <input class="input" id="vm-count-input" type="number" min="1" max="20" value="3" required style="width:100%; padding:10px 12px; background:var(--bg); border:1px solid var(--edge); color:var(--text); border-radius:8px;">
          </div>
          <div id="vm-template-field">
            <label class="p-label" style="display:block; margin-bottom:6px; font-size:12px; color:var(--muted);">OS Template</label>
            <select class="input" id="vm-template-select" style="width:100%; padding:10px 12px; background:var(--bg); border:1px solid var(--edge); color:var(--text); border-radius:8px;">
              <option value="ubuntu-22.04-cloud">Ubuntu 22.04 LTS Cloud</option>
              <option value="debian-12-base">Debian 12 Bookworm</option>
              <option value="alpine-3.19">Alpine Linux 3.19 (Minimal)</option>
              <option value="fedora-40">Fedora Server 40</option>
            </select>
          </div>
          <div id="vm-prefix-field">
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
        <p style="color: var(--muted); grid-column: 1 / -1; text-align: center; padding: 40px;">Loading virtual machine instances...</p>
      </div>
    </div>
  `;

  const form = document.getElementById("vm-deploy-form");
  const grid = document.getElementById("vm-grid");
  const providerSelect = document.getElementById("vm-provider-select");
  const templateField = document.getElementById("vm-template-field");
  const prefixField = document.getElementById("vm-prefix-field");
  const countInput = document.getElementById("vm-count-input");
  const templateSelect = document.getElementById("vm-template-select");
  const prefixInput = document.getElementById("vm-prefix-input");
  const statusEl = document.getElementById("vm-deploy-status");
  const totalCountEl = document.getElementById("vm-total-count");
  const refreshBtn = document.getElementById("vm-refresh-btn");
  const deleteAllBtn = document.getElementById("vm-bulk-delete-all");

  const activeSockets = new Map();
  const consoleLogs = new Map();
  const reconnectTimers = new Map();
  const deletedVMs = new Set();

  function updateProviderFields() {
    const isXcloud = providerSelect.value === "xcloud";
    templateField.style.display = isXcloud ? "none" : "";
    prefixField.style.display = isXcloud ? "none" : "";
    if (isXcloud) {
      statusEl.textContent = "X-Cloud VMs are provider-managed (template/name assigned by X-Cloud).";
    } else if (statusEl.textContent.startsWith("X-Cloud VMs are provider-managed")) {
      statusEl.textContent = "";
    }
  }
  providerSelect.addEventListener("change", updateProviderFields);
  updateProviderFields();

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
      const res = await apiFetch("/api/vms");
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
      const provider = vm.provider || "local";
      const providerLabel = provider === "xcloud" ? "X-Cloud" : "Local";

      card.innerHTML = `
        <div style="padding: 14px 16px; background: var(--panel2); border-bottom: 1px solid var(--edge); display: flex; justify-content: space-between; align-items: center;">
          <div style="display: flex; align-items: center; gap: 8px;">
            <span style="width: 8px; height: 8px; border-radius: 50%; background: ${statusColor};"></span>
            <strong style="font-size: 14px; color: var(--text);">${vm.name}</strong>
          </div>
          <div style="display:flex; gap:8px; align-items:center;">
            <span style="font-size: 11px; padding: 2px 8px; border-radius: 6px; background: var(--edge); color: var(--text); font-weight: 600;">${providerLabel}</span>
            <span style="font-size: 11px; padding: 2px 8px; border-radius: 6px; background: color-mix(in srgb, ${statusColor} 15%, transparent); color: ${statusColor}; font-weight: 600;">${vm.status}</span>
          </div>
        </div>
        <div style="padding: 12px 16px; font-size: 12px; color: var(--muted); display: grid; grid-template-columns: 1fr 1fr; gap: 6px; border-bottom: 1px solid var(--edge); background: var(--bg);">
          <div>ID: <strong style="color:var(--text);">${vm.id}</strong></div>
          <div>IP: <strong style="color:var(--text);">${vm.ipAddress ?? "-"}</strong></div>
          <div>Template: <strong style="color:var(--text);">${vm.templateId}</strong></div>
          <div>VNC Port: <strong style="color:var(--text);">${vm.vncPort ?? "-"}</strong></div>
        </div>
        <div style="padding: 12px; background: #080b11; flex: 1; min-height: 120px; max-height: 180px; overflow-y: auto; font-family: monospace; font-size: 11px; color: #34d399;" id="console-${vm.id}">
          <div style="color: #6b7280; margin-bottom: 4px;">Connecting to WebSocket VNC bridge for ${vm.id}...</div>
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

  function clearReconnect(vmId) {
    const timer = reconnectTimers.get(vmId);
    if (timer) {
      clearTimeout(timer);
      reconnectTimers.delete(vmId);
    }
  }

  function scheduleReconnect(vmId, attempt) {
    if (deletedVMs.has(vmId) || reconnectTimers.has(vmId) || activeSockets.has(vmId)) return;
    const delay = Math.min(1000 * Math.pow(2, attempt), 15000);
    const timer = setTimeout(() => {
      reconnectTimers.delete(vmId);
      connectVMWebSocket(vmId, attempt);
    }, delay);
    reconnectTimers.set(vmId, timer);
  }

  function connectVMWebSocket(vmId, attempt = 0) {
    if (deletedVMs.has(vmId)) return;
    if (activeSockets.has(vmId)) {
      paintConsole(vmId);
      return;
    }
    const proto = location.protocol === "https:" ? "wss:" : "ws:";
    const wsUrl = `${proto}//${location.host}/api/vms/${vmId}/ws`;
    try {
      const ws = new WebSocket(wsUrl);
      activeSockets.set(vmId, ws);

      ws.onopen = () => {
        clearReconnect(vmId);
        if (attempt > 0) writeConsole(vmId, "[console] Reconnected.");
      };

      ws.onmessage = (event) => {
        let text = event.data;
        try {
          const msg = JSON.parse(event.data);
          text = msg.data || msg.message || event.data;
          if (msg && msg.error && /not found|session expired/i.test(String(msg.error))) {
            deletedVMs.add(vmId);
            clearReconnect(vmId);
          }
        } catch {
          /* Plain text frames are shown as-is. */
        }
        writeConsole(vmId, text);
      };

      ws.onerror = () => {
        /* Close handler will schedule reconnect if needed. */
      };

      ws.onclose = () => {
        if (activeSockets.get(vmId) === ws) activeSockets.delete(vmId);
        if (deletedVMs.has(vmId)) return;
        if (attempt === 0) writeConsole(vmId, "[console] Connection lost. Reconnecting...");
        scheduleReconnect(vmId, Math.min(attempt + 1, 6));
      };
    } catch (e) {
      console.error("WebSocket connection error for VM:", vmId, e);
      if (!deletedVMs.has(vmId)) scheduleReconnect(vmId, Math.min(attempt + 1, 6));
    }
  }

  form.onsubmit = async (e) => {
    e.preventDefault();
    const provider = providerSelect.value;
    const count = Number(countInput.value) || 1;
    const templateId = templateSelect.value;
    const prefix = prefixInput.value;

    statusEl.textContent = `Deploying batch of ${count} virtual machine(s) via ${provider === "xcloud" ? "X-Cloud" : "local"}...`;
    try {
      const res = await apiFetch("/api/vms/bulk-create", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ count, templateId, prefix, provider }),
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
      deletedVMs.add(id);
      clearReconnect(id);
      activeSockets.get(id)?.close();
      activeSockets.delete(id);
      consoleLogs.delete(id);
      await apiFetch(`/api/vms/${id}`, { method: "DELETE" });
      fetchVMs();
      return;
    }

    await apiFetch(`/api/vms/${id}/${action}`, { method: "POST" });
    setTimeout(fetchVMs, 500);
  });

  refreshBtn.onclick = fetchVMs;

  deleteAllBtn.onclick = async () => {
    if (!confirm("Are you sure you want to terminate ALL deployed virtual machines?")) return;
    const res = await apiFetch("/api/vms");
    const data = await res.json();
    const ids = (data.vms || []).map((v) => v.id);
    if (!ids.length) return;

    ids.forEach((id) => { deletedVMs.add(id); clearReconnect(id); });
    activeSockets.forEach((socket) => socket.close());
    activeSockets.clear();
    consoleLogs.clear();
    await apiFetch("/api/vms/bulk-delete", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ ids }),
    });
    fetchVMs();
  };

  fetchVMs();
}