import * as sandbox from "./vm-sandbox.mjs";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { resolve, join } from "node:path";
import { spawn } from "node:child_process";
import { createHash } from "node:crypto";
import * as xcloud from "./xcloud-provider.mjs";

const STATE_FILE = process.env.VM_STATE_FILE || resolve(process.cwd(), "vm-state.json");
const ASSIGNMENTS_FILE = process.env.VM_ASSIGNMENTS_FILE || resolve(process.cwd(), "vm-assignments.json");
const FS_ROOT = process.env.VM_FS_ROOT || resolve(process.cwd(), "data", "vm-fs");
const MAX_ALLOWED_VM_COUNT = Number(process.env.MAX_VM_COUNT || 20);
let lastCloudError = "";

async function loadJSON(file, fallback) {
  try {
    const data = await readFile(file, "utf8");
    return JSON.parse(data);
  } catch {
    return fallback;
  }
}

async function saveJSON(file, value) {
  await writeFile(file, JSON.stringify(value, null, 2), "utf8");
}

async function loadVMs() {
  const vms = await loadJSON(STATE_FILE, []);
  return Array.isArray(vms) ? vms : [];
}

async function saveVMs(vms) {
  await saveJSON(STATE_FILE, vms);
}

async function loadAssignments() {
  const data = await loadJSON(ASSIGNMENTS_FILE, {});
  return data && typeof data === "object" && !Array.isArray(data) ? data : {};
}

async function saveAssignments(assignments) {
  await saveJSON(ASSIGNMENTS_FILE, assignments);
}

function normalizeUserId(userId) {
  const id = String(userId || "").trim().toLowerCase();
  if (!id) throw new Error("A signed-in user is required to use VMs.");
  return id.slice(0, 200);
}

/**
 * Directory/name stem for a user's private workspace.
 *
 * The readable part alone is not enough: two accounts can share a long prefix
 * ("alice@work.example" / "alice@home.example"), and truncating it would put
 * both people in one directory. The digest of the full id keeps them apart.
 */
function workspaceSlug(uid) {
  const raw = String(uid || "");
  const slug = raw.replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 24);
  return `${slug || "user"}-${createHash("sha256").update(raw).digest("hex").slice(0, 8)}`;
}

function withLocalProvider(vm) {
  return { ...vm, provider: vm.provider || "local" };
}

async function syncDockerVM(vm) {
  if (!vm || vm.provider !== "sandbox") return vm;
  try {
    if (!(await sandbox.isDockerAvailable())) return { ...vm, status: vm.status || "Stopped" };
    const info = await sandbox.inspectDockerVM(vm);
    if (!info) return { ...vm, status: "Stopped" };
    return { ...vm, ...info };
  } catch {
    return vm;
  }
}

/* Local VMs are created instantly; the Provisioning status only exists so the
   UI can show progress. It used to flip through a setTimeout() that saved the
   file in the background, so a failed or delayed write left the VM stuck in
   Provisioning forever (and every reader saw the stale status). Deriving the
   status from createdAt makes the transition deterministic and read-only. */
const LOCAL_PROVISION_MS = 3000;

function settleProvisioning(vm) {
  if (vm.provider === "sandbox" || vm.provider === "xcloud") return vm;
  if (vm.status !== "Provisioning") return vm;
  if (Date.now() - Number(vm.createdAt || 0) < LOCAL_PROVISION_MS) return vm;
  return { ...vm, status: "Running" };
}

async function getFleet() {
  const rawLocal = (await loadVMs()).map(settleProvisioning);
  const local = [];
  let changed = false;
  for (const item of rawLocal.map(withLocalProvider)) {
    if (item.provider === "sandbox") {
      const synced = await syncDockerVM(item);
      local.push(synced);
      if (synced.status !== item.status || synced.containerId !== item.containerId || synced.ipAddress !== item.ipAddress) changed = true;
    } else {
      local.push(item);
    }
  }
  if (changed) await saveVMs(local);
  if (!xcloud.isXCloudEnabled()) return { local, cloud: [], all: local };
  try {
    const cloud = await xcloud.listVMs();
    return { local, cloud, all: [...local, ...cloud] };
  } catch (error) {
    const message = String(error.message || error);
    if (message !== lastCloudError) {
      lastCloudError = message;
      console.error("Could not load X-Cloud VMs:", message);
    }
    return { local, cloud: [], all: local };
  }
}

function isRunningState(vm) {
  return /^(running|active|started|online|ready)$/i.test(String(vm?.status || "").trim());
}

let lastReapAt = 0;

/**
 * Removes managed containers that no longer belong to a known user session.
 *
 * With ~40 users churning across 3 XCloud VMs, containers would otherwise
 * pile up on the remote engines and eventually exhaust the per-VM capacity.
 * Runs at most once a minute.
 */
export async function reapOrphanDockerVMs({ force = false } = {}) {
  const now = Date.now();
  if (!force && now - lastReapAt < 60_000) return { removed: 0, skipped: true };
  lastReapAt = now;

  const known = await loadVMs();
  const knownIds = new Set(known.map((vm) => vm.containerId).filter(Boolean));
  const knownNames = new Set(known.map((vm) => vm.containerName).filter(Boolean));

  let removed = 0;
  for (const target of await sandbox.healthyDockerTargets()) {
    const containers = await sandbox.listManagedContainers(target);
    for (const container of containers) {
      if (knownIds.has(container.id) || knownNames.has(container.name)) continue;
      if (await sandbox.removeContainerById(target, container.id)) removed += 1;
    }
  }
  if (removed) console.log(`Reaped ${removed} orphaned sandbox session(s).`);
  return { removed, skipped: false };
}

async function ensureDockerVMForUser(uid) {
  const vms = await loadVMs();
  const safe = workspaceSlug(uid);
  const id = "vm-dkr-" + Math.random().toString(36).substring(2, 9);
  const name = `docker-${safe}-${id.slice(-4)}`;
  const vm = {
    id,
    name,
    templateId: sandbox.getDockerImage(),
    status: "Provisioning",
    ipAddress: "127.0.0.1",
    vncPort: null,
    vncUrl: `/api/vms/${id}/ws`,
    createdAt: Date.now(),
    provider: "sandbox",
    owner: uid,
  };

  // Spread users over the healthy XCloud VMs. The visitor's own host comes
  // first so one person never holds sessions on two machines; everybody else
  // is placed on the emptiest host, so a new visitor does not land on an
  // instance that is already busy. Full or unreachable hosts are skipped, so
  // one failing VM degrades instead of failing the request.
  const targets = await sandbox.placementTargets(uid);
  if (!targets.length) return null;

  const tried = [];
  for (const target of targets) {
    try {
      const info = await sandbox.createDockerVM(vm, target);
      Object.assign(vm, info || {}, {
        status: (info && info.status) || "Running",
        dockerTarget: target.id,
      });
      vms.push(vm);
      await saveVMs(vms);
      return withLocalProvider(vm);
    } catch (error) {
      tried.push(`${target.id}: ${error.message}`);
      console.error(`Sandbox host ${target.id} failed for ${uid}:`, error.message);
    }
  }
  throw new Error(`Could not create your sandbox on any XCloud VM (${tried.join("; ") || "no engine available"}).`);
}

async function ensureFsVMForUser(uid) {
  const vms = await loadVMs();
  const safe = workspaceSlug(uid);
  const id = "vm-fs-" + Math.random().toString(36).substring(2, 9);
  const name = `workspace-${safe}`;
  const fsPath = join(FS_ROOT, safe + "-" + id.slice(-4));
  await mkdir(fsPath, { recursive: true });
  const vm = {
    id,
    name,
    templateId: "local-workspace",
    status: "Running",
    ipAddress: "127.0.0.1",
    vncPort: null,
    vncUrl: `/api/vms/${id}/ws`,
    fsPath,
    createdAt: Date.now(),
    provider: "local-fs",
    owner: uid,
  };
  vms.push(vm);
  await saveVMs(vms);
  return withLocalProvider(vm);
}

async function ensureLocalVMs(count, templateId, prefix, owner) {
  const num = Math.min(Math.max(1, Number(count) || 1), MAX_ALLOWED_VM_COUNT);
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
      owner: owner || null,
    };
    vms.push(vm);
    created.push(vm);
  }

  await saveVMs(vms);

  return created.map(withLocalProvider);
}

async function ensureAssignedVM(userId) {
  const uid = normalizeUserId(userId);
  const assignments = await loadAssignments();
  let record = assignments[uid];
  let { all } = await getFleet();

  if (record && record.vmId) {
    const found = all.find((vm) => vm.id === record.vmId);
    // Never hand one account the machine of another: a stale or copied
    // assignment that names somebody else's VM is replaced with a fresh one.
    if (found && (!found.owner || found.owner === uid)) {
      if (!found.owner && found.provider !== "xcloud") {
        found.owner = uid;
        const stored = await loadVMs();
        const index = stored.findIndex((vm) => vm.id === found.id);
        if (index !== -1) {
          stored[index] = { ...stored[index], owner: uid };
          await saveVMs(stored);
        }
      }
      return { vm: found, assignments, record, created: false };
    }
    if (found) console.warn(`Assigning ${uid} a fresh VM: ${found.id} belongs to another account.`);
  }

  // Each user gets their own dedicated isolated environment (no file overlap):
  // 1) Docker container (strong isolation) - works when host provides Docker access.
  // 2) Per-user workspace directory (own files, commands run in own cwd) - works for 40+ users.
  // 3) Simulated fallback.
  let target = null;
  let targetProvider = null;

  const dockerVm = await ensureDockerVMForUser(uid).catch((e) => {
    console.error("Per-user sandbox unavailable:", e.message);
    return null;
  });
  if (dockerVm) {
    target = dockerVm;
    targetProvider = "sandbox";
  }

  if (!target) {
    try {
      target = await ensureFsVMForUser(uid);
      targetProvider = "local-fs";
    } catch (error) {
      console.error("Could not create per-user workspace:", error.message);
    }
  }

  if (!target) {
    const createdLocal = await ensureLocalVMs(
      1,
      process.env.DEFAULT_TEMPLATE_ID || "ubuntu-22.04-cloud",
      `user-${uid.replace(/[^a-z0-9]+/g, "-").slice(0, 12) || "vm"}-`,
      uid
    );
    target = createdLocal[0];
    targetProvider = "local";
  }

  if (!target) throw new Error("No VM could be assigned to this user.");

  record = {
    vmId: target.id,
    provider: targetProvider || target.provider || "local",
    assignedAt: Date.now(),
  };
  assignments[uid] = record;
  await saveAssignments(assignments);
  return { vm: target, assignments, record, created: true };
}

export async function getVMList(userId) {
  if (!userId) {
    const { all } = await getFleet();
    return all;
  }
  const { vm } = await ensureAssignedVM(userId);
  const { all } = await getFleet();
  const fresh = all.find((item) => item.id === vm.id) || vm;
  return [fresh];
}

export async function getVMForUser(userId, vmId) {
  const uid = normalizeUserId(userId);
  const assignments = await loadAssignments();
  const record = assignments[uid];
  if (!record || record.vmId !== vmId) {
    throw new Error("VM not found.");
  }
  const { all } = await getFleet();
  const vm = all.find((item) => item.id === vmId);
  if (!vm) throw new Error("VM not found.");
  // The owner check is the last line of defence: even a corrupted assignment
  // table cannot grant access to another person's workspace.
  if (vm.owner && vm.owner !== uid) throw new Error("VM not found.");
  return vm;
}

export async function bulkCreateVMs({ count = 1, templateId = process.env.DEFAULT_TEMPLATE_ID || "ubuntu-22.04-cloud", prefix = "lab-vm-", provider = "local", userId } = {}) {
  if (userId) {
    const { vm, created } = await ensureAssignedVM(userId);
    if (created) return [vm];
    const { all } = await getFleet();
    return [all.find((item) => item.id === vm.id) || vm];
  }

  const num = Math.min(Math.max(1, Number(count) || 1), MAX_ALLOWED_VM_COUNT);

  if (provider === "xcloud") {
    if (!xcloud.isXCloudEnabled()) {
      throw new Error("X-Cloud is not configured. Set XCLOUD_API_KEY(S) to deploy cloud VMs.");
    }
    const existing = await xcloud.listVMs();
    if (existing.length + num > MAX_ALLOWED_VM_COUNT) {
      throw new Error(`Exceeds maximum allowed VM limit of ${MAX_ALLOWED_VM_COUNT}. Current active: ${existing.length}`);
    }
    return await xcloud.createVMs({ count: num });
  }

  return await ensureLocalVMs(num, templateId, prefix, null);
}

export async function updateVMStatus(id, status, userId) {
  if (userId) await getVMForUser(userId, id);

  const vms = await loadVMs();
  const local = vms.find((v) => v.id === id);
  if (local) {
    if ((local.provider || "local") === "sandbox") {
      if (!(await sandbox.isDockerAvailable())) throw new Error("The sandbox host is not available.");
      const action = status === "Running" ? "start" : status === "Stopped" ? "stop" : "restart";
      const info = action === "start" ? await sandbox.startDockerVM(local)
        : action === "stop" ? await sandbox.stopDockerVM(local)
        : await sandbox.restartDockerVM(local);
      Object.assign(local, info || {}, { status: (info && info.status) || status });
    } else {
      local.status = status;
    }
    await saveVMs(vms);
    return withLocalProvider(local);
  }

  if (xcloud.isXCloudEnabled()) {
    const action = status === "Running" ? "start" : status === "Stopped" ? "stop" : "restart";
    return await xcloud.vmAction(id, action, status);
  }

  throw new Error("VM not found.");
}

export async function deleteVM(id, userId) {
  let assignments = null;
  if (userId) {
    await getVMForUser(userId, id);
    assignments = await loadAssignments();
  }

  let vms = await loadVMs();
  const local = vms.find((v) => v.id === id);
  if (local) {
    if ((local.provider || "local") === "sandbox" && await sandbox.isDockerAvailable()) {
      await sandbox.removeDockerVM(local).catch(() => {});
    }
    vms = vms.filter((v) => v.id !== id);
    await saveVMs(vms);
  } else if (xcloud.isXCloudEnabled()) {
    await xcloud.deleteVM(id);
  } else {
    throw new Error("VM not found.");
  }

  if (assignments) {
    const uid = normalizeUserId(userId);
    if (assignments[uid] && assignments[uid].vmId === id) {
      delete assignments[uid];
      await saveAssignments(assignments);
    }
  }
  return { success: true, id };
}

export async function bulkDeleteVMs(ids = [], userId) {
  let effectiveIds = Array.isArray(ids) ? ids : [];
  let assignments = null;

  if (userId) {
    const uid = normalizeUserId(userId);
    assignments = await loadAssignments();
    const record = assignments[uid];
    const owned = record && record.vmId ? record.vmId : null;
    effectiveIds = owned && effectiveIds.includes(owned) ? [owned] : (owned ? [owned] : []);
  }

  const idSet = new Set(effectiveIds);
  let vms = await loadVMs();
  const localTargets = vms.filter((v) => idSet.has(v.id));
  const localIds = new Set(localTargets.map((v) => v.id));
  if (localTargets.length) {
    for (const vm of localTargets) {
      if ((vm.provider || "local") === "sandbox" && await sandbox.isDockerAvailable()) {
        await sandbox.removeDockerVM(vm).catch(() => {});
      }
    }
    vms = vms.filter((v) => !localIds.has(v.id));
    await saveVMs(vms);
  }

  let deletedCount = localIds.size;
  const remoteIds = effectiveIds.filter((id) => !localIds.has(id));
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

  if (assignments && userId) {
    const uid = normalizeUserId(userId);
    const record = assignments[uid];
    if (record && idSet.has(record.vmId)) {
      delete assignments[uid];
      await saveAssignments(assignments);
    }
  }

  return { success: true, deletedCount };
}

function runInDir(command, cwd, timeoutMs = 30000) {
  return new Promise((resolve) => {
    const shell = process.platform === "win32" ? "cmd.exe" : "sh";
    const args = process.platform === "win32" ? ["/d", "/s", "/c", String(command || "")] : ["-lc", String(command || "")];
    const child = spawn(shell, args, { cwd, env: process.env, windowsHide: true });
    let out = "";
    let err = "";
    let done = false;
    const timer = setTimeout(() => {
      try { child.kill(); } catch {}
      out += "\n[command timed out]\n";
      finish();
    }, timeoutMs);
    function finish() {
      if (done) return;
      done = true;
      clearTimeout(timer);
      const text = (out + (err ? (out && !out.endsWith("\n") ? "\n" : "") + err : "")).replace(/\r\n/g, "\n");
      resolve(text);
    }
    child.stdout.on("data", (d) => { out += d.toString(); if (out.length > 200000) out = out.slice(-200000); });
    child.stderr.on("data", (d) => { err += d.toString(); if (err.length > 200000) err = err.slice(-200000); });
    child.on("error", (e) => { err += String(e.message || e); finish(); });
    child.on("close", (code) => {
      if (code && !out && !err) out = `(exit ${code})\n`;
      finish();
    });
  });
}

export async function execVMCommand(id, command, userId) {
  let vm;
  if (userId) vm = await getVMForUser(userId, id);
  else {
    const { all } = await getFleet();
    vm = all.find((item) => item.id === id);
  }
  if (!vm) throw new Error("VM not found.");

  if ((vm.provider || "local") === "sandbox") {
    if (!(await sandbox.isDockerAvailable())) throw new Error("The sandbox host is not available.");
    return await sandbox.execDockerCommand(vm, command);
  }
  if ((vm.provider || "local") === "local-fs") {
    const cwd = vm.fsPath || FS_ROOT;
    await mkdir(cwd, { recursive: true });
    return await runInDir(command, cwd);
  }
  return `[Output simulated for ${vm.id}]\n`;
}

const DESKTOP_BOOT_TIMEOUT_MS = 45000;
const DESKTOP_POLL_MS = 2500;

export async function ensureDesktopVM(userId) {
  let target;
  if (userId) {
    const { vm } = await ensureAssignedVM(userId);
    const { all } = await getFleet();
    target = all.find((item) => item.id === vm.id) || vm;
  } else {
    const { all } = await getFleet();
    const candidates = all.filter((vm) => vm.consoleUrl);
    if (!candidates.length) {
      throw new Error("No cloud desktop is attached to this account yet.");
    }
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
    target = candidates[0];
  }

  if (!target) throw new Error("No VM is available for this user.");

  if ((target.provider || "local") === "sandbox") {
    try {
      await updateVMStatus(target.id, "Running", userId);
      const { all } = await getFleet();
      target = all.find((item) => item.id === target.id) || target;
    } catch (error) {
      console.error("Could not start the sandbox for the desktop:", error.message);
    }
  } else if (!isRunningState(target) && (target.provider === "xcloud" || target.consoleUrl)) {
    try {
      await updateVMStatus(target.id, "Running", userId);
    } catch (error) {
      throw new Error(`The cloud desktop could not be started: ${error.message}`);
    }
    const deadline = Date.now() + DESKTOP_BOOT_TIMEOUT_MS;
    while (Date.now() < deadline) {
      await new Promise((resolve) => setTimeout(resolve, DESKTOP_POLL_MS));
      const { all } = await getFleet();
      const found = all.find((vm) => vm.id === target.id);
      if (!found) break;
      target = found;
      if (isRunningState(found)) break;
    }
  }

  return {
    id: target.id,
    name: target.name,
    status: target.status,
    consoleUrl: target.consoleUrl || null,
    connectCode: target.connectCode || null,
    isLinked: Boolean(target.isLinked),
    provider: target.provider || "local",
    running: isRunningState(target),
  };
}
