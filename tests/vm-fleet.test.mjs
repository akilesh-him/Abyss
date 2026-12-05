import test from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { WebSocket } from 'ws';

// Isolate fleet state so the test never touches a developer's vm-state.json.
const directory = await mkdtemp(join(tmpdir(), 'abyss-vm-'));
process.env.VM_STATE_FILE = join(directory, 'vm-state.json');
process.env.MAX_VM_COUNT = '8';
const { createAbyssCCServer } = await import('../src/server.mjs');

function nextMessage(socket) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('VM console message timed out.')), 5000);
    socket.once('message', (data) => {
      clearTimeout(timer);
      resolve(JSON.parse(data.toString()));
    });
  });
}

test('VM fleet assigns unique names, addresses and console sockets', async (t) => {
  const server = createAbyssCCServer();
  let socket = null;
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(async () => {
    if (socket) socket.close();
    server.closeAllConnections?.();
    await new Promise((resolve) => server.close(resolve));
    await rm(directory, { recursive: true, force: true });
  });
  const origin = 'http://127.0.0.1:' + server.address().port;

  const create = async (count, prefix) => {
    const response = await fetch(origin + '/api/vms/bulk-create', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ count, prefix, templateId: 'debian-12-base' }),
    });
    assert.equal(response.status, 201);
    return (await response.json()).vms;
  };

  const first = await create(2, 'test-vm-');
  assert.deepEqual(first.map((vm) => vm.name), ['test-vm-1', 'test-vm-2']);
  const second = await create(1, 'test-vm-');
  assert.deepEqual(second.map((vm) => vm.name), ['test-vm-3']);

  const list = await (await fetch(origin + '/api/vms')).json();
  assert.equal(list.vms.length, 3);
  assert.equal(new Set(list.vms.map((vm) => vm.ipAddress)).size, 3);
  assert.equal(new Set(list.vms.map((vm) => vm.vncPort)).size, 3);

  const vm = second[0];
  socket = new WebSocket(origin.replace('http', 'ws') + '/api/vms/' + vm.id + '/ws');
  const handshake = nextMessage(socket);
  await once(socket, 'open');
  const established = await handshake;
  assert.equal(established.type, 'connection_established');
  assert.equal(established.vm.id, vm.id);

  const output = nextMessage(socket);
  socket.send(JSON.stringify({ type: 'command', cmd: 'uname -a' }));
  assert.match((await output).data, new RegExp('root@' + vm.name));

  // Local VMs report Provisioning for the first 3 s (derived from createdAt on
  // read), so poll generously before declaring the fleet stuck.
  let provisioned = list.vms;
  for (let attempt = 0; attempt < 60; attempt += 1) {
    await new Promise((resolve) => setTimeout(resolve, 250));
    provisioned = (await (await fetch(origin + '/api/vms')).json()).vms;
    if (provisioned.every((item) => item.status === 'Running')) break;
  }
  assert.ok(provisioned.every((item) => item.status === 'Running'));

  for (const item of provisioned.slice(0, 2)) {
    const response = await fetch(origin + '/api/vms/' + item.id, { method: 'DELETE' });
    assert.equal(response.status, 200);
  }
  const bulk = await fetch(origin + '/api/vms/bulk-delete', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ ids: provisioned.slice(2).map((item) => item.id) }),
  });
  assert.equal(bulk.status, 200);
  assert.equal((await (await fetch(origin + '/api/vms')).json()).vms.length, 0);
});
