/* Docker Engine client and multi-VM container scheduler.
 *
 * The app never needs a local Docker daemon. Containers are created on remote
 * XCloud VMs that expose the Docker Engine API, and this module:
 *
 *   - speaks the Docker Engine API over TLS (https://, mutual TLS),
 *     plain TCP (tcp://), a local unix socket (unix://), a Windows named pipe
 *     (npipe://), or an SSH tunnel (ssh://),
 *   - keeps one target per XCloud VM and balances user containers across them,
 *   - creates every user container with hard isolation, dropped capabilities
 *     and explicit CPU / memory / PID caps.
 *
 * Security rules enforced here for every managed container:
 *   - never privileged,
 *   - never mounts the Docker socket or any host path unless explicitly asked,
 *   - all Linux capabilities dropped, no-new-privileges set,
 *   - read-only root filesystem, writable home comes from a per-user volume,
 *   - CPU, memory and PID limits are always set.
 */
import http from "node:http";
import https from "node:https";
import fs from "node:fs";
import path from "node:path";
import { spawn } from "node:child_process";
import net from "node:net";

const API_VERSION = "/v1.43";

const DEFAULT_IMAGE = process.env.VM_DOCKER_IMAGE || "debian:bookworm-slim";
const LOCAL_SOCKET =
  process.env.DOCKER_SOCKET || (process.platform === "win32" ? "//./pipe/docker_engine" : "/var/run/docker.sock");

/** Per-container resource caps (override per deployment through the environment). */
/**
 * Parses a Docker-style size string ("512m", "2g", "768mb") into bytes.
 * Docker treats the short suffixes as binary multiples, so "512m" is 512 MiB.
 */
function bytesFromEnv(name, fallback) {
  const raw = String(process.env[name] || "").trim();
  if (!raw) return fallback;
  const match = /^(\d+(?:\.\d+)?)\s*(b|k|kb|kib|m|mb|mib|g|gb|gib)?$/i.exec(raw);
  if (!match) return fallback;
  const value = Number(match[1]);
  if (!Number.isFinite(value)) return fallback;
  const unit = (match[2] || "b").toLowerCase();
  const scale = {
    b: 1,
    k: 1024,
    kb: 1024,
    kib: 1024,
    m: 1024 ** 2,
    mb: 1024 ** 2,
    mib: 1024 ** 2,
    g: 1024 ** 3,
    gb: 1024 ** 3,
    gib: 1024 ** 3,
  }[unit];
  return Math.round(value * scale);
}

const LIMITS = {
  memory: bytesFromEnv("VM_DOCKER_MEMORY", 768 * 1024 * 1024),
  memorySwap: bytesFromEnv("VM_DOCKER_MEMORY_SWAP", bytesFromEnv("VM_DOCKER_MEMORY", 768 * 1024 * 1024)),
  nanoCpus: Number(process.env.VM_DOCKER_NANO_CPUS || 1_000_000_000),
  pidsLimit: Number(process.env.VM_DOCKER_PIDS_LIMIT || 256),
  capacity: Number(process.env.VM_DOCKER_CAPACITY || 14),
};

/** Where per-user home directories live on the VM (optional). */
const USER_ROOT = String(process.env.VM_DOCKER_USER_ROOT || "").trim();
const HOME_DIR = process.env.VM_DOCKER_HOME_DIR || "/home/tardigrade";
const TLS_DIR = String(process.env.VM_DOCKER_TLS_DIR || "").trim();

/* --------------------------------------------------------------------------
 * Target registry
 * -------------------------------------------------------------------------- */

let tlsMaterial = null;

function loadTlsMaterial() {
  if (!TLS_DIR) return null;
  if (tlsMaterial !== null) return tlsMaterial;
  try {
    const read = (name) => {
      const file = path.join(TLS_DIR, name);
      return fs.existsSync(file) ? fs.readFileSync(file) : undefined;
    };
    const ca = read("ca.pem");
    const cert = read("cert.pem");
    const key = read("key.pem");
    tlsMaterial = ca || cert || key ? { ca, cert, key } : null;
  } catch {
    tlsMaterial = null;
  }
  return tlsMaterial;
}

/** SSH tunnels we opened, keyed by target id, so they can be reused and closed. */
const tunnels = new Map();

function parseTarget(raw, index) {
  const value = String(raw || "").trim();
  if (!value) return null;
  const id = `docker-${index + 1}`;

  if (/^unix:\/\//i.test(value)) {
    const socket = decodeURIComponent(new URL(value).pathname || value.replace(/^unix:\/\//i, ""));
    return { id, kind: "unix", host: value, socket };
  }
  if (/^npipe:\/\//i.test(value)) {
    return { id, kind: "npipe", host: value, socket: value.replace(/^npipe:\/\//i, "") };
  }
  if (/^ssh:\/\//i.test(value)) {
    const url = new URL(value);
    const username = decodeURIComponent(url.username || "root");
    const hostname = url.hostname;
    const port = Number(url.port || 22);
    return { id, kind: "ssh", host: value, username, hostname, port };
  }
  if (/^tcp:\/\//i.test(value) || /^http:\/\//i.test(value)) {
    const url = new URL(value);
    return { id, kind: "tcp", host: value, hostname: url.hostname, port: Number(url.port || 2375) };
  }
  if (/^https:\/\//i.test(value)) {
    const url = new URL(value);
    return {
      id,
      kind: "tls",
      host: value,
      hostname: url.hostname,
      port: Number(url.port || 2376),
      tls: loadTlsMaterial(),
    };
  }
  return null;
}

/**
 * The list of Docker Engines this app may use.
 *
 * VM_DOCKER_HOSTS is a comma-separated list of endpoints, one per XCloud VM.
 * The legacy DOCKER_HOST / DOCKER_SOCKET pair is still honoured so a single
 * local daemon keeps working.
 */
export function getDockerTargets() {
  const list = String(process.env.VM_DOCKER_HOSTS || "")
    .split(",")
    .map((part) => part.trim())
    .filter(Boolean);

  const targets = list.map(parseTarget).filter(Boolean);

  if (!targets.length) {
    const legacy = String(process.env.DOCKER_HOST || "").trim();
    if (legacy) {
      const target = parseTarget(legacy, 0);
      if (target) targets.push(target);
    } else if (process.platform === "win32") {
      targets.push({ id: "docker-local", kind: "npipe", host: "npipe://" + LOCAL_SOCKET, socket: LOCAL_SOCKET });
    } else {
      targets.push({ id: "docker-local", kind: "unix", host: "unix://" + LOCAL_SOCKET, socket: LOCAL_SOCKET });
    }
  }
  return targets;
}

export function getDockerImage() {
  return DEFAULT_IMAGE;
}

export function getDockerLimits() {
  return { ...LIMITS };
}

/* --------------------------------------------------------------------------
 * SSH tunnels
 * -------------------------------------------------------------------------- */

function freePort() {
  return new Promise((resolve, reject) => {
    const server = net.createServer();
    server.unref();
    server.on("error", reject);
    server.listen(0, "127.0.0.1", () => {
      const { port } = server.address();
      server.close(() => resolve(port));
    });
  });
}

async function ensureTunnel(target) {
  const existing = tunnels.get(target.id);
  if (existing && existing.child.exitCode === null) return existing.port;

  const port = await freePort();
  const args = [
    "-N",
    "-L",
    `127.0.0.1:${port}:127.0.0.1:2375`,
    "-p",
    String(target.port),
    "-o",
    "ExitOnForwardFailure=yes",
    "-o",
    "ServerAliveInterval=30",
    "-o",
    "StrictHostKeyChecking=accept-new",
  ];
  if (process.env.VM_DOCKER_SSH_KEY) args.splice(-1, 0, "-i", process.env.VM_DOCKER_SSH_KEY);
  args.push(`${target.username}@${target.hostname}`);

  const child = spawn("ssh", args, { stdio: "ignore", windowsHide: true });
  child.on("error", () => {});
  tunnels.set(target.id, { child, port });

  // Give the tunnel a moment to come up before the first request.
  await new Promise((resolve) => setTimeout(resolve, 600));
  return port;
}

/* --------------------------------------------------------------------------
 * HTTP plumbing
 * -------------------------------------------------------------------------- */

function requestOptions(target, method, apiPath, headers, body) {
  const opts = { method, path: API_VERSION + apiPath, headers };
  if (body !== undefined) {
    const payload = JSON.stringify(body);
    headers["Content-Type"] = "application/json";
    headers["Content-Length"] = Buffer.byteLength(payload);
    opts.payload = payload;
  }

  if (target.kind === "tls") {
    opts.protocol = "https:";
    opts.hostname = target.hostname;
    opts.port = target.port;
    opts.servername = target.hostname;
    if (target.tls) {
      if (target.tls.ca) opts.ca = target.tls.ca;
      if (target.tls.cert) opts.cert = target.tls.cert;
      if (target.tls.key) opts.key = target.tls.key;
    }
    return opts;
  }

  if (target.kind === "tcp" || target.kind === "ssh") {
    opts.hostname = target.hostname || "127.0.0.1";
    opts.port = target.port || 2375;
    return opts;
  }

  opts.socketPath = target.socket;
  return opts;
}

function perform(target, opts, { expectJson = true } = {}) {
  const transport = opts.protocol === "https:" ? https : http;
  return new Promise((resolve, reject) => {
    const req = transport.request(opts, (res) => {
      const chunks = [];
      res.on("data", (chunk) => chunks.push(chunk));
      res.on("end", () => {
        const buffer = Buffer.concat(chunks);
        const text = buffer.toString("utf8");
        if (res.statusCode >= 400) {
          let message = text;
          try {
            message = JSON.parse(text).message || message;
          } catch {
            /* keep the raw text */
          }
          return reject(new Error(`Docker ${opts.method} ${opts.path} ${res.statusCode}: ${message}`));
        }
        if (!expectJson) return resolve(buffer);
        if (!text) return resolve(null);
        try {
          resolve(JSON.parse(text));
        } catch {
          resolve(text);
        }
      });
    });
    req.on("error", reject);
    if (opts.payload) req.write(opts.payload);
    req.end();
  });
}

async function requestDocker(target, method, apiPath, body, options = {}) {
  if (target.kind === "ssh") {
    const port = await ensureTunnel(target);
    const opts = requestOptions({ ...target, kind: "tcp", hostname: "127.0.0.1", port }, method, apiPath, { Host: "docker" }, body);
    return perform(target, opts, options);
  }
  const opts = requestOptions(target, method, apiPath, { Host: "docker" }, body);
  return perform(target, opts, options);
}

/* --------------------------------------------------------------------------
 * Availability and scheduling
 * -------------------------------------------------------------------------- */

/** Short-lived per-target health cache. */
const health = new Map();
const HEALTH_TTL_MS = 5000;

async function pingTarget(target) {
  const cached = health.get(target.id);
  const now = Date.now();
  if (cached && now - cached.at < HEALTH_TTL_MS) return cached.ok;
  let ok = false;
  try {
    await requestDocker(target, "GET", "/_ping", undefined, { expectJson: false });
    ok = true;
  } catch {
    ok = false;
  }
  health.set(target.id, { ok, at: now });
  return ok;
}

/** True when at least one configured Docker Engine answers. */
export async function isDockerAvailable() {
  const targets = getDockerTargets();
  for (const target of targets) {
    if (await pingTarget(target)) return true;
  }
  return false;
}

/** Every target that currently answers, in configuration order. */
export async function healthyDockerTargets() {
  const targets = getDockerTargets();
  const results = await Promise.all(targets.map(async (target) => ({ target, ok: await pingTarget(target) })));
  return results.filter((entry) => entry.ok).map((entry) => entry.target);
}

/** Number of managed containers on a target. */
async function countManagedContainers(target) {
  try {
    const raw = await requestDocker(target, "GET", "/containers/json?all=1&filters=%7B%22label%22%3A%5B%22tardigrade.managed%3Dtrue%22%5D%7D");
    return Array.isArray(raw) ? raw.length : 0;
  } catch {
    return Number.MAX_SAFE_INTEGER;
  }
}

/**
 * Picks the target for a new user container.
 *
 * The least-loaded healthy XCloud VM wins, ties break round-robin so the load
 * spreads evenly, and a VM that is at capacity or unreachable is skipped so a
 * single failing VM degrades gracefully instead of failing the request.
 */
export async function selectDockerTarget(excludeIds = []) {
  const healthy = await healthyDockerTargets();
  if (!healthy.length) return null;

  const counts = await Promise.all(
    healthy.map(async (target) => ({ target, count: await countManagedContainers(target) })),
  );

  const eligible = counts.filter(
    (entry) => entry.count < LIMITS.capacity && !excludeIds.includes(entry.target.id),
  );
  if (!eligible.length) return null;

  const minimum = Math.min(...eligible.map((entry) => entry.count));
  const tied = eligible.filter((entry) => entry.count === minimum);
  return tied[Math.floor(Math.random() * tied.length)].target;
}

/** Look up a target by the id stored on a VM record. */
export function getDockerTarget(id) {
  if (!id) return null;
  return getDockerTargets().find((target) => target.id === id) || null;
}

/** Every managed container on a target, regardless of state. */
export async function listManagedContainers(target) {
  const engine = target || (await healthyDockerTargets())[0];
  if (!engine) return [];
  const filters = encodeURIComponent(JSON.stringify({ label: ["tardigrade.managed=true"] }));
  try {
    const raw = await requestDocker(engine, "GET", `/containers/json?all=1&filters=${filters}`);
    if (!Array.isArray(raw)) return [];
    return raw.map((item) => ({
      id: item.Id,
      name: String(item.Names || [""])[0].replace(/^\//, ""),
      state: String(item.State || ""),
      labels: item.Labels || {},
      target: engine.id,
    }));
  } catch {
    return [];
  }
}

/** Removes a container by id on a specific target. */
export async function removeContainerById(target, containerId) {
  const engine = target || getDockerTarget(target);
  if (!engine || !containerId) return false;
  try {
    await requestDocker(engine, "DELETE", `/containers/${encodeURIComponent(containerId)}?force=true&v=1`, undefined, {
      expectJson: false,
    });
    return true;
  } catch {
    return false;
  }
}

/* --------------------------------------------------------------------------
 * Container lifecycle
 * -------------------------------------------------------------------------- */

function containerName(vmId) {
  return "tardigrade-" + String(vmId).replace(/[^a-zA-Z0-9_.-]/g, "-");
}

function userVolumeName(vm) {
  const owner = String(vm.owner || "anonymous").replace(/[^a-zA-Z0-9_.-]/g, "-").slice(0, 48);
  return `tardigrade-user-${owner}-${String(vm.id).replace(/[^a-zA-Z0-9_.-]/g, "-").slice(-8)}`;
}

/**
 * Builds the HostConfig for a user container.
 *
 * Isolation is enforced by construction: a dedicated per-user volume (or a
 * per-user host directory), no host paths, no Docker socket, every capability
 * dropped, a read-only root filesystem, and hard CPU / memory / PID caps so
 * one user cannot starve the other users sharing the same VM.
 */
function buildHostConfig(vm) {
  const volume = userVolumeName(vm);
  const mounts = [];
  const binds = [];

  if (USER_ROOT) {
    // Host directory dedicated to this user. Docker creates it if missing, so
    // no host access is needed over the remote API.
    binds.push(`${USER_ROOT.replace(/\/+$/, "")}/${volume}:${HOME_DIR}`);
  } else {
    mounts.push({ Type: "volume", Name: volume, Destination: HOME_DIR });
  }

  return {
    // Hard caps. ~14 users share one XCloud VM, so each container is limited
    // to a fraction of it.
    Memory: LIMITS.memory,
    MemorySwap: LIMITS.memorySwap,
    NanoCpus: LIMITS.nanoCpus,
    PidsLimit: LIMITS.pidsLimit,

    // Never privileged, never the host Docker socket.
    Privileged: false,
    CapDrop: ["ALL"],
    CapAdd: [],
    SecurityOpt: ["no-new-privileges:true"],
    ReadonlyRootfs: true,

    // Per-user writable storage only.
    Mounts: mounts,
    Binds: binds,
    Tmpfs: { "/tmp": "size=64m,mode=1777,noexec,nosuid,nodev" },

    NetworkMode: "bridge",
    Init: true,
    RestartPolicy: { Name: "no" },
    AutoRemove: false,
    OomKillDisable: false,
    ShmSize: 64 * 1024 * 1024,
  };
}

export async function createDockerVM(vm, target) {
  const engine = target || getDockerTarget(vm.dockerTarget) || (await selectDockerTarget());
  if (!engine) throw new Error("No Docker engine is available for user containers.");

  const name = containerName(vm.id);
  const image = vm.templateId && vm.templateId.includes(":") ? vm.templateId : DEFAULT_IMAGE;
  const [repo, tag = "latest"] = image.split(":");

  try {
    await requestDocker(engine, "POST", `/images/create?fromImage=${encodeURIComponent(repo)}&tag=${encodeURIComponent(tag)}`, undefined, {
      expectJson: false,
    });
  } catch {
    /* the image may already be present */
  }

  const body = {
    Image: image,
    Cmd: ["sh", "-lc", "while true; do sleep 3600; done"],
    Hostname: String(vm.name || vm.id).slice(0, 63),
    Tty: false,
    OpenStdin: false,
    WorkingDir: HOME_DIR,
    Labels: {
      "tardigrade.managed": "true",
      "tardigrade.vmId": String(vm.id),
      "tardigrade.owner": String(vm.owner || ""),
      "tardigrade.dockerTarget": engine.id,
    },
    HostConfig: buildHostConfig(vm),
  };

  let created;
  try {
    created = await requestDocker(engine, "POST", `/containers/create?name=${encodeURIComponent(name)}`, body);
  } catch (error) {
    if (!/Conflict/i.test(String(error.message))) throw error;
    const existing = await inspectDockerVM(vm, engine);
    if (existing) return { ...existing, dockerTarget: engine.id };
    throw error;
  }

  try {
    await requestDocker(engine, "POST", `/containers/${encodeURIComponent(created.Id)}/start`, undefined, { expectJson: false });
  } catch (error) {
    if (!/already started|304/i.test(String(error.message))) throw error;
  }

  const info = (await inspectDockerVM({ ...vm, containerId: created.Id }, engine)) || {
    containerId: created.Id,
    containerName: name,
    status: "Running",
    ipAddress: "127.0.0.1",
  };
  return { ...info, dockerTarget: engine.id };
}

export async function inspectDockerVM(vm, target) {
  const engine = target || getDockerTarget(vm.dockerTarget) || (await selectDockerTarget());
  if (!engine) return null;
  const ref = vm.containerId || containerName(vm.id);
  try {
    const info = await requestDocker(engine, "GET", `/containers/${encodeURIComponent(ref)}/json`);
    const running = !!(info.State && info.State.Running);
    const restarting = !!(info.State && info.State.Restarting);
    return {
      containerId: info.Id,
      containerName: String(info.Name || "").replace(/^\//, ""),
      status: running ? "Running" : restarting ? "Restarting" : "Stopped",
      ipAddress:
        (info.NetworkSettings &&
          (info.NetworkSettings.IPAddress || Object.values(info.NetworkSettings.Networks || {})[0]?.IPAddress)) ||
        "127.0.0.1",
      dockerTarget: engine.id,
    };
  } catch {
    return null;
  }
}

export async function startDockerVM(vm, target) {
  const engine = target || getDockerTarget(vm.dockerTarget);
  if (!engine) throw new Error("The Docker engine for this container is not configured.");
  const ref = vm.containerId || containerName(vm.id);
  try {
    await requestDocker(engine, "POST", `/containers/${encodeURIComponent(ref)}/start`, undefined, { expectJson: false });
  } catch (error) {
    if (!/already started|304/i.test(String(error.message))) throw error;
  }
  return (await inspectDockerVM(vm, engine)) || { status: "Running" };
}

export async function stopDockerVM(vm, target) {
  const engine = target || getDockerTarget(vm.dockerTarget);
  if (!engine) throw new Error("The Docker engine for this container is not configured.");
  const ref = vm.containerId || containerName(vm.id);
  try {
    await requestDocker(engine, "POST", `/containers/${encodeURIComponent(ref)}/stop?t=5`, undefined, { expectJson: false });
  } catch (error) {
    if (!/not running|304/i.test(String(error.message))) throw error;
  }
  return (await inspectDockerVM(vm, engine)) || { status: "Stopped" };
}

export async function restartDockerVM(vm, target) {
  const engine = target || getDockerTarget(vm.dockerTarget);
  if (!engine) throw new Error("The Docker engine for this container is not configured.");
  const ref = vm.containerId || containerName(vm.id);
  await requestDocker(engine, "POST", `/containers/${encodeURIComponent(ref)}/restart?t=5`, undefined, { expectJson: false });
  return (await inspectDockerVM(vm, engine)) || { status: "Running" };
}

export async function removeDockerVM(vm, target) {
  const engine = target || getDockerTarget(vm.dockerTarget);
  if (!engine) return { success: true };
  const ref = vm.containerId || containerName(vm.id);
  try {
    await requestDocker(engine, "DELETE", `/containers/${encodeURIComponent(ref)}?force=true&v=1`, undefined, {
      expectJson: false,
    });
  } catch {
    /* already removed */
  }
  // Drop the per-user volume with the container so no data is left behind.
  if (!USER_ROOT) {
    try {
      await requestDocker(engine, "DELETE", `/volumes/${encodeURIComponent(userVolumeName(vm))}?force=1`, undefined, {
        expectJson: false,
      });
    } catch {
      /* volume may not exist */
    }
  }
  return { success: true };
}

/* --------------------------------------------------------------------------
 * exec
 * -------------------------------------------------------------------------- */

function demuxDockerStream(buffer) {
  if (buffer.length >= 8 && (buffer[0] === 1 || buffer[0] === 2) && buffer[1] === 0 && buffer[2] === 0 && buffer[3] === 0) {
    let out = "";
    let i = 0;
    while (i + 8 <= buffer.length) {
      const size = buffer.readUInt32BE(i + 4);
      i += 8;
      if (i + size > buffer.length) {
        out += buffer.slice(i).toString("utf8");
        break;
      }
      out += buffer.slice(i, i + size).toString("utf8");
      i += size;
    }
    return out;
  }
  return buffer.toString("utf8");
}

export async function execDockerCommand(vm, command, { timeoutMs = 30000 } = {}) {
  const engine = getDockerTarget(vm.dockerTarget) || (await selectDockerTarget());
  if (!engine) throw new Error("The Docker engine for this container is not configured.");
  const ref = vm.containerId || containerName(vm.id);

  const exec = await requestDocker(engine, "POST", `/containers/${encodeURIComponent(ref)}/exec`, {
    AttachStdout: true,
    AttachStderr: true,
    Tty: false,
    Cmd: ["sh", "-lc", String(command || "")],
  });
  const id = exec && exec.Id;
  if (!id) throw new Error("Docker exec failed to start.");

  const headers = { Host: "docker", "Content-Type": "application/json" };
  const payload = JSON.stringify({ Detach: false, Tty: false });
  headers["Content-Length"] = Buffer.byteLength(payload);
  const opts = requestOptions(engine, "POST", `/exec/${encodeURIComponent(id)}/start`, headers, undefined);
  opts.payload = payload;

  const output = await new Promise((resolve, reject) => {
    const transport = opts.protocol === "https:" ? https : http;
    const req = transport.request(opts, (res) => {
      const chunks = [];
      res.on("data", (chunk) => chunks.push(chunk));
      res.on("end", () => resolve(Buffer.concat(chunks)));
    });
    req.on("error", reject);
    req.setTimeout(timeoutMs, () => {
      try {
        req.destroy(new Error("Exec timed out"));
      } catch {
        reject(new Error("Exec timed out"));
      }
    });
    req.write(payload);
    req.end();
  });

  let text = demuxDockerStream(output).replace(/\r\n/g, "\n");
  try {
    const insp = await requestDocker(engine, "GET", `/exec/${encodeURIComponent(id)}/json`);
    if (insp && typeof insp.ExitCode === "number" && insp.ExitCode !== 0 && !text.trim()) {
      text = `(exit ${insp.ExitCode})\n`;
    }
  } catch {
    /* ignore */
  }
  return text;
}
