import test from "node:test";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

const remote = [
  { container_id: "ctr-1", name: "ink-vm-1", status: "running", ip: "203.0.113.7" },
  { container_id: "ctr-2", name: "ink-vm-2", status: "stopped", ip: "203.0.113.8" },
];
const calls = [];

const api = createServer(async (req, res) => {
  const url = new URL(req.url, "http://localhost");
  // Caddy strips /xcloud before forwarding, but the mock accepts both forms.
  const path = url.pathname.startsWith("/xcloud/")
    ? url.pathname.slice("/xcloud".length)
    : url.pathname;
  const parts = path.split("/").filter(Boolean);
  calls.push({ method: req.method, path: url.pathname, key: req.headers["x-api-key"] });
  res.setHeader("Content-Type", "application/json");

  const send = (payload) => res.end(JSON.stringify(payload));

  if (req.method === "GET" && path === "/api/vm/list") {
    return send({ status: "success", vms: remote });
  }
  if (req.method === "POST" && path === "/api/vm/create") {
    remote.push({
      container_id: `ctr-new-${remote.length + 1}`,
      name: `ink-vm-${remote.length + 1}`,
      status: "creating",
      ip: `203.0.113.${20 + remote.length}`,
    });
    return send({ status: "success" });
  }
  if (req.method === "POST" && ["start", "stop", "restart"].includes(parts[2])) {
    const vm = remote.find((item) => item.container_id === parts[3]);
    if (!vm) {
      res.statusCode = 404;
      return send({ message: "VM not found." });
    }
    vm.status = parts[2] === "stop" ? "stopped" : "running";
    return send({ status: "success" });
  }
  if (req.method === "DELETE" && parts[2] === "delete") {
    const index = remote.findIndex((item) => item.container_id === parts[3]);
    if (index === -1) {
      res.statusCode = 404;
      return send({ message: "VM not found." });
    }
    remote.splice(index, 1);
    return send({ status: "success" });
  }
  res.statusCode = 404;
  send({ message: "Unknown route." });
});

await new Promise((resolve) => api.listen(0, "127.0.0.1", resolve));
const mockPort = api.address().port;
process.env.XCLOUD_API_BASE = `http://127.0.0.1:${mockPort}`;
process.env.XCLOUD_API_KEY = "sk-test-key";
process.env.VM_STATE_FILE = join(await mkdtemp(join(tmpdir(), "vm-xcloud-")), "state.json");

const { getVMList, bulkCreateVMs, updateVMStatus, deleteVM, bulkDeleteVMs } = await import(
  "../src/vm-service.mjs"
);
const { normalizeStatus, isXCloudEnabled } = await import("../src/xcloud-provider.mjs");

test.after(() => {
  api.close();
  delete process.env.XCLOUD_API_BASE;
  delete process.env.XCLOUD_API_KEY;
  delete process.env.XCLOUD_GATEWAY_PORT;
});

test("provider mode is active when a key is configured", () => {
  assert.equal(isXCloudEnabled(), true);
  assert.equal(normalizeStatus("running"), "Running");
  assert.equal(normalizeStatus("stopped"), "Stopped");
  assert.equal(normalizeStatus("creating"), "Provisioning");
});

test("lists provider VMs mapped to the dashboard shape", async () => {
  const vms = await getVMList();
  assert.equal(vms.length, 2);
  assert.equal(vms[0].id, "ctr-1");
  assert.equal(vms[0].status, "Running");
  assert.equal(vms[0].ipAddress, "203.0.113.7");
  assert.equal(vms[0].provider, "xcloud");
  assert.equal(vms[1].status, "Stopped");
  assert.equal(calls.at(-1).key, "sk-test-key");
});

test("creates a batch and returns only the new VMs", async () => {
  /* bulkCreateVMs picks the local scheduler unless the caller asks for the
     provider; the dashboard sends provider: "xcloud" for cloud fleets. */
  const created = await bulkCreateVMs({ count: 2, provider: "xcloud" });
  assert.equal(created.length, 2);
  assert.deepEqual(
    created.map((vm) => vm.id).sort(),
    ["ctr-new-3", "ctr-new-4"],
  );
  assert.equal(
    calls.filter((call) => call.path === "/api/vm/create").length,
    2,
  );
});

test("start and stop hit the provider action endpoints", async () => {
  const stopped = await updateVMStatus("ctr-1", "Stopped");
  assert.equal(stopped.status, "Stopped");
  assert.ok(calls.some((call) => call.method === "POST" && call.path === "/api/vm/stop/ctr-1"));

  const started = await updateVMStatus("ctr-1", "Running");
  assert.equal(started.status, "Running");
  assert.ok(calls.some((call) => call.method === "POST" && call.path === "/api/vm/start/ctr-1"));
});

test("delete and bulk delete call the provider", async () => {
  assert.deepEqual(await deleteVM("ctr-2"), { success: true, id: "ctr-2" });
  assert.ok(calls.some((call) => call.method === "DELETE" && call.path === "/api/vm/delete/ctr-2"));

  const result = await bulkDeleteVMs(["ctr-new-3", "ctr-new-4"]);
  assert.deepEqual(result, { success: true, deletedCount: 2 });
  assert.equal(remote.length, 1);
});

test("provider errors surface to the API layer", async () => {
  await assert.rejects(() => updateVMStatus("ctr-missing", "Running"), /VM not found/);
});

test("uses the Caddy /xcloud gateway when no base URL is configured", async () => {
  delete process.env.XCLOUD_API_BASE;
  process.env.XCLOUD_GATEWAY_PORT = String(mockPort);

  const before = calls.length;
  const vms = await getVMList();
  assert.ok(vms.length >= 1);
  assert.ok(calls.slice(before).every((call) => call.path.startsWith("/xcloud/")));
  assert.equal(calls.at(-1).key, "sk-test-key");

  process.env.XCLOUD_API_BASE = `http://127.0.0.1:${mockPort}`;
  delete process.env.XCLOUD_GATEWAY_PORT;
});
