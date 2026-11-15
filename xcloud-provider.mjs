/**
 * Adapter for the X-Cloud VM API (Xcloud UGB&P Cloud API 3.0.0).
 *
 * Enabled as soon as XCLOUD_API_KEY is present. Requests authenticate with the
 * developer API key in the X-API-Key header, as described in the provider's
 * OpenAPI security schemes, and are sent through the Caddy gateway at /xcloud.
 * When no key is configured the app keeps using the local simulated fleet in
 * vm-service.mjs, so development needs no credentials.
 */
const GATEWAY_PREFIX = "/xcloud";
const REQUEST_TIMEOUT_MS = 25000;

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

function config() {
  const key = String(process.env.XCLOUD_API_KEY || "").trim();
  return { base: apiBase(), key, enabled: Boolean(key) };
}

export function isXCloudEnabled() {
  return config().enabled;
}

async function request(path, { method = "GET", body } = {}) {
  const { base, key } = config();
  if (!key) throw new Error("X-Cloud is not configured. Set XCLOUD_API_KEY.");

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

export async function listVMs() {
  const payload = await request("/api/vm/list");
  return extractVMs(payload)
    .map((item) => normalizeVM(item))
    .filter((vm) => vm.id);
}

async function findVM(id) {
  const vms = await listVMs();
  return vms.find((vm) => vm.id === id) || null;
}

/**
 * The provider's create endpoint takes no name or template, so a batch is
 * created one VM at a time and the new records are read back from the listing.
 */
export async function createVMs({ count = 1 } = {}) {
  const total = Math.max(1, Number(count) || 1);
  const before = await listVMs();
  const known = new Set(before.map((vm) => vm.id));

  for (let index = 0; index < total; index += 1) {
    await request("/api/vm/create", { method: "POST", body: {} });
  }

  const after = await listVMs();
  const added = after.filter((vm) => !known.has(vm.id));
  return added.length ? added : after.slice(0, total);
}

const ACTION_PATHS = {
  start: "/api/vm/start/",
  stop: "/api/vm/stop/",
  restart: "/api/vm/restart/",
};

export async function vmAction(id, action, fallbackStatus) {
  const path = ACTION_PATHS[action];
  if (!path) throw new Error(`Unsupported VM action: ${action}.`);

  await request(`${path}${encodeURIComponent(id)}`, { method: "POST", body: {} });

  const current = await findVM(id);
  if (current) return current;
  return normalizeVM({ container_id: id, status: fallbackStatus ?? action });
}

export async function deleteVM(id) {
  await request(`/api/vm/delete/${encodeURIComponent(id)}`, { method: "DELETE" });
  return { success: true, id };
}
