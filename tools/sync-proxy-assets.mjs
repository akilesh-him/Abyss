import { copyFile, mkdir } from 'node:fs/promises';

const packages = {
  scramjet: { source: 'scramjet', files: ['scramjet.all.js', 'scramjet.sync.js', 'scramjet.wasm.wasm'] },
  'scramjet-v2': { source: 'scramjet-v2', files: ['scramjet_bundled.js', 'scramjet.wasm'] },
  baremux: { source: 'bare-mux', files: ['index.js', 'worker.js'] },
  epoxy: { source: 'epoxy-transport', files: ['index.mjs'] },
};

for (const [directory, { source, files }] of Object.entries(packages)) {
  await mkdir(directory, { recursive: true });
  for (const file of files)
    await copyFile(`node_modules/@mercuryworkshop/${source}/dist/${file}`, `${directory}/${file}`);
}
await mkdir('sherpa', { recursive: true });
for (const file of ['sherpa.all.js', 'sherpa.bundle.js', 'sherpa.sync.js', 'sherpa.wasm.wasm'])
  await copyFile(`node_modules/sherpa/dist/${file}`, `sherpa/${file}`);
await copyFile('node_modules/sherpa/LICENSE', 'sherpa/LICENSE');
await mkdir('controller-v2', { recursive: true });
for (const file of ['controller.api.js', 'controller.inject.js', 'controller.sw.js'])
  await copyFile(`node_modules/@mercuryworkshop/scramjet-controller/dist/${file}`, `controller-v2/${file}`);
await copyFile('node_modules/@mercuryworkshop/scramjet/LICENSE', 'scramjet/LICENSE');
await copyFile('node_modules/@mercuryworkshop/epoxy-tls/LICENSE', 'scramjet-v2/LICENSE');
await copyFile('node_modules/@mercuryworkshop/epoxy-tls/LICENSE', 'controller-v2/LICENSE');
await copyFile('node_modules/@mercuryworkshop/bare-mux/LICENSE', 'baremux/LICENSE');
await mkdir('uv', { recursive: true });
for (const file of ['uv.bundle.js', 'uv.client.js', 'uv.config.js', 'uv.handler.js', 'uv.sw.js'])
  await copyFile(`node_modules/@titaniumnetwork-dev/ultraviolet/dist/${file}`, `uv/${file}`);

