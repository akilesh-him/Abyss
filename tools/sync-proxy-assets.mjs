import { copyFile, mkdir } from 'node:fs/promises';

const packages = {
  scramjet: { source: 'scramjet', files: ['scramjet.all.js', 'scramjet.sync.js', 'scramjet.wasm.wasm'] },
  'scramjet-v2': { source: 'scramjet-v2', files: ['scramjet_bundled.js', 'scramjet.wasm'] },
  baremux: { source: 'bare-mux', files: ['index.js', 'worker.js'] },
  epoxy: { source: 'epoxy-transport', files: ['index.mjs'] },
};

/* The checked-in copies live under static/ so a deployment that publishes the
   repository root and one that publishes static/ both get the same bytes, and
   tests/hosting.test.mjs can compare them with the pinned packages. */
for (const [directory, { source, files }] of Object.entries(packages)) {
  await mkdir(`static/${directory}`, { recursive: true });
  for (const file of files)
    await copyFile(`node_modules/@mercuryworkshop/${source}/dist/${file}`, `static/${directory}/${file}`);
}
await mkdir('static/sherpa', { recursive: true });
for (const file of ['sherpa.all.js', 'sherpa.bundle.js', 'sherpa.sync.js', 'sherpa.wasm.wasm'])
  await copyFile(`node_modules/sherpa/dist/${file}`, `static/sherpa/${file}`);
await copyFile('node_modules/sherpa/LICENSE', 'static/sherpa/LICENSE');
await mkdir('static/controller-v2', { recursive: true });
for (const file of ['controller.api.js', 'controller.inject.js', 'controller.sw.js'])
  await copyFile(`node_modules/@mercuryworkshop/scramjet-controller/dist/${file}`, `static/controller-v2/${file}`);
await copyFile('node_modules/@mercuryworkshop/scramjet/LICENSE', 'static/scramjet/LICENSE');
await copyFile('node_modules/@mercuryworkshop/epoxy-tls/LICENSE', 'static/scramjet-v2/LICENSE');
await copyFile('node_modules/@mercuryworkshop/epoxy-tls/LICENSE', 'static/controller-v2/LICENSE');
await copyFile('node_modules/@mercuryworkshop/bare-mux/LICENSE', 'static/baremux/LICENSE');
await mkdir('static/uv', { recursive: true });
for (const file of ['uv.bundle.js', 'uv.client.js', 'uv.config.js', 'uv.handler.js', 'uv.sw.js'])
  await copyFile(`node_modules/@titaniumnetwork-dev/ultraviolet/dist/${file}`, `static/uv/${file}`);

