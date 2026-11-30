import test from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { createSlipstreamServer } from '../src/server.mjs';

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
    ['/rt/engine.js', 'text/javascript'],
    ['/rt/sync.js', 'text/javascript'],
    ['/rt/core.wasm', 'application/wasm'],
    ['/rt2/bundle.js', 'text/javascript'],
    ['/rt2/core.wasm', 'application/wasm'],
    ['/rctl/api.js', 'text/javascript'],
    ['/rctl/inject.js', 'text/javascript'],
    ['/rctl/sw.js', 'text/javascript'],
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
  const uvConfig = await readFile(new URL('../static/uv.config.js', import.meta.url), 'utf8');
  assert.match(uvConfig, /self\.location\.protocol/);
  assert.match(uvConfig, /self\.location\.host/);
  assert.doesNotMatch(uvConfig, /window\.location/);
  const vm = await import('node:vm');
  const configContext = {
    self: { location: { protocol: 'https:', host: 'abyss.example' } },
    Ultraviolet: { codec: { xor: { encode() {}, decode() {} } } },
  };
  vm.runInNewContext(uvConfig, configContext);
  assert.equal(configContext.self['__uv$config'].bare, 'wss://abyss.example/wisp/');
  for (const [target, source] of [
    ['static/scramjet/scramjet.all.js', 'scramjet/dist/scramjet.all.js'],
    ['static/scramjet/scramjet.sync.js', 'scramjet/dist/scramjet.sync.js'],
    ['static/scramjet/scramjet.wasm.wasm', 'scramjet/dist/scramjet.wasm.wasm'],
    ['static/scramjet-v2/scramjet_bundled.js', 'scramjet-v2/dist/scramjet_bundled.js'],
    ['static/scramjet-v2/scramjet.wasm', 'scramjet-v2/dist/scramjet.wasm'],
    ['static/controller-v2/controller.api.js', 'scramjet-controller/dist/controller.api.js'],
    ['static/controller-v2/controller.inject.js', 'scramjet-controller/dist/controller.inject.js'],
    ['static/controller-v2/controller.sw.js', 'scramjet-controller/dist/controller.sw.js'],
    ['static/baremux/index.js', 'bare-mux/dist/index.js'],
    ['static/baremux/worker.js', 'bare-mux/dist/worker.js'],
    ['static/epoxy/index.mjs', 'epoxy-transport/dist/index.mjs'],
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
      readFile(new URL('../static/sherpa/' + file, import.meta.url)),
      readFile(new URL('../node_modules/sherpa/dist/' + file, import.meta.url)),
    ]);
    assert.deepEqual(checkedIn, installed, 'static/sherpa/' + file + ' differs from the pinned release');
  }
});
