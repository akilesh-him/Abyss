/**
 * Adapter for the X-Cloud VM API (Xcloud UGB&P Cloud API 3.0.0).
 *
 * Enabled as soon as one or more XCLOUD_API_KEY / XCLOUD_API_KEYS values are
 * present (comma/space/newline separated). Requests authenticate with the
 * developer API key in the X-API-Key header and are sent through the Caddy
 * gateway at /xcloud. When no key is configured the app keeps using the local
 * simulated fleet in vm-service.mjs, so development needs no credentials.
 */
const GATEWAY_PREFIX = "/xcloud";
const REQUEST_TIMEOUT_MS = 25000;

/** VM id -> X-Cloud API key (kept server-side, never sent to clients). */
const vmKeyMap = new Map();
let rrIndex = 0;

/**
 * Calls go through the container's Caddy gateway on this same listener, so no
 * upstream host is configured in application code. Set XCLOUD_API_BASE only to
 * bypass Caddy, for example when running `npm start` outside the container.
 */
function apiBase() {
  const configured = String(process.env.XCLOUD_API_BASE || "").trim().replace(/\/+$/, "");
  if (configured) return configured;
  const port = process.env.XCLOUD_GATEWAY_PORT || process.env.PORT || 10000;
  return `http://127.0.0.1:${port}${GATEWAY_PREFIX}`;
}

function apiKeys() {
  const raw = [process.env.XCLOUD_API_KEYS, process.env.XCLOUD_API_KEY].filter(Boolean).join(",");
  const seen = new Set();
  const keys = [];
  for (const part of raw.split(/[\s,]+/)) {
    const key = part.trim();
    if (key && !seen.has(key)) {
      seen.add(key);
      keys.push(key);
    }
  }
  return keys;
}

/**
 * Keys the platform has rejected are parked for a while instead of being
 * retried on every listing. One revoked key then costs a single warning
 * instead of an "Invalid API Key" line per poll, and the healthy keys keep
 * serving the fleet.
 */
const KEY_COOLDOWN_MS = 10 * 60 * 1000;
const keyCooldownUntil = new Map();
const reportedFailures = new Set();

function isAuthFailure(message) {
  return /invalid api key|api key|unauthori[sz]ed|forbidden|re-?log|401|403/i.test(String(message || ""));
}

function noteKeyFailure(key, error) {
  const message = String((error && error.message) || error || "Unknown X-Cloud error");
  const rejected = isAuthFailure(message);
  if (rejected) keyCooldownUntil.set(key, Date.now() + KEY_COOLDOWN_MS);
  if (reportedFailures.has(message)) return;
  reportedFailures.add(message);
  if (rejected) {
    console.warn(
      `X-Cloud rejected a configured API key (${message}). That key is skipped for ${KEY_COOLDOWN_MS / 60000} minutes; the other keys keep serving VMs.`,
    );
  } else {
    console.warn("X-Cloud request failed:", message);
  }
}

function activeKeys() {
  const now = Date.now();
  return apiKeys().filter((key) => (keyCooldownUntil.get(key) || 0) <= now);
}

export function isXCloudEnabled() {
  return apiKeys().length > 0;
}

async function requestWithKey(key, path, { method = "GET", body } = {}) {
  const base = apiBase();
  const headers = { Accept: "application/json", "X-API-Key": key };
  if (body !== undefined) headers["Content-Type"] = "application/json";

  let response;
  try {
    response = await fetch(`${base}${path}`, {
      method,
      headers,
      body: body === undefined ? undefined : JSON.stringify(body),
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    });
  } catch (error) {
    throw new Error(`X-Cloud ${method} ${path} failed: ${error.message}`);
  }

  const text = await response.text();
  let data = null;
  if (text) {
    try {
      data = JSON.parse(text);
    } catch {
      data = null;
    }
  }

  if (!response.ok) {
    const detail = data && (data.message || data.detail || data.error);
    throw new Error(String(detail || `X-Cloud ${method} ${path} returned HTTP ${response.status}.`));
  }
  return data;
}

const STATUS_LABELS = {
  running: "Running",
  active: "Running",
  started: "Running",
  online: "Running",
  ready: "Running",
  stopped: "Stopped",
  stop: "Stopped",
  exited: "Stopped",
  offline: "Stopped",
  paused: "Stopped",
  shutoff: "Stopped",
  creating: "Provisioning",
  provisioning: "Provisioning",
  pending: "Provisioning",
  queued: "Provisioning",
  installing: "Provisioning",
  starting: "Provisioning",
  restarting: "Restarting",
  rebooting: "Restarting",
  error: "Error",
  failed: "Error",
};

export function normalizeStatus(value) {
  const raw = String(value ?? "").trim();
  if (!raw) return "Unknown";
  const label = STATUS_LABELS[raw.toLowerCase()];
  if (label) return label;
  return raw[0].toUpperCase() + raw.slice(1);
}

function firstValue(source, keys) {
  if (!source || typeof source !== "object") return undefined;
  for (const key of keys) {
    const value = source[key];
    if (value !== undefined && value !== null && value !== "") return value;
  }
  return undefined;
}

/** Maps a provider VM record onto the shape the VM dashboard renders. */
export function normalizeVM(raw = {}) {
  const source = raw && typeof raw === "object" ? raw : {};
  const id = String(firstValue(source, ["container_id", "containerId", "vm_id", "vmId", "id", "uuid"]) ?? "");
  return {
    id,
    name: String(firstValue(source, ["name", "hostname", "label"]) ?? id),
    templateId: String(firstValue(source, ["template", "template_id", "image", "os"]) ?? "xcloud"),
    status: normalizeStatus(firstValue(source, ["status", "state", "vm_status"])),
    ipAddress: String(firstValue(source, ["ip", "ip_address", "ipAddress", "public_ip", "host"]) ?? "—"),
    vncPort: Number(firstValue(source, ["vnc_port", "port", "ssh_port"]) ?? 0) || null,
    vncUrl: `/api/vms/${id}/ws`,
    // The platform's own TLS-terminated console for this VM. It streams the
    // guest desktop over wss:// so the client never touches the raw VNC port.
    connectCode: String(firstValue(source, ["connect_code", "connectCode"]) ?? ""),
    consoleUrl: String(firstValue(source, ["url", "console_url", "consoleUrl"]) ?? ""),
    isLinked: Boolean(firstValue(source, ["is_linked", "isLinked"])),
    createdAt: firstValue(source, ["created_at", "createdAt", "created"]) ?? Date.now(),
    provider: "xcloud",
  };
}

function extractVMs(payload) {
  if (Array.isArray(payload)) return payload;
  const list = payload?.vms ?? payload?.data?.vms ?? payload?.data;
  return Array.isArray(list) ? list : [];
}

async function listVMsForKey(key) {
  const payload = await requestWithKey(key, "/api/vm/list");
  return extractVMs(payload)
    .map((item) => normalizeVM(item))
    .filter((vm) => vm.id)
    .map((vm) => {
      vmKeyMap.set(vm.id, key);
      return vm;
    });
}

export async function listVMs() {
  const keys = activeKeys();
  if (!keys.length) return [];
  const results = await Promise.allSettled(keys.map((key) => listVMsForKey(key)));
  const vms = [];
  const seen = new Set();
  let hadSuccess = false;
  let lastError = null;
  for (let index = 0; index < results.length; index += 1) {
    const result = results[index];
    if (result.status === "fulfilled") {
      hadSuccess = true;
      for (const vm of result.value) {
        if (seen.has(vm.id)) continue;
        seen.add(vm.id);
        vms.push(vm);
      }
    } else {
      noteKeyFailure(keys[index], result.reason);
      lastError = result.reason;
    }
  }
  if (!hadSuccess && lastError) {
    throw new Error(String(lastError.message || lastError));
  }
  return vms;
}

async function findVM(id) {
  const vms = await listVMs();
  return vms.find((vm) => vm.id === id) || null;
}

async function resolveKeyForVm(id) {
  const cached = vmKeyMap.get(id);
  if (cached) return cached;
  await listVMs();
  return vmKeyMap.get(id) || null;
}

/**
 * The provider's create endpoint takes no name or template, so a batch is
 * created one VM at a time and the new records are read back from the listing.
 * With multiple keys/accounts, VMs are distributed across keys round-robin.
 */
export async function createVMs({ count = 1 } = {}) {
  const keys = activeKeys();
  if (!keys.length) {
    throw new Error(
      apiKeys().length
        ? "Every configured X-Cloud key was rejected by the platform. Update XCLOUD_API_KEYS."
        : "X-Cloud is not configured. Set XCLOUD_API_KEY(S).",
    );
  }
  const total = Math.max(1, Number(count) || 1);
  const created = [];
  const errors = [];
  let cursor = rrIndex % keys.length;

  for (let index = 0; index < total; index += 1) {
    let made = false;
    for (let attempt = 0; attempt < keys.length; attempt += 1) {
      const key = keys[(cursor + attempt) % keys.length];
      try {
        const before = await listVMsForKey(key).catch(() => []);
        const known = new Set(before.map((vm) => vm.id));
        await requestWithKey(key, "/api/vm/create", { method: "POST", body: {} });
        const after = await listVMsForKey(key);
        const added = after.filter((vm) => !known.has(vm.id));
        created.push(...(added.length ? added : after.slice(0, 1)));
        cursor = (cursor + attempt + 1) % keys.length;
        made = true;
        break;
      } catch (error) {
        noteKeyFailure(key, error);
        errors.push(error);
      }
    }
    if (!made) {
      const last = errors[errors.length - 1];
      throw new Error(last ? String(last.message || last) : "X-Cloud VM creation failed for all configured keys.");
    }
  }

  rrIndex = cursor;
  const seen = new Set();
  return created.filter((vm) => {
    if (!vm || !vm.id || seen.has(vm.id)) return false;
    seen.add(vm.id);
    return true;
  });
}

const ACTION_PATHS = {
  start: "/api/vm/start/",
  stop: "/api/vm/stop/",
  restart: "/api/vm/restart/",
};

export async function vmAction(id, action, fallbackStatus) {
  const path = ACTION_PATHS[action];
  if (!path) throw new Error(`Unsupported VM action: ${action}.`);
  const key = await resolveKeyForVm(id);
  if (!key) throw new Error("VM not found.");

  await requestWithKey(key, `${path}${encodeURIComponent(id)}`, { method: "POST", body: {} });

  const current = await findVM(id);
  if (current) return current;
  return normalizeVM({ container_id: id, status: fallbackStatus ?? action });
}

export async function deleteVM(id) {
  const key = await resolveKeyForVm(id);
  if (!key) throw new Error("VM not found.");
  await requestWithKey(key, `/api/vm/delete/${encodeURIComponent(id)}`, { method: "DELETE" });
  vmKeyMap.delete(id);
  return { success: true, id };
}
