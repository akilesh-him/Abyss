/* Host side of the App Store SDK bridge. One bridge exists per app window.
 *
 * The bridge trusts only messages whose `source` is the iframe it created.
 * Proxied iframes are sandboxed into an opaque origin, so `origin` is "null";
 * direct iframes must come from their own target origin (or this host).
 */
const STORAGE_PREFIX = "abyss-app-data:";

function themeSnapshot() {
  const style = getComputedStyle(document.documentElement);
  const bodyStyle = getComputedStyle(document.body);
  const read = (name, fallback) => (style.getPropertyValue(name) || bodyStyle.getPropertyValue(name) || fallback).trim();
  return {
    mode: document.body.dataset.theme || document.documentElement.dataset.theme || (matchMedia("(prefers-color-scheme: light)").matches ? "light" : "dark"),
    accent: read("--accent", "#0a84ff"),
    accent2: read("--accent2", "#c8c8ce"),
    background: read("--bg", "#101010"),
    panel: read("--panel", "#202020"),
    text: read("--text", "#e2e2e2"),
    muted: read("--muted", "#a0a0a6"),
    themeId: document.documentElement.dataset.storeTheme || "",
  };
}

function storageKey(id, key) {
  const clean = String(key || "").slice(0, 120);
  if (!clean || clean === "__proto__" || clean === "constructor" || clean === "prototype")
    throw new Error("That storage key is not allowed.");
  return STORAGE_PREFIX + id + ":" + clean;
}

function scopedStorage(id) {
  const store = window.localStorage;
  return {
    get(key) {
      const raw = store.getItem(storageKey(id, key));
      if (raw == null) return null;
      try { return JSON.parse(raw); } catch { return raw; }
    },
    set(key, value) {
      store.setItem(storageKey(id, key), JSON.stringify(value));
      return true;
    },
    remove(key) {
      store.removeItem(storageKey(id, key));
      return true;
    },
    keys() {
      const prefix = STORAGE_PREFIX + id + ":";
      const keys = [];
      for (let index = 0; index < store.length; index++) {
        const key = store.key(index);
        if (key && key.startsWith(prefix)) keys.push(key.slice(prefix.length));
      }
      return keys;
    },
  };
}

function optionalGlobal(names) {
  for (const name of names) {
    const value = window[name];
    if (value) return value;
  }
  return null;
}

export function createHostBridge({ manifest, instanceId, frame, windowId, api }) {
  const permissions = new Set(Array.isArray(manifest.permissions) ? manifest.permissions : []);
  const storage = scopedStorage(manifest.id);
  let disposed = false;
  let targetOrigin = location.origin;
  try {
    targetOrigin = new URL(frame.src || "", location.href).origin;
  } catch {}

  function send(message) {
    if (disposed || !frame.contentWindow) return;
    try {
      frame.contentWindow.postMessage(Object.assign({ __abyssHost: 1 }, message), "*");
    } catch {}
  }

  function init() {
    send({
      type: "init",
      instanceId,
      manifest,
      permissions: [...permissions],
      theme: themeSnapshot(),
    });
  }

  function can(permission) {
    if (permissions.has(permission)) return;
    throw new Error("This app did not declare the " + permission + " permission.");
  }

  function reply(id, error, result) {
    send({ type: "reply", id, ok: !error, error: error ? String(error.message || error) : undefined, result });
  }

  function notify(notification) {
    can("notifications");
    const title = String(notification.title || manifest.name || "App notification").slice(0, 120);
    const body = String(notification.body || "").slice(0, 500);
    if (window.UBGUI && window.UBGUI.toast) window.UBGUI.toast(title + (body ? " — " + body : ""));
    if ("Notification" in window && Notification.permission === "granted") {
      try {
        new Notification(title, { body, icon: notification.icon });
      } catch {}
    }
    window.dispatchEvent(new CustomEvent("osnotification", { detail: { app: manifest.id, title, body } }));
    return { shown: true };
  }

  async function handle(method, params) {
    const value = params || {};
    switch (method) {
      case "setTitle":
        api.setTitle(String(value.title || manifest.name).slice(0, 160));
        return true;
      case "resize": {
        const width = Math.max(320, Math.min(Number(value.width) || 720, window.innerWidth - 40));
        const height = Math.max(220, Math.min(Number(value.height) || 480, window.innerHeight - 80));
        api.window.style.width = width + "px";
        api.window.style.height = height + "px";
        return true;
      }
      case "minimize":
        if (typeof api.minimize === "function") api.minimize();
        else window.OSWindows.minimize(windowId);
        return true;
      case "maximize":
        if (typeof api.maximize === "function") api.maximize();
        else window.OSWindows.maximize(windowId);
        return true;
      case "close":
        api.close();
        return true;
      case "notify":
        return notify(value);
      case "storage.get":
        can("storage");
        return storage.get(value.key);
      case "storage.set":
        can("storage");
        return storage.set(value.key, value.value);
      case "storage.remove":
        can("storage");
        return storage.remove(value.key);
      case "storage.keys":
        can("storage");
        return storage.keys();
      case "theme.get":
        return themeSnapshot();
      case "clipboard.writeText":
        can("clipboard");
        if (!navigator.clipboard || !navigator.clipboard.writeText)
          throw new Error("Clipboard access is unavailable.");
        await navigator.clipboard.writeText(String(value.text || "").slice(0, 100_000));
        return true;
      case "fullscreen.enter":
        can("fullscreen");
        await frame.requestFullscreen();
        return true;
      case "p2p.send": {
        can("p2p");
        const p2p = optionalGlobal(["AbyssP2P", "UBGP2P"]);
        if (!p2p || typeof p2p.send !== "function") throw new Error("P2P is not available in this build.");
        return p2p.send({ app: manifest.id, instanceId, ...value });
      }
      case "p2p.room": {
        can("p2p");
        const p2p = optionalGlobal(["AbyssP2P", "UBGP2P"]);
        if (!p2p || typeof p2p.room !== "function") throw new Error("P2P rooms are not available in this build.");
        return p2p.room();
      }
      case "chat.presence": {
        can("chat");
        const chat = optionalGlobal(["UBGChat", "AbyssChat"]);
        if (!chat || typeof chat.presence !== "function") throw new Error("Chat presence is not available in this build.");
        return chat.presence();
      }
      case "chat.send": {
        can("chat");
        const chat = optionalGlobal(["UBGChat", "AbyssChat"]);
        if (!chat || typeof chat.send !== "function") throw new Error("Chat is not available in this build.");
        return chat.send({ app: manifest.id, text: String(value.text || "").slice(0, 2000) });
      }
      case "media.status": {
        can("media");
        const media = optionalGlobal(["UBGMedia", "AbyssMedia"]);
        return media && typeof media.status === "function" ? media.status() : { playing: false };
      }
      default:
        throw new Error("Unknown SDK method: " + method + ".");
    }
  }

  function onMessage(event) {
    if (disposed || event.source !== frame.contentWindow) return;
    if (event.origin !== "null" && event.origin !== location.origin && event.origin !== targetOrigin)
      return;
    const data = event.data;
    if (!data || data.__abyssSdk !== 1) return;
    if (data.type === "hello") {
      init();
      return;
    }
    if (data.type !== "call" || typeof data.method !== "string" || typeof data.id !== "string") return;
    Promise.resolve()
      .then(() => handle(data.method, data.params))
      .then((result) => reply(data.id, null, result))
      .catch((error) => reply(data.id, error));
  }

  function onTheme() {
    send({ type: "theme", theme: themeSnapshot() });
  }

  function destroy() {
    disposed = true;
    window.removeEventListener("message", onMessage);
    window.removeEventListener("osthemechange", onTheme);
    window.removeEventListener("ubgstatechange", onTheme);
  }

  window.addEventListener("message", onMessage);
  window.addEventListener("osthemechange", onTheme);
  window.addEventListener("ubgstatechange", onTheme);
  frame.addEventListener("load", init);
  api.window.addEventListener("oswindowclosed", destroy, { once: true });
  init();

  return { init, destroy, theme: themeSnapshot };
}
