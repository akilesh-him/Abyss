/* Scramjet iframe game player - Singularity-v2 technique with backup fallback.
 * Loads scramjet engine + libcurl transport, registers a service worker,
 * then opens game URLs inside a proxified iframe via controller.createFrame().go(url).
 * If the primary URL fails, tries backup URLs from the game config.
 */
export const SCRAM_PATHS = {
  scramjetPath: '/scram/scramjet.js',
  wasmPath: '/scram/scramjet.wasm',
  injectPath: '/scram/controller/controller.inject.js',
  apiPath: '/scram/controller/controller.api.js',
  swPath: '/sw-singularity.js',
  libcurlPath: '/libcurl/index.mjs',
};

let controllerPromise = null;
let transportRef = null;

function loadScript(src) {
  return new Promise((resolve, reject) => {
    if (document.querySelector(`script[src="${src}"]`)) return resolve();
    const s = document.createElement('script');
    s.src = src;
    s.async = false;
    s.onload = () => resolve();
    s.onerror = () => reject(new Error('Could not load ' + src));
    document.head.appendChild(s);
  });
}

export function getController() {
  if (controllerPromise) return controllerPromise;
  controllerPromise = (async () => {
    if (!('serviceWorker' in navigator)) {
      throw new Error('This browser does not support service workers.');
    }

    await loadScript(SCRAM_PATHS.scramjetPath);
    await loadScript(SCRAM_PATHS.apiPath);

    const registration = await navigator.serviceWorker.register(SCRAM_PATHS.swPath);
    await navigator.serviceWorker.ready;

    const mod = await import(/* @vite-ignore */ SCRAM_PATHS.libcurlPath);
    const LibcurlTransport = mod.default || mod;

    const transport = new LibcurlTransport({ wisp: (location.protocol === 'https:' ? 'wss://' : 'ws://') + location.host + '/wisp/' });
    await transport.init();

    transportRef = transport;

    const g = globalThis;
    if (!g.$scramjet || !g.$scramjetController) {
      throw new Error('Scramjet scripts did not load.');
    }

    const serviceworker = navigator.serviceWorker.controller || registration.active;

    const controller = new g.$scramjetController.Controller({
      serviceworker,
      transport,
      config: SCRAM_PATHS,
      scramjetConfig: { ...g.$scramjet.defaultConfig, ...SCRAM_PATHS },
    });
    await controller.wait();
    return controller;
  })();
  controllerPromise.catch(() => { controllerPromise = null; });
  return controllerPromise;
}

export function warmUp() {
  const start = () => { getController().catch(() => {}); };
  if ('requestIdleCallback' in window) window.requestIdleCallback(start);
  else setTimeout(start, 1500);
}

/**
 * Try opening a game URL in an iframe using the scramjet controller.
 * If the primary URL fails, tries backup URLs in order.
 * Returns the ScramFrame on success, throws on total failure.
 */
export async function openGameWithFallback(iframeEl, urls) {
  if (!Array.isArray(urls) || urls.length === 0) {
    throw new Error('No game URLs provided.');
  }

  const controller = await getController();
  const frame = controller.createFrame(iframeEl);

  let lastError = null;
  for (const url of urls) {
    try {
      frame.go(url);
      // Give it a moment to see if it loads
      await new Promise(resolve => setTimeout(resolve, 1500));
      // Check if iframe is still about:blank or errored
      const src = iframeEl.src || iframeEl.srcdoc || '';
      if (src && src !== 'about:blank') {
        return frame;
      }
    } catch (err) {
      lastError = err;
      continue;
    }
  }
  throw lastError || new Error('All game URLs failed.');
}

window.UBGScramGame = { getController, openGameWithFallback, warmUp, SCRAM_PATHS };
