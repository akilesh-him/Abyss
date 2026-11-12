import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import vm from "node:vm";
import {
  createAttachmentQueue,
  messagePayload,
} from "../js/ai-attachments.mjs";
import { aiPolicy } from "../js/ai-policy.mjs";
import { createBottomFollow } from "../js/ai-scroll.mjs";
import { HomeRow } from "../js/home-motion.mjs";

const source = (name) =>
  readFile(new URL("../js/" + name, import.meta.url), "utf8");

test("profile essentials live in Settings and legacy profile links redirect there", async () => {
  const [html, app, profile] = await Promise.all([
    readFile(new URL("../index.html", import.meta.url), "utf8"),
    source("app.js"),
    source("profile.js"),
  ]);
  const topActions = html.match(/<div class="top-actions">([\s\S]*?)<\/div>\s*<button class="dock-mobile-settings"/)?.[1];
  assert.doesNotMatch(html, /id="v-profile"/);
  assert.doesNotMatch(html, /href="#profile"/);
  assert.doesNotMatch(html, /class="account-nav"/);
  assert.ok(topActions);
  assert.doesNotMatch(topActions, /Profile settings/);
  assert.doesNotMatch(html, /data-nav="links"/);
  assert.doesNotMatch(html, /href="#links"/);
  assert.doesNotMatch(html, /id="v-links"/);
  assert.match(html, /id="settings-profile"/);
  assert.match(html, /id="v-account"/);
  assert.match(html, /<\/section>\s*<\/div>\s*<\/div>\s*<\/section>[\s\S]*?<section class="view" id="v-account"/);
  assert.match(app, /if \(a === 'profile'\) \{ location\.hash = 'settings'; return; \}/);
  assert.match(app, /window\.UBGProfile\.renderSettings\(\)/);
  assert.match(profile, /id="settings-profile-name"/);
  assert.match(profile, /id="settings-avatar-toggle"/);
  assert.match(profile, /id="settings-account-link"/);
  assert.match(profile, /id="settings-data-export"/);
  assert.match(profile, /id="settings-data-import"/);
  assert.match(profile, /renderSettings: renderSettingsProfile/);
});

test("Adsterra Popunder and Smartlink use the current Tardigrade placements", async () => {
  const [html, ads] = await Promise.all([
    readFile(new URL("../index.html", import.meta.url), "utf8"),
    source("ads.js"),
  ]);
  const home = html.match(/<section class="view" id="v-home">([\s\S]*?)<\/section>\s*<!-- Games/)?.[1];
  assert.ok(home);
  assert.doesNotMatch(home, /adsterra-banner/);
  assert.match((await readFile(new URL("../index.html", import.meta.url), "utf8")), /<script src="js\/ads\.js" defer><\/script>/);
  assert.match(ads, /https:\/\/abscloud\.org\/1\/efe30146e99ef9c281a3548c245350ec/);
  assert.match(ads, /https:\/\/araplhn\.org\/4\/4efcbf1fe8f5022bbde698258ef3a8aa/);
  assert.match(ads, /placement_sub_id/);
  assert.match(ads, /dataset\.cfasync = "false"/);
  assert.doesNotMatch(ads, /bauval\.org|asiafilm\.org|auctionr\.org/);

  function runAds() {
    const written = [];
    const listeners = {};
    const appended = [];
    const context = {
      URL,
      localStorage: { getItem: () => JSON.stringify({ settings: { noNsfwContent: true } }) },
      window: {
        addEventListener: (type, listener, capture) => { listeners[type] = { listener, capture }; },
        location: { hostname: "tardigrade-fr.pages.dev" },
        open: (...args) => written.push(args),
      },
      document: {
        createElement: () => ({ dataset: {}, setAttribute() {} }),
        head: { appendChild: (node) => appended.push(node) },
        documentElement: { appendChild: (node) => appended.push(node) },
        getElementById: () => null,
      },
    };
    vm.runInNewContext(ads, context);
    return {
      written, appended, listeners,
      click(isTrusted) { listeners.click.listener({ isTrusted }); },
    };
  }
  const instance = runAds();
  assert.equal(instance.appended.length, 1);
  assert.equal(instance.appended[0].src, "https://abscloud.org/1/efe30146e99ef9c281a3548c245350ec");
  assert.equal(instance.appended[0].dataset.cfasync, "false");
  instance.click(false);
  for (let i = 0; i < 9; i++) {
    instance.click(true);
  }
  assert.equal(instance.written.length, 0);
  instance.click(true);
  assert.equal(instance.written.length, 1);
  instance.click(true);
  assert.equal(instance.written.length, 1);
  const smartlink = new URL(instance.written[0][0]);
  assert.equal(smartlink.href, "https://araplhn.org/4/4efcbf1fe8f5022bbde698258ef3a8aa?placement_sub_id=tardigrade-fr.pages.dev");
});

test("tardigrades swim continuously behind the existing wallpaper", async () => {
  const [html, styles] = await Promise.all([
    readFile(new URL("../index.html", import.meta.url), "utf8"),
    readFile(new URL("../css/slipstream.css", import.meta.url), "utf8"),
  ]);
  assert.match(html, /<div class="tardigrade-school" aria-hidden="true">/);
  assert.equal((html.match(/class="tardigrade-swimmer swimmer-/g) || []).length, 6);
  assert.match(html, /img\/tardigrade-swimmer\.svg/);
  assert.match(styles, /@keyframes tardigrade-swim-right/);
  assert.match(styles, /@keyframes tardigrade-swim-left/);
  assert.match(styles, /@keyframes tardigrade-swim-right[\s\S]*?scaleX\(-1\)/);
  assert.doesNotMatch(styles, /rotate\((?:17[0-9]|18[0-9])deg\)/);
  assert.match(styles, /translate3d\(50vw, -1\.5vh, 0\) rotate\(2deg\)/);
  assert.match(styles, /@media \(prefers-reduced-motion: reduce\)[\s\S]*?\.tardigrade-school\s*\{\s*display: none/);
  assert.match(styles, /body\.effects-reduced \.tardigrade-school/);
  assert.match(styles, /\.tardigrade-school\s*\{[^}]*z-index: 0/);
  assert.match(styles, /#shell\s*\{[^}]*z-index: 1/);
  assert.match(styles, /body\.ai-active #v-ai \.ai-page-layout\s*\{[^}]*background: transparent/);
  assert.match(styles, /body\.browser-active #browser-root,[\s\S]*?background: transparent/);
  assert.match(styles, /body\.browser-active \.topbar\s*\{\s*display: none/);
  assert.doesNotMatch(styles, /body\.(?:ai|browser)-active\s*\{[^}]*background-color:\s*#050607/);
  assert.doesNotMatch(styles, /body\.(?:ai|browser)-active::before/);
});

test("wallpaper choices persist and invalid choices reset to plain", async () => {
  const saved = new Map();
  const attributes = {};
  const context = {
    localStorage: {
      getItem: (key) => saved.get(key) ?? null,
      setItem: (key, value) => saved.set(key, value),
    },
    document: {
      body: {
        setAttribute: (key, value) => (attributes[key] = value),
        style: { setProperty() {}, removeProperty() {} }
      },
      documentElement: { style: { setProperty() {} } },
      querySelector: () => null,
      querySelectorAll: () => [],
      getElementById: () => null,
      addEventListener() {},
    },
    window: { dispatchEvent() {} },
    CustomEvent: class {
      constructor(type, options) {
        this.type = type;
        this.detail = options.detail;
      }
    },
    setInterval() {},
  };
  vm.runInNewContext(await source("core.js"), context);
  context.window.UBG.setWallpaper("aurora");
  assert.equal(attributes["data-wallpaper"], "aurora");
  assert.equal(saved.get("stash_wallpaper"), "aurora");
  context.window.UBG.setWallpaper("unrecognized");
  assert.equal(attributes["data-wallpaper"], "plain");
  assert.equal(saved.get("stash_wallpaper"), "plain");
  context.window.UBG.setLayout("games");
  assert.equal(attributes["data-layout"], "games");
  assert.equal(saved.get("stash_layout"), "games");
  context.window.UBG.setLayout("unrecognized");
  assert.equal(attributes["data-layout"], "desktop");
  assert.equal(saved.get("stash_layout"), "desktop");
});

test("daily portal pick is stable for the UTC day and handles an empty catalog", async () => {
  const context = { window: {} };
  vm.runInNewContext(await source("daily-portal.js"), context);
  const games = Array.from({ length: 1000 }, (_, index) => ({ id: index }));
  const pick = context.window.SlipstreamDailyPortal;
  assert.deepEqual(
    pick.choose(games, "2026-11-04"),
    pick.choose(games, "2026-11-04"),
  );
  assert.notDeepEqual(
    pick.choose(games, "2026-11-04"),
    pick.choose(games, "2026-11-05"),
  );
  assert.equal(pick.choose([], "2026-11-04"), null);
});

test("attachment readiness waits for reads and preserves the image in the outgoing payload", async () => {
  let release;
  const queue = createAttachmentQueue({
    read: () =>
      new Promise((resolve) => {
        release = resolve;
      }),
  });
  queue.enqueue([{ name: "pasted.png", size: 30 }]);
  let ready = false;
  const outgoing = queue.ready().then((files) => {
    ready = true;
    return messagePayload("Describe it", files);
  });
  await Promise.resolve();
  assert.equal(ready, false);
  release({ name: "pasted.png", image: "data:image/png;base64,AA==" });
  const payload = await outgoing;
  assert.equal(payload[1].type, "image_url");
});

test("reset invalidates a pending image and queue recovers after read errors", async () => {
  let release;
  const errors = [];
  const queue = createAttachmentQueue({
    read: (file) =>
      file.name === "pending"
        ? new Promise((resolve) => {
            release = resolve;
          })
        : Promise.reject(new Error("unreadable")),
    onError: (error) => errors.push(error),
  });
  queue.enqueue([{ name: "pending", size: 1 }]);
  await Promise.resolve();
  queue.reset();
  release({ name: "pending", content: "discarded" });
  assert.deepEqual(await queue.ready(), []);
  queue.enqueue([{ name: "broken", size: 1 }]);
  await queue.ready();
  assert.deepEqual(errors, ["unreadable"]);
});

test("upload and paste use the same inclusive file size and count limits", async () => {
  const errors = [];
  const queue = createAttachmentQueue({
    read: async (file) => ({ name: file.name, content: "text" }),
    onError: (error) => errors.push(error),
  });
  queue.enqueue([
    { name: "at-limit.txt", size: aiPolicy.maxFileBytes },
    { name: "too-large.txt", size: aiPolicy.maxFileBytes + 1 },
  ]);
  assert.equal((await queue.ready()).length, 1);
  assert.match(errors[0], /exceeds 512 KB/);
  queue.enqueue(
    Array.from({ length: 4 }, (_, i) => ({ name: "small" + i, size: 1 })),
  );
  assert.equal((await queue.ready()).length, 4);
  assert.match(errors.at(-1), /four files/);
});

test("chat follows new replies only when pinned and jump resumes following", () => {
  let bottom = true,
    active = true,
    shown = false,
    scrolls = 0;
  const frames = [];
  const follower = createBottomFollow({
    isActive: () => active,
    isAtBottom: () => bottom,
    scrollToBottom: () => {
      scrolls++;
      bottom = true;
    },
    showButton: (value) => {
      shown = value;
    },
    schedule: (fn) => frames.push(fn),
  });
  follower.contentChanged();
  frames.shift()();
  assert.equal(scrolls, 1);
  bottom = false;
  follower.userScrolled();
  assert.equal(shown, true);
  follower.contentChanged();
  frames.shift()();
  assert.equal(scrolls, 1);
  follower.jump();
  assert.equal(scrolls, 2);
  follower.contentChanged();
  frames.shift()();
  assert.equal(scrolls, 3);
  active = false;
  follower.update();
  assert.equal(shown, false);
});

test("frame history preserves forward navigation and drops it on a new destination", async () => {
  const context = { window: {} };
  vm.runInNewContext(await source("frame-history.js"), context);
  const history = new context.window.SlipstreamFrameHistory();
  history.visit("one");
  history.visit("two");
  assert.equal(history.move(-1), "one");
  history.visit("one");
  assert.equal(history.canForward, true);
  assert.equal(history.move(1), "two");
  history.move(-1);
  history.visit("three");
  assert.equal(history.canForward, false);
  assert.equal(history.move(-1), "one");
});

test("proxy falls back to v1 when the v2 bundle is unavailable", async () => {
  let initialized = 0,
    created = 0,
    registrations = [];
  class Controller {
    async init() {
      initialized++;
    }
    createFrame(element) {
      created++;
      return { element };
    }
  }
  const context = {
    console: { warn() {} },
    setTimeout,
    clearTimeout,
    WebSocket: class {
      constructor(url) {
        assert.equal(url, "ws://localhost/wisp");
        queueMicrotask(() => this.onmessage({ data: new ArrayBuffer(9) }));
      }
      close() {}
    },
    window: {
      $scramjetLoadController: () => ({ ScramjetController: Controller }),
      BareMux: {},
    },
    navigator: {
      serviceWorker: {
        controller: { scriptURL: "http://localhost/sw.js" },
        async register(path) {
          registrations.push(path);
          return {};
        },
      },
    },
    document: {
      createElement() {
        return { remove() {} };
      },
      head: {
        appendChild(script) {
          queueMicrotask(script.onerror);
        },
      },
    },
    location: { protocol: "http:", host: "localhost" },
    BareMux: {
      BareMuxConnection: class {
        async setTransport() {}
      },
    },
  };
  vm.runInNewContext(await source("proxy-runtime.js"), context);
  await Promise.all([
    context.window.SlipstreamProxy.createFrame("app"),
    context.window.SlipstreamProxy.createFrame("browser"),
  ]);
  assert.equal(initialized, 1);
  assert.equal(created, 2);
  assert.deepEqual(registrations, ["/sw.js"]);
  assert.equal(context.window.SlipstreamProxy.getEngine(), "v1");
});

test("proxy can initialize v2 and adapts its frame methods", async () => {
  let configuration;
  let frameCalls = 0;
  class Controller {
    constructor(options) {
      configuration = options;
    }
    async wait() {}
    createFrame(element, options) {
      frameCalls++;
      assert.equal(element, "browser");
      assert.equal(options.plugins.length, 1);
      return {
        go: (url) => url,
        back: () => "back",
        forward: () => "forward",
        reload: () => "reload",
      };
    }
  }
  class ManagedPlugin {
    constructor(name, dependencies) {
      this.name = name;
      this.dependencies = dependencies;
    }
    tap() {}
  }
  const context = {
    setTimeout,
    clearTimeout,
    WebSocket: class {
      constructor(url) {
        assert.equal(url, "ws://localhost/wisp");
        queueMicrotask(() => this.onmessage({ data: new ArrayBuffer(9) }));
      }
      close() {}
    },
    window: {
      $scramjet: {},
      $scramjetController: { Controller, ManagedPlugin },
      SlipstreamV2TransportReady: Promise.resolve(class Transport {
        constructor(options) {
          assert.equal(options.wisp, "ws://localhost/wisp");
        }
      }),
    },
    navigator: {
      serviceWorker: {
        async register(path, options) {
          assert.equal(path, "/proxy-v2/sw.js");
          assert.equal(options.scope, "/proxy-v2/");
          return { active: { state: "activated" } };
        },
      },
    },
    document: {
      getElementById() {
        throw new Error("Proxy must not access interface elements");
      },
    },
    location: { protocol: "http:", host: "localhost" },
  };
  vm.runInNewContext(await source("proxy-runtime.js"), context);
  const client = await context.window.SlipstreamProxy.createFrame("browser");
  assert.equal(configuration.config.prefix, "/proxy-v2/");
  assert.equal(configuration.config.injectPath, "/controller-v2/controller.inject.js");
  assert.equal(client.go("https://example.com"), "https://example.com");
  assert.equal(client.back(), "back");
  assert.equal(client.forward(), "forward");
  assert.equal(client.reload(), "reload");
  assert.equal(frameCalls, 1);
  assert.equal(context.window.SlipstreamProxy.getEngine(), "v2");
  context.window.SlipstreamProxy.setEngine("v1");
  assert.equal(context.window.SlipstreamProxy.getEngine(), "v1");
  context.window.SlipstreamProxy.setEngine("v2");
  assert.equal(context.window.SlipstreamProxy.getEngine(), "v2");
});

test("proxy can initialize Sherpa and create a compatible frame", async () => {
  let configuration;
  let initialized = 0;
  let registered;
  let transport;
  class SherpaController {
    constructor(options) {
      configuration = options;
    }
    async init() {
      initialized++;
    }
    createFrame(element) {
      return {
        element,
        go: (url) => url,
        back: () => "back",
        forward: () => "forward",
        reload: () => "reload",
        addEventListener() {},
      };
    }
  }
  const context = {
    setTimeout,
    clearTimeout,
    WebSocket: class {
      constructor(url) {
        assert.equal(url, "ws://localhost/wisp");
        queueMicrotask(() => this.onmessage({ data: new ArrayBuffer(9) }));
      }
      close() {}
    },
    window: {
      $sherpaLoadController: () => ({ SherpaController }),
      BareMux: {},
    },
    navigator: {
      serviceWorker: {
        async register(path, options) {
          registered = { path, options };
          return { active: { state: "activated" } };
        },
      },
    },
    location: { protocol: "http:", host: "localhost" },
    BareMux: {
      BareMuxConnection: class {
        constructor(workerPath) {
          assert.equal(workerPath, "/baremux/worker.js");
        }
        async setTransport(path, options) {
          transport = { path, options };
        }
      },
    },
  };
  vm.runInNewContext(await source("proxy-runtime.js"), context);
  context.window.SlipstreamProxy.setEngine("sherpa");
  const frame = await context.window.SlipstreamProxy.createFrame("browser");
  assert.equal(registered.path, "/proxy-sherpa/sw.js");
  assert.equal(registered.options.scope, "/proxy-sherpa/");
  assert.equal(configuration.prefix, "/proxy-sherpa/");
  assert.deepEqual(
    JSON.parse(JSON.stringify(configuration.files)),
    {
      all: "/sherpa/sherpa.all.js",
      sync: "/sherpa/sherpa.sync.js",
      wasm: "/sherpa/sherpa.wasm.wasm",
    },
  );
  assert.equal(initialized, 1);
  assert.equal(transport.path, "/js/transport.mjs");
  assert.equal(transport.options[0].wisp, "ws://localhost/wisp");
  assert.equal(frame.go("https://example.com"), "https://example.com");
  assert.equal(frame.back(), "back");
  assert.equal(frame.forward(), "forward");
  assert.equal(frame.reload(), "reload");
  assert.equal(context.window.SlipstreamProxy.getEngine(), "sherpa");
});

test("proxy can initialize Ultraviolet and navigate encoded frames", async () => {
  let registered;
  let transport;
  const frameListeners = {};
  const frameEvents = [];
  const childListeners = {};
  const frame = {
    contentWindow: {
      location: {
        pathname: "/uv/service/",
        reload() { return "reload"; },
      },
      history: {
        back() { return "back"; },
        forward() { return "forward"; },
      },
      addEventListener(type, listener) {
        childListeners[type] = listener;
      },
    },
    addEventListener(type, listener) {
      frameListeners[type] = listener;
    },
  };
  const context = {
    setTimeout,
    clearTimeout,
    WebSocket: class {
      constructor(url) {
        assert.equal(url, "ws://localhost/wisp");
        queueMicrotask(() => this.onmessage({ data: new ArrayBuffer(9) }));
      }
      close() {}
    },
    window: {
      Ultraviolet: {},
      "__uv$config": {
        prefix: "/uv/service/",
        encodeUrl: encodeURIComponent,
        decodeUrl: decodeURIComponent,
      },
      BareMux: {},
    },
    navigator: {
      serviceWorker: {
        controller: { scriptURL: "http://localhost/sw.js" },
        async register(path, options) {
          registered = { path, options };
          return {};
        },
      },
    },
    location: { protocol: "http:", host: "localhost" },
    BareMux: {
      BareMuxConnection: class {
        constructor(workerPath) {
          assert.equal(workerPath, "/baremux/worker.js");
        }
        async setTransport(path, options) {
          transport = { path, options };
        }
      },
    },
  };
  vm.runInNewContext(await source("proxy-runtime.js"), context);
  context.window.SlipstreamProxy.setEngine("ultraviolet");
  const client = await context.window.SlipstreamProxy.createFrame(frame);
  assert.deepEqual(JSON.parse(JSON.stringify(registered)), {
    path: "/sw.js",
    options: { scope: "/", updateViaCache: "none" },
  });
  assert.equal(transport.path, "/epoxy/index.mjs");
  assert.equal(transport.options[0].wisp, "ws://localhost/wisp");
  assert.equal(client.go("https://example.com"), "https://example.com");
  assert.equal(frame.src, "/uv/service/https%3A%2F%2Fexample.com");
  client.addEventListener("urlchange", (event) => frameEvents.push(event.url));
  frame.contentWindow.location.pathname =
    "/uv/service/https%3A%2F%2Fexample.com%2Fpage";
  frameListeners.load();
  assert.deepEqual(frameEvents, ["https://example.com/page"]);
  assert.equal(client.back(), "back");
  assert.equal(client.forward(), "forward");
  assert.equal(client.reload(), "reload");
  assert.equal(typeof childListeners.popstate, "function");
  assert.equal(context.window.SlipstreamProxy.getEngine(), "ultraviolet");
});

test("proxy reports the asset URL when an engine script fails to load", async () => {
  const context = {
    setTimeout,
    clearTimeout,
    window: {},
    navigator: { serviceWorker: {} },
    document: {
      createElement() {
        return { remove() {} };
      },
      head: {
        appendChild(script) {
          queueMicrotask(script.onerror);
        },
      },
    },
  };
  vm.runInNewContext(await source("proxy-runtime.js"), context);
  context.window.SlipstreamProxy.setEngine("ultraviolet");
  await assert.rejects(
    context.window.SlipstreamProxy.createFrame("browser"),
    /Could not load browser engine asset \/uv\/uv\.bundle\.js/,
  );
});

function rowFixture() {
  const animations = [];
  const track = {
    children: [],
    get firstElementChild() {
      return this.children[0];
    },
    get lastElementChild() {
      return this.children.at(-1);
    },
    append(node) {
      this.children.push(node);
      node.track = this;
    },
    prepend(node) {
      this.children.unshift(node);
      node.track = this;
    },
    animate(keyframes) {
      let resolve, reject;
      const finished = new Promise((a, b) => {
        resolve = a;
        reject = b;
      });
      const animation = {
        finished,
        keyframes,
        playState: "running",
        pause() {
          this.playState = "paused";
        },
        play() {
          this.playState = "running";
        },
        cancel() {
          this.playState = "idle";
          reject(new Error("cancelled"));
        },
        complete: resolve,
      };
      animations.push(animation);
      return animation;
    },
  };
  const tile = () => ({
    offsetWidth: 160,
    remove() {
      this.track.children.splice(this.track.children.indexOf(this), 1);
    },
  });
  for (let i = 0; i < 3; i++) track.append(tile());
  const element = { querySelector: () => track, isConnected: true };
  return { track, tile, element, animations };
}

test("continuous row recycles without changing card count and restarts after reset", async () => {
  const previous = globalThis.getComputedStyle;
  globalThis.getComputedStyle = () => ({ gap: "18px" });
  try {
    const fixture = rowFixture();
    let paused = false;
    const row = new HomeRow(fixture.element, {
      right: false,
      choose: () => ({ id: "new" }),
      tile: fixture.tile,
      paused: () => paused,
    });
    row.start();
    assert.equal(fixture.track.children.length, 4);
    paused = true;
    row.sync();
    assert.equal(row.travel.playState, "paused");
    paused = false;
    row.sync();
    assert.equal(row.travel.playState, "running");
    fixture.animations[0].complete();
    await Promise.resolve();
    assert.equal(fixture.animations.length, 2);
    assert.equal(fixture.track.children.length, 4);
    row.reset();
    await Promise.resolve();
    assert.equal(row.travel, null);
    assert.equal(fixture.track.children.length, 3);
    row.start();
    assert.equal(fixture.track.children.length, 4);
    row.dispose();
    await Promise.resolve();
    assert.equal(fixture.track.children.length, 3);
    row.start();
    assert.equal(row.travel, null);
  } finally {
    globalThis.getComputedStyle = previous;
  }
});

test("profile uploads reject unsupported or oversized pictures before decoding", async () => {
  const { validateProfilePicture } = await import("../js/profile-picture.mjs");
  assert.doesNotThrow(() =>
    validateProfilePicture({ type: "image/png", size: 8 * 1024 * 1024 }),
  );
  assert.throws(
    () => validateProfilePicture({ type: "image/gif", size: 1 }),
    /JPG, PNG or WebP/,
  );
  assert.throws(
    () =>
      validateProfilePicture({ type: "image/png", size: 8 * 1024 * 1024 + 1 }),
    /8 MB/,
  );
});

test("avatar cosmetics preserve ownership, charge coins once, and equip safely", async () => {
  const {
    createAvatarSettings,
    equipCosmetic,
    purchaseCosmetic,
  } = await import("../js/profile-picture.mjs");
  const profile = { coins: 120 };
  const settings = createAvatarSettings(profile);
  assert.deepEqual(settings.owned, [
    "avatar-orbit",
    "background-midnight",
    "frame-none",
    "accessory-none",
  ]);
  assert.equal(purchaseCosmetic(profile, "avatar-fox").ok, true);
  assert.equal(profile.coins, 0);
  assert.equal(purchaseCosmetic(profile, "avatar-fox").reason, "owned");
  assert.equal(purchaseCosmetic(profile, "frame-gold").reason, "insufficient");
  equipCosmetic(profile.avatarSettings, "avatar-fox");
  assert.equal(profile.avatarSettings.template, "avatar-fox");
  assert.equal(profile.avatarSettings.source, "built-in");
  assert.throws(
    () => equipCosmetic(profile.avatarSettings, "frame-gold"),
    /Unlock this cosmetic/,
  );
  assert.equal(
    createAvatarSettings({
      avatarSettings: { owned: ["not-a-cosmetic"], template: "not-a-cosmetic" },
    }).template,
    "avatar-orbit",
  );
  const legacy = createAvatarSettings({
    avatarUrl: "data:image/webp;base64,AAAA",
  });
  assert.equal(legacy.source, "upload");
  assert.equal(legacy.upload, "data:image/webp;base64,AAAA");
  assert.equal(
    createAvatarSettings({
      avatarSettings: {
        source: "upload",
        upload: "https://example.invalid/avatar.png",
      },
    }).source,
    "built-in",
  );
});

test("game launches award local cosmetic coins without changing XP progression", async () => {
  const context = {
    window: { dispatchEvent() {} },
    localStorage: {
      getItem() {
        return null;
      },
      setItem() {},
    },
    CustomEvent: class {},
  };
  vm.runInNewContext(await source("storage.js"), context);
  context.window.UBGStore.addHistory("Runner");
  assert.equal(context.window.UBGStore.get().profile.coins, 15);
  assert.equal(context.window.UBGStore.get().profile.xp, 10);
  context.window.UBGStore.addHistory("Runner");
  assert.equal(context.window.UBGStore.get().profile.coins, 30);
  assert.equal(context.window.UBGStore.get().profile.xp, 20);
});

test("storage reports write failure to callers without breaking state notifications", async () => {
  let notifications = 0;
  const context = {
    window: {
      dispatchEvent() {
        notifications++;
      },
    },
    localStorage: {
      getItem() {
        return null;
      },
      setItem() {
        throw new Error("quota");
      },
    },
    CustomEvent: class {},
  };
  vm.runInNewContext(await source("storage.js"), context);
  assert.equal(context.window.UBGStore.save(), false);
  assert.equal(notifications, 1);
});

test("closing an app during proxy initialization cannot reopen it", async () => {
  let release,
    goCalls = 0;
  const elements = {};
  const element = () => ({
    style: {},
    classList: { remove() {} },
    hidden: false,
    removeAttribute() {},
    cloneNode() {
      return element();
    },
    replaceWith(next) {
      elements["player-iframe"] = next;
    },
    querySelector() {
      return { hidden: false };
    },
  });
  for (const id of [
    "player-iframe",
    "player-back",
    "player-forward",
    "v-player",
    "player-app-title",
    "player-loader-overlay",
    "player-loader-tip",
  ])
    elements[id] = element();
  const context = {
    document: {
      getElementById: (id) => elements[id],
      addEventListener() {},
      body: { style: {} },
      fullscreenElement: null,
    },
    location: { hash: "" },
    window: {
      UBG: { settings: {} },
      SlipstreamProxy: {
        createFrame: () =>
          new Promise((resolve) => {
            release = resolve;
          }),
      },
    },
  };
  vm.runInNewContext(await source("frame-history.js"), context);
  vm.runInNewContext(await source("app-player.js"), context);
  const loading = context.window.SlipstreamAppPlayer.open({
    name: "Test",
    proxy_url: "https://example.com/",
  });
  context.window.SlipstreamAppPlayer.close();
  release({
    go() {
      goCalls++;
    },
    addEventListener() {},
  });
  await loading;
  assert.equal(goCalls, 0);
  assert.equal(context.location.hash, "apps");
  assert.equal(elements["v-player"].hidden, true);
  await context.window.SlipstreamAppPlayer.open({
    name: "Editor",
    app_url: "/apps/editor.html",
  });
  assert.equal(elements["player-iframe"].src, "/apps/editor.html");
});

test("bottom row enters from the left and moves right without a boundary pause", async () => {
  const previous = globalThis.getComputedStyle;
  globalThis.getComputedStyle = () => ({ gap: "18px" });
  try {
    const fixture = rowFixture();
    const row = new HomeRow(fixture.element, {
      right: true,
      choose: () => ({ id: "next" }),
      tile: fixture.tile,
      paused: () => false,
    });
    row.start();
    assert.equal(
      fixture.animations[0].keyframes[0].transform,
      "translateX(-178px)",
    );
    assert.equal(
      fixture.animations[0].keyframes[1].transform,
      "translateX(0px)",
    );
    fixture.animations[0].complete();
    await Promise.resolve();
    assert.equal(fixture.animations.length, 2);
    row.dispose();
  } finally {
    globalThis.getComputedStyle = previous;
  }
});

test("dedicated account page renders independently and retains a visible auth fallback", async () => {
  const [html, app, account, styles, profile] = await Promise.all([
    readFile(new URL("../index.html", import.meta.url), "utf8"),
    source("app.js"),
    source("account-page.js"),
    readFile(new URL("../css/account-page.css", import.meta.url), "utf8"),
    source("profile.js"),
  ]);
  assert.match(html, /css\/account-page\.css\?v=1/);
  assert.ok(html.indexOf("js/account-page.js?v=1") < html.indexOf("js/app.js?v=5"));
  assert.match(app, /TardigradeAccountPage\.render\(rest \|\| 'signin'\)/);
  assert.match(app, /Account page renderer failed/);
  assert.match(app, /account-fallback-form/);
  assert.match(account, /window\.TardigradeAccountPage = \{ render: render \}/);
  assert.match(account, /auth\.signInWithPassword/);
  assert.match(account, /auth\.signUp/);
  assert.match(account, /auth\.signOut/);
  assert.match(account, /p-account-password-toggle/);
  assert.match(styles, /#v-account \.account-page-grid/);
  assert.match(styles, /#v-account \.account-auth-panel/);
  assert.doesNotMatch(profile, /function renderAccountPage/);
  assert.doesNotMatch(profile, /renderAccount:/);
});
