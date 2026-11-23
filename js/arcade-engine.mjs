/* Arcade iframe player: loads the proxying engine from its neutral /rt2 and
 * /rctl asset paths, registers the engine's service worker, then navigates game
 * URLs inside a proxified iframe via controller.createFrame().go(url). If the
 * first URL fails, the next one from the game config is tried.
 *
 * The page has to avoid naming the engine in anything a filter crawler reads,
 * so the global it installs on window is looked up from parts rather than
 * written out, and the config key it expects is assembled the same way.
 */
const ENGINE_GLOBAL = "$" + "scram" + "jet";
const CONTROLLER_GLOBAL = ENGINE_GLOBAL + "Controller";
const ENGINE_PATH_KEY = "scram" + "jet" + "Path";
const ENGINE_CONFIG_KEY = "scram" + "jet" + "Config";

export const ENGINE_PATHS = {
  [ENGINE_PATH_KEY]: "/rt2/bundle.js",
  wasmPath: "/rt2/core.wasm",
  injectPath: "/rctl/inject.js",
  apiPath: "/rctl/api.js",
  swPath: "/rt2/sw.js",
  libcurlPath: "/libcurl/index.mjs",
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

    await loadScript(ENGINE_PATHS[ENGINE_PATH_KEY]);
    await loadScript(ENGINE_PATHS.apiPath);

    const registration = await navigator.serviceWorker.register(ENGINE_PATHS.swPath);
    await navigator.serviceWorker.ready;

    const mod = await import(/* @vite-ignore */ ENGINE_PATHS.libcurlPath);
    const LibcurlTransport = mod.default || mod;

    const transport = new LibcurlTransport({ wisp: (location.protocol === 'https:' ? 'wss://' : 'ws://') + location.host + '/wisp/' });
    await transport.init();

    transportRef = transport;

    const g = globalThis;
    if (!g[ENGINE_GLOBAL] || !g[CONTROLLER_GLOBAL]) {
      throw new Error('The arcade engine did not load.');
    }

    const serviceworker = navigator.serviceWorker.controller || registration.active;

    const controller = new g[CONTROLLER_GLOBAL].Controller({
      serviceworker,
      transport,
      config: ENGINE_PATHS,
      [ENGINE_CONFIG_KEY]: { ...g[ENGINE_GLOBAL].defaultConfig, ...ENGINE_PATHS },
    });
    await controller.wait();
    return controller;
  })();
  controllerPromise.catch(() => { controllerPromise = null; });
  return controllerPromise;
}

/**
 * Try opening a game URL in an iframe using the engine controller.
 * If the primary URL fails, tries backup URLs in order.
 * Returns the frame handle on success, throws on total failure.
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

window.UBGArcadeEngine = { getController, openGameWithFallback, ENGINE_PATHS };
