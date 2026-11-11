// Import both proxy background scripts
importScripts('/scramjet/scramjet.all.js');
importScripts('/uv/uv.bundle.js');
importScripts('/uv/uv.config.js');
importScripts('/uv/uv.sw.js');

// Initialize Scramjet
const { ScramjetServiceWorker } = $scramjetLoadWorker();
const proxy = new ScramjetServiceWorker();
let flight, configured = false, version = 0;

// Initialize Ultraviolet
const uv = typeof UVServiceWorker !== 'undefined' ? new UVServiceWorker() : null;

self.addEventListener('install', event => event.waitUntil(self.skipWaiting()));
self.addEventListener('activate', event => event.waitUntil(self.clients.claim()));

self.addEventListener('message', event => { 
  if (event.data?.['scramjet$type'] === 'loadConfig') { 
    configured = false; 
    version++; 
  } 
});

async function prepare() {
  if (flight) return flight;
  if (configured) return;
  const started = version;
  flight = (async () => { 
    proxy.config = undefined; 
    await proxy.loadConfig(); 
    if (!proxy.config) throw new Error('Missing configuration'); 
    configured = started === version; 
  })().finally(() => { flight = null; });
  return flight;
}

self.addEventListener('fetch', event => {
  const url = new URL(event.request.url);

  // 1. Intercept Ultraviolet Requests First
  if (uv && uv.route(event)) {
    event.respondWith(uv.fetch(event));
    return;
  }

  // 2. Intercept Scramjet Requests Second
  if (url.origin === self.location.origin && (url.pathname.startsWith('/proxy/') || url.pathname === '/scramjet/scramjet.wasm.wasm')) {
    event.respondWith((async () => {
      try { 
        await prepare(); 
        return proxy.route(event) ? await proxy.fetch(event) : await fetch(event.request); 
      }
      catch { 
        return new Response('Tardigrade could not connect. Reload the browser to retry.', { status: 503, headers: { 'Content-Type': 'text/plain' } }); 
      }
    })());
  }
});
