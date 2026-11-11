import test from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { createSlipstreamServer } from '../server.mjs';

test('hosted Node service serves browser engine assets with executable MIME types', async t => {
  const server = createSlipstreamServer();
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => new Promise(resolve => server.close(resolve)));
  const base = 'http://127.0.0.1:' + server.address().port;
  const health = await fetch(base + '/healthz');
  assert.equal(health.status, 200);
  assert.deepEqual(await health.json(), { status: 'ok', service: 'slipstream' });
  for (const [path, type] of [
    ['/scramjet/scramjet.all.js', 'text/javascript'],
    ['/scramjet/scramjet.sync.js', 'text/javascript'],
    ['/scramjet/scramjet.wasm.wasm', 'application/wasm'],
    ['/scramjet-v2/scramjet_bundled.js', 'text/javascript'],
    ['/scramjet-v2/scramjet.wasm', 'application/wasm'],
    ['/controller-v2/controller.api.js', 'text/javascript'],
    ['/controller-v2/controller.inject.js', 'text/javascript'],
    ['/controller-v2/controller.sw.js', 'text/javascript'],
    ['/proxy-v2/sw.js', 'text/javascript'],
    ['/proxy-sherpa/sw.js', 'text/javascript'],
    ['/sherpa/sherpa.all.js', 'text/javascript'],
    ['/sherpa/sherpa.bundle.js', 'text/javascript'],
    ['/sherpa/sherpa.sync.js', 'text/javascript'],
    ['/sherpa/sherpa.wasm.wasm', 'application/wasm'],
    ['/baremux/index.js', 'text/javascript'],
    ['/baremux/worker.js', 'text/javascript'],
    ['/epoxy/index.mjs', 'text/javascript'],
    ['/uv/uv.bundle.js', 'text/javascript'],
    ['/uv/uv.client.js', 'text/javascript'],
    ['/uv/uv.config.js', 'text/javascript'],
    ['/uv/uv.handler.js', 'text/javascript'],
    ['/uv/uv.sw.js', 'text/javascript'],
  ]) {
    const response = await fetch(base + path);
    assert.equal(response.status, 200, path);
    assert.ok(response.headers.get('content-type').startsWith(type), path);
    const bytes = new Uint8Array(await response.arrayBuffer());
    assert.ok(bytes.length > 0, path);
    if (type === 'application/wasm') assert.deepEqual([...bytes.slice(0, 4)], [0, 97, 115, 109]);
  }
});

test('checked-in engine assets match installed locked dependencies', async () => {
  const { readFile } = await import('node:fs/promises');
  const uvConfig = await readFile(new URL('../uv.config.js', import.meta.url), 'utf8');
  assert.match(uvConfig, /self\.location\.protocol/);
  assert.match(uvConfig, /self\.location\.host/);
  assert.doesNotMatch(uvConfig, /window\.location/);
  const vm = await import('node:vm');
  const configContext = {
    self: { location: { protocol: 'https:', host: 'tardigrade.example' } },
    Ultraviolet: { codec: { xor: { encode() {}, decode() {} } } },
  };
  vm.runInNewContext(uvConfig, configContext);
  assert.equal(configContext.self['__uv$config'].bare, 'wss://tardigrade.example/wisp/');
  for (const [target, source] of [
    ['scramjet/scramjet.all.js', 'scramjet/dist/scramjet.all.js'],
    ['scramjet/scramjet.sync.js', 'scramjet/dist/scramjet.sync.js'],
    ['scramjet/scramjet.wasm.wasm', 'scramjet/dist/scramjet.wasm.wasm'],
    ['scramjet-v2/scramjet_bundled.js', 'scramjet-v2/dist/scramjet_bundled.js'],
    ['scramjet-v2/scramjet.wasm', 'scramjet-v2/dist/scramjet.wasm'],
    ['controller-v2/controller.api.js', 'scramjet-controller/dist/controller.api.js'],
    ['controller-v2/controller.inject.js', 'scramjet-controller/dist/controller.inject.js'],
    ['controller-v2/controller.sw.js', 'scramjet-controller/dist/controller.sw.js'],
    ['baremux/index.js', 'bare-mux/dist/index.js'],
    ['baremux/worker.js', 'bare-mux/dist/worker.js'],
    ['epoxy/index.mjs', 'epoxy-transport/dist/index.mjs'],
  ]) {
    const [checkedIn, installed] = await Promise.all([
      readFile(new URL('../' + target, import.meta.url)),
      readFile(new URL('../node_modules/@mercuryworkshop/' + source, import.meta.url)),
    ]);
    assert.deepEqual(checkedIn, installed, target + ' differs from package-lock.json');
  }
  for (const file of [
    'sherpa.all.js',
    'sherpa.bundle.js',
    'sherpa.sync.js',
    'sherpa.wasm.wasm',
  ]) {
    const [checkedIn, installed] = await Promise.all([
      readFile(new URL('../sherpa/' + file, import.meta.url)),
      readFile(new URL('../node_modules/sherpa/dist/' + file, import.meta.url)),
    ]);
    assert.deepEqual(checkedIn, installed, 'sherpa/' + file + ' differs from the pinned release');
  }
});
