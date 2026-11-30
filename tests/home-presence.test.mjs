import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import vm from "node:vm";

test("homepage shows the live Supabase presence count", async () => {
  const [html, script] = await Promise.all([
    readFile(new URL("../static/index.html", import.meta.url), "utf8"),
    readFile(new URL("../static/shared/home-presence.js", import.meta.url), "utf8"),
  ]);
  assert.match(html, /id="home-online-count"/);
  assert.match(html, /<form class="hero-search"[\s\S]*?<\/form>\s*<p class="home-online"/);
  assert.match(html, /<script src="shared\/home-presence\.js"><\/script>/);

  const events = new Map();
  const count = { textContent: "Connecting to live count…" };
  const status = { classList: { added: new Set(), add(name) { this.added.add(name); }, remove(name) { this.added.delete(name); } } };
  let state = {
    one: [{}, {}],
    two: [{}],
  };
  let subscription;
  let channelName;
  let channelConfig;
  const channel = {
    on(type, options, callback) {
      events.set(options.event, callback);
      return this;
    },
    subscribe(callback) {
      subscription = callback;
      return this;
    },
    async track(payload) {
      assert.equal(payload.online, true);
      return "ok";
    },
    presenceState: () => state,
  };
  /* The module arms a watchdog with setTimeout; keep it out of the real timer
     queue so the test neither depends on it nor waits for it. */
  const timers = [];
  const context = {
    console,
    Math,
    Date,
    setTimeout: (callback, delay) => timers.push({ callback, delay }),
    clearTimeout: (id) => { timers[id - 1] = null; },
    window: {
      crypto: { randomUUID: () => "this-tab" },
      UBG_SUPABASE: {
        channel(name, config) {
          channelName = name;
          channelConfig = config;
          return channel;
        },
      },
    },
    document: {
      getElementById(id) {
        return id === "home-online-count" ? count : status;
      },
    },
  };

  vm.runInNewContext(script, context);
  assert.equal(channelName, "abyss-home-online");
  assert.equal(channelConfig.config.presence.key, "this-tab");
  subscription("SUBSCRIBED");
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(count.textContent, "3 people on Abyss");
  assert.equal(status.classList.added.has("unavailable"), false);

  state = { one: [{}] };
  events.get("sync")();
  assert.equal(count.textContent, "1 person on Abyss");
});

test("homepage shows an unavailable state if Supabase is not configured", async () => {
  const script = await readFile(new URL("../static/shared/home-presence.js", import.meta.url), "utf8");
  const count = { textContent: "" };
  const classes = new Set();
  const context = {
    window: {},
    document: {
      getElementById(id) {
        return id === "home-online-count"
          ? count
          : { classList: { add: name => classes.add(name) } };
      },
    },
  };

  vm.runInNewContext(script, context);
  assert.equal(count.textContent, "Live count unavailable");
  assert.equal(classes.has("unavailable"), true);
});
