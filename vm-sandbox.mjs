/* Per-user sandbox client for the XCloud Linux VMs.
 *
 * These VMs cannot run Docker: they are unprivileged containers (CapEff=0)
 * whose cgroup v2 hierarchy cannot be delegated, so the Docker daemon starts
 * but every container create fails. Each VM instead runs a small python agent
 * that provides the same service with bubblewrap, which is already installed.
 *
 * The agent is reached through the VM's own nginx, which the XCloud platform
 * already relays to https://xcloud.inknetworks.site/vm/<connect-code>/. Nothing
 * new is exposed to the internet and the agent port stays on 127.0.0.1.
 *
 * The exported names match the previous Docker client so vm-service.mjs only
 * needs its import path swapped.
 */
import https from "node:https";

const DEFAULT_BASE = "https://xcloud.inknetworks.site";

/** Per-session caps, mirroring the agent defaults. */
const LIMITS = {
  memory: Number(process.env.VM_SANDBOX_MEMORY_BYTES || 768 * 1024 * 1024),
  addressSpace: Number(process.env.VM_SANDBOX_ADDRESS_SPACE_BYTES || 768 * 1024 * 1024),
  processes: Number(process.env.VM_SANDBOX_MAX_PROCESSES || 256),
  cpuSeconds: Number(process.env.VM_SANDBOX_CPU_SECONDS || 600),
  fileSize: Number(process.env.VM_SANDBOX_FILE_SIZE_BYTES || 512 * 1024 * 1024),
  capacity: Number(process.env.VM_SANDBOX_CAPACITY || 14),
};

const TOKEN = String(process.env.VM_SANDBOX_TOKEN || "").trim();

function parseTarget(raw, index) {
  const value = String(raw || "").trim();
  if (!value) return null;
  const id = `vm-${index + 1}`;
  // Accept a bare connect code, a VM url, or a full agent base url.
  let base = value;
  if (!/^https?:\/\//i.test(value)) {
    const code = value.replace(/^\/+/, "");
    base = `${DEFAULT_BASE}/vm/${code}/agent`;
  }
  return { id, base: base.replace(/\/+$/, ""), host: value };
}

/** Every XCloud VM that can host per-user sandboxes. */
export function getDockerTargets() {
  const list = String(process.env.VM_SANDBOX_HOSTS || "")
    .split(",")
    .map((part) => part.trim())
    .filter(Boolean);
  const targets = list.map(parseTarget).filter(Boolean);
  if (!targets.length) {
    // Fall back to the linked XCloud VM the console already uses.
    const code = String(process.env.XCLOUD_CONNECT_CODE || "").trim();
    if (code) targets.push(parseTarget(code, 0));
  }
  return targets;
}

export function getDockerTarget(id) {
  if (!id) return null;
  return getDockerTargets().find((target) => target.id === id) || null;
}

export function getDockerImage() {
  return process.env.VM_SANDBOX_IMAGE || "bubblewrap-sandbox";
}

export function getDockerLimits() {
  return { ...LIMITS };
}

/* -------------------------------------------------------------------------- */

function request(target, method, path, body) {
  return new Promise((resolve, reject) => {
    const url = new URL(target.base + path);
    const payload = body === undefined ? undefined : JSON.stringify(body);
    const headers = { Accept: "application/json" };
    if (TOKEN) headers["X-Tardigrade-Token"] = TOKEN;
    if (payload !== undefined) {
      headers["Content-Type"] = "application/json";
      headers["Content-Length"] = Buffer.byteLength(payload);
    }
    const req = https.request(
      {
        method,
        hostname: url.hostname,
        port: url.port || 443,
        path: url.pathname + url.search,
        headers,
        servername: url.hostname,
        timeout: 120000,
      },
      (res) => {
        const chunks = [];
        res.on("data", (chunk) => chunks.push(chunk));
        res.on("end", () => {
          const text = Buffer.concat(chunks).toString("utf8");
          if (res.statusCode >= 400) {
            let message = text;
            try {
              message = JSON.parse(text).error || message;
            } catch {
              /* keep the raw body */
            }
            return reject(new Error(`Sandbox agent ${method} ${path} ${res.statusCode}: ${message}`));
          }
          if (!text) return resolve(null);
          try {
            resolve(JSON.parse(text));
          } catch {
            resolve(text);
          }
        });
      },
    );
    req.on("timeout", () => req.destroy(new Error("Sandbox agent request timed out")));
    req.on("error", reject);
    if (payload !== undefined) req.write(payload);
    req.end();
  });
}

/* -------------------------------------------------------------------------- */

const healthCache = new Map();
const HEALTH_TTL_MS = 5000;

async function pingTarget(target) {
  const cached = healthCache.get(target.id);
  const now = Date.now();
  if (cached && now - cached.at < HEALTH_TTL_MS) return cached.ok;
  let ok = false;
  try {
    const result = await request(target, "GET", "/health");
    ok = Boolean(result && result.ok);
  } catch {
    ok = false;
  }
  healthCache.set(target.id, { ok, at: now });
  return ok;
}

export async function isDockerAvailable() {
  const targets = getDockerTargets();
  for (const target of targets) {
    if (await pingTarget(target)) return true;
  }
  return false;
}

export async function healthyDockerTargets() {
  const targets = getDockerTargets();
  const results = await Promise.all(targets.map(async (target) => ({ target, ok: await pingTarget(target) })));
  return results.filter((entry) => entry.ok).map((entry) => entry.target);
}

async function countSessions(target) {
  try {
    const result = await request(target, "GET", "/sessions");
    return Array.isArray(result?.sessions) ? result.sessions.length : 0;
  } catch {
    return Number.MAX_SAFE_INTEGER;
  }
}

/**
 * Places a new user sandbox on the least loaded VM.
 *
 * A VM that is at capacity or unreachable is skipped, so one failing XCloud VM
 * degrades the service instead of failing the request, and ties break evenly
 * so 40 visitors spread across the 3 VMs.
 */
/** Sessions currently open on a host (empty when it cannot be reached). */
export async function listSessions(target) {
  try {
    const result = await request(target, "GET", "/sessions");
    return Array.isArray(result?.sessions) ? result.sessions : [];
  } catch {
    return [];
  }
}

/**
 * Host order for a new session.
 *
 * The visitor's own host comes first, so one person never ends up with two
 * homes on two machines. Everyone else is ordered by load (fewest sessions
 * first, random tie-break), so new visitors land on the emptiest host instead
 * of all stacking on the first one. Full hosts are kept last, as a last
 * resort, rather than being dropped entirely.
 */
export function orderPlacementTargets(healthy, sessions = {}, { owner = "", capacity = LIMITS.capacity } = {}) {
  const mine = [];
  const spare = [];
  const full = [];
  for (const target of healthy) {
    const open = Array.isArray(sessions[target.id]) ? sessions[target.id] : [];
    if (owner && open.some((session) => session && session.userKey === owner)) mine.push(target);
    else if (open.length < capacity) spare.push({ target, count: open.length });
    else full.push(target);
  }
  spare.sort((a, b) => a.count - b.count || Math.random() - 0.5);
  return [...mine, ...spare.map((entry) => entry.target), ...full];
}

/** Healthy hosts in placement order for this visitor. */
export async function placementTargets(owner = "") {
  const healthy = await healthyDockerTargets();
  if (!healthy.length) return [];
  const sessions = {};
  await Promise.all(
    healthy.map(async (target) => {
      sessions[target.id] = await listSessions(target);
    }),
  );
  return orderPlacementTargets(healthy, sessions, { owner });
}

export async function selectDockerTarget(excludeIds = []) {
  const healthy = await healthyDockerTargets();
  if (!healthy.length) return null;
  const counts = await Promise.all(
    healthy.map(async (target) => ({ target, count: await countSessions(target) })),
  );
  const eligible = counts.filter(
    (entry) => entry.count < LIMITS.capacity && !excludeIds.includes(entry.target.id),
  );
  if (!eligible.length) return null;
  const minimum = Math.min(...eligible.map((entry) => entry.count));
  const tied = eligible.filter((entry) => entry.count === minimum);
  return tied[Math.floor(Math.random() * tied.length)].target;
}

/* -------------------------------------------------------------------------- */

/** Creates the per-user Unix account, home directory and sandbox. */
export async function createDockerVM(vm, target) {
  const engine = target || getDockerTarget(vm.dockerTarget) || (await selectDockerTarget());
  if (!engine) throw new Error("No sandbox host is available for user containers.");
  const owner = String(vm.owner || "anonymous");
  const result = await request(engine, "POST", "/sessions", { user: owner });
  const session = result && result.session;
  if (!session || !session.id) throw new Error("The sandbox host did not return a session.");
  return {
    containerId: session.id,
    containerName: session.user,
    status: "Running",
    ipAddress: "127.0.0.1",
    dockerTarget: engine.id,
    sandboxHome: session.home,
  };
}

export async function inspectDockerVM(vm, target) {
  const engine = target || getDockerTarget(vm.dockerTarget) || (await selectDockerTarget());
  if (!engine) return null;
  try {
    const result = await request(engine, "GET", "/sessions");
    const sessions = Array.isArray(result?.sessions) ? result.sessions : [];
    const found = sessions.find((session) => session.id === vm.containerId);
    if (!found) return null;
    return {
      containerId: found.id,
      containerName: found.user,
      status: "Running",
      ipAddress: "127.0.0.1",
      dockerTarget: engine.id,
      sandboxHome: found.home,
    };
  } catch {
    return null;
  }
}

export async function startDockerVM(vm, target) {
  const info = await inspectDockerVM(vm, target);
  return info || { status: "Running" };
}

export async function stopDockerVM(vm, target) {
  // A sandbox is torn down and recreated on demand, so stopping is a no-op.
  return { status: "Stopped" };
}

export async function restartDockerVM(vm, target) {
  const engine = target || getDockerTarget(vm.dockerTarget);
  if (!engine) throw new Error("The sandbox host for this session is not configured.");
  await removeDockerVM(vm, engine);
  return createDockerVM(vm, engine);
}

export async function removeDockerVM(vm, target) {
  const engine = target || getDockerTarget(vm.dockerTarget);
  if (!engine || !vm.containerId) return { success: true };
  try {
    await request(engine, "DELETE", `/sessions/${encodeURIComponent(vm.containerId)}`);
  } catch {
    /* already removed */
  }
  return { success: true };
}

/** Runs a command inside the user's sandbox and returns its output. */
export async function execDockerCommand(vm, command, { timeoutMs = 30000 } = {}) {
  const engine = getDockerTarget(vm.dockerTarget) || (await selectDockerTarget());
  if (!engine) throw new Error("The sandbox host for this session is not configured.");
  const result = await request(engine, "POST", "/exec", {
    id: vm.containerId,
    command: String(command || ""),
  });
  const stdout = String(result?.stdout || "");
  const stderr = String(result?.stderr || "");
  return stdout + (stderr && !stdout.endsWith(stderr) ? stderr : "");
}

/** Opens an interactive PTY session and streams the bytes back. */
export async function streamShell(vm, command, onData) {
  const engine = getDockerTarget(vm.dockerTarget);
  if (!engine) throw new Error("The sandbox host for this session is not configured.");
  const url = new URL(engine.base + "/shell");
  return new Promise((resolve, reject) => {
    const payload = JSON.stringify({ id: vm.containerId, command: String(command || "") });
    const headers = {
      "Content-Type": "application/json",
      "Content-Length": Buffer.byteLength(payload),
    };
    if (TOKEN) headers["X-Tardigrade-Token"] = TOKEN;
    const req = https.request(
      {
        method: "POST",
        hostname: url.hostname,
        port: url.port || 443,
        path: url.pathname,
        headers,
        servername: url.hostname,
      },
      (res) => {
        res.on("data", (chunk) => onData(chunk));
        res.on("end", () => resolve(true));
        res.on("error", reject);
      },
    );
    req.on("error", reject);
    req.write(payload);
    req.end();
  });
}

/** Every sandbox on a host, regardless of state. */
export async function listManagedContainers(target) {
  const engine = target || (await healthyDockerTargets())[0];
  if (!engine) return [];
  try {
    const result = await request(engine, "GET", "/sessions");
    const sessions = Array.isArray(result?.sessions) ? result.sessions : [];
    return sessions.map((session) => ({
      id: session.id,
      name: session.user,
      state: "running",
      labels: { "tardigrade.managed": "true", "tardigrade.owner": session.userKey || "" },
      target: engine.id,
    }));
  } catch {
    return [];
  }
}

export async function removeContainerById(target, containerId) {
  const engine = target || getDockerTarget(target);
  if (!engine || !containerId) return false;
  try {
    await request(engine, "DELETE", `/sessions/${encodeURIComponent(containerId)}`);
    return true;
  } catch {
    return false;
  }
}
