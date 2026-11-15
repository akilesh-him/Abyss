import { readFile, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import * as xcloud from "./xcloud-provider.mjs";

const STATE_FILE = process.env.VM_STATE_FILE || resolve(process.cwd(), "vm-state.json");
const MAX_ALLOWED_VM_COUNT = Number(process.env.MAX_VM_COUNT || 20);

async function loadVMs() {
  try {
    const data = await readFile(STATE_FILE, "utf8");
    return JSON.parse(data);
  } catch {
    return [];
  }
}

async function saveVMs(vms) {
  await writeFile(STATE_FILE, JSON.stringify(vms, null, 2), "utf8");
}

function withLocalProvider(vm) {
  return { ...vm, provider: "local" };
}

export async function getVMList() {
  const local = (await loadVMs()).map(withLocalProvider);
  if (!xcloud.isXCloudEnabled()) return local;
  try {
    const cloud = await xcloud.listVMs();
    return [...local, ...cloud];
  } catch (error) {
    console.error("Could not load X-Cloud VMs:", error.message);
    return local;
  }
}

export async function bulkCreateVMs({ count = 1, templateId = process.env.DEFAULT_TEMPLATE_ID || "ubuntu-22.04-cloud", prefix = "lab-vm-", provider = "local" }) {
  const num = Math.min(Math.max(1, Number(count) || 1), MAX_ALLOWED_VM_COUNT);

  if (provider === "xcloud") {
    if (!xcloud.isXCloudEnabled()) {
      throw new Error("X-Cloud is not configured. Set XCLOUD_API_KEY to deploy cloud VMs.");
    }
    const existing = await xcloud.listVMs();
    if (existing.length + num > MAX_ALLOWED_VM_COUNT) {
      throw new Error(`Exceeds maximum allowed VM limit of ${MAX_ALLOWED_VM_COUNT}. Current active: ${existing.length}`);
    }
    // X-Cloud API does not accept template/name; VMs are provisioned with provider defaults.
    return await xcloud.createVMs({ count: num });
  }

  const vms = await loadVMs();

  if (vms.length + num > MAX_ALLOWED_VM_COUNT) {
    throw new Error(`Exceeds maximum allowed local VM limit of ${MAX_ALLOWED_VM_COUNT}. Current active: ${vms.length}`);
  }

  const created = [];
  const start = vms.length;
  const basePort = (Number(process.env.DEFAULT_VNC_BASE_PORT) || 5900) + start;
  const usedPorts = new Set(vms.map((item) => item.vncPort));
  const usedIps = new Set(vms.map((item) => item.ipAddress));

  for (let i = 0; i < num; i++) {
    const id = "vm-" + Math.random().toString(36).substring(2, 9);
    const name = `${prefix}${start + i + 1}`;
    let vncPort = basePort + i;
    while (usedPorts.has(vncPort)) vncPort += 1;
    usedPorts.add(vncPort);
    let host = 100 + start + i;
    while (usedIps.has(`10.0.0.${host}`)) host += 1;
    const ipAddress = `10.0.0.${host}`;
    usedIps.add(ipAddress);
    const vm = {
      id,
      name,
      templateId,
      status: "Provisioning",
      ipAddress,
      vncPort,
      vncUrl: `/api/vms/${id}/ws`,
      createdAt: Date.now(),
      provider: "local",
    };
    vms.push(vm);
    created.push(vm);
  }

  await saveVMs(vms);

  // Simulate asynchronous provisioning transition to Running
  setTimeout(async () => {
    const current = await loadVMs();
    let changed = false;
    current.forEach((item) => {
      if (created.some((c) => c.id === item.id) && item.status === "Provisioning") {
        item.status = "Running";
        changed = true;
      }
    });
    if (changed) await saveVMs(current);
  }, 3000);

  return created.map(withLocalProvider);
}

export async function updateVMStatus(id, status) {
  const vms = await loadVMs();
  const local = vms.find((v) => v.id === id);
  if (local) {
    local.status = status;
    await saveVMs(vms);
    return withLocalProvider(local);
  }

  if (xcloud.isXCloudEnabled()) {
    const action = status === "Running" ? "start" : status === "Stopped" ? "stop" : "restart";
    return await xcloud.vmAction(id, action, status);
  }

  throw new Error("VM not found.");
}

export async function deleteVM(id) {
  let vms = await loadVMs();
  if (vms.some((v) => v.id === id)) {
    vms = vms.filter((v) => v.id !== id);
    await saveVMs(vms);
    return { success: true, id };
  }

  if (xcloud.isXCloudEnabled()) {
    return await xcloud.deleteVM(id);
  }

  throw new Error("VM not found.");
}

export async function bulkDeleteVMs(ids = []) {
  const idSet = new Set(ids);
  let vms = await loadVMs();
  const localIds = new Set(vms.filter((v) => idSet.has(v.id)).map((v) => v.id));
  if (localIds.size) {
    vms = vms.filter((v) => !localIds.has(v.id));
    await saveVMs(vms);
  }

  let deletedCount = localIds.size;
  const remoteIds = ids.filter((id) => !localIds.has(id));
  if (remoteIds.length && xcloud.isXCloudEnabled()) {
    for (const id of remoteIds) {
      try {
        await xcloud.deleteVM(id);
        deletedCount += 1;
      } catch {
        /* The VM is already gone remotely or unknown. */
      }
    }
  } else {
    deletedCount += remoteIds.length;
  }
  return { success: true, deletedCount };
}

const DESKTOP_BOOT_TIMEOUT_MS = 45000;
const DESKTOP_POLL_MS = 2500;

/** The provider reports the lifecycle state as a human label ("Running"). */
function isRunningState(vm) {
  return /^(running|active|started|online|ready)$/i.test(String(vm?.status || "").trim());
}

/**
 * Returns the VM whose desktop visitors should see, booting it first when the
 * platform has stopped it (the free tier auto-stops after a few idle minutes).
 *
 * The caller receives the platform console URL, which is served over TLS and
 * streams the guest desktop over a WebSocket. The raw VNC port stays bound to
 * the loopback interface on the VM and is never exposed to the browser.
 */
export async function ensureDesktopVM() {
  const vms = await getVMList();
  const candidates = vms.filter((vm) => vm.consoleUrl);
  if (!candidates.length) {
    throw new Error("No cloud desktop is attached to this account yet.");
  }

  // An explicit pin wins, then a VM the owner deliberately linked, then a
  // running one. Without this the account can end up serving a stray VM.
  const pinned = String(process.env.DESKTOP_VM_ID || process.env.DESKTOP_CONNECT_CODE || "").trim();
  const pick = (vm) => {
    if (!pinned) return 0;
    const code = String(vm.connectCode || "");
    return vm.id === pinned || code === pinned ? 3 : 0;
  };
  candidates.sort((a, b) => {
    const byPin = pick(b) - pick(a);
    if (byPin) return byPin;
    const byLinked = Number(Boolean(b.isLinked)) - Number(Boolean(a.isLinked));
    if (byLinked) return byLinked;
    return Number(isRunningState(b)) - Number(isRunningState(a));
  });

  let target = candidates[0];

  if (!isRunningState(target)) {
    try {
      await updateVMStatus(target.id, "Running");
    } catch (error) {
      throw new Error(`The cloud desktop could not be started: ${error.message}`);
    }
    const deadline = Date.now() + DESKTOP_BOOT_TIMEOUT_MS;
    while (Date.now() < deadline) {
      await new Promise((resolve) => setTimeout(resolve, DESKTOP_POLL_MS));
      const fresh = await getVMList();
      const found = fresh.find((vm) => vm.id === target.id);
      if (!found) break;
      target = found;
      if (isRunningState(found)) break;
    }
  }

  return {
    id: target.id,
    name: target.name,
    status: target.status,
    consoleUrl: target.consoleUrl,
    connectCode: target.connectCode,
    isLinked: Boolean(target.isLinked),
    running: isRunningState(target),
  };
}
