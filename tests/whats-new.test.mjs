import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import vm from "node:vm";

const source = await readFile(new URL("../static/shared/whats-new.js", import.meta.url), "utf8");
/* Derive the expected feed from the module itself: the release notes grow, and
   a hard-coded count/title goes stale every time an entry is added. */
const feed = [
  ...source.matchAll(
    /{\s*id:\s*"([^"]+)",\s*date:\s*"([^"]+)",\s*title:\s*"([^"]+)",\s*message:\s*"((?:[^"\\]|\\.)*)"/g,
  ),
].map((match) => ({
  id: match[1],
  date: match[2],
  title: match[3],
  message: JSON.parse(`"${match[4]}"`),
}));

function createElement() {
  const listeners = {};
  return {
    attributes: {},
    children: [],
    hidden: false,
    textContent: "",
    addEventListener(type, listener) {
      listeners[type] = listener;
    },
    append(...elements) {
      this.children.push(...elements);
    },
    appendChild(element) {
      this.children.push(element);
    },
    replaceChildren() {
      this.children = [];
    },
    setAttribute(name, value) {
      this.attributes[name] = value;
    },
    focus() {
      this.focused = true;
    },
    fire(type, event = {}) {
      listeners[type](event);
    },
  };
}

test("What’s new feed opens, marks updates read, and closes with Escape", () => {
  const elements = new Map([
    ["whats-new-toggle", createElement()],
    ["whats-new-panel", createElement()],
    ["whats-new-close", createElement()],
    ["whats-new-list", createElement()],
    ["whats-new-unread", createElement()],
  ]);
  elements.get("whats-new-panel").hidden = true;
  const storage = new Map();
  let keydown;
  const context = {
    Date,
    document: {
      getElementById: (id) => elements.get(id),
      createElement,
      addEventListener(type, listener) {
        if (type === "keydown") keydown = listener;
      },
    },
    window: {
      UBGUI: {
        ls: (key, fallback) => storage.get(key) ?? fallback,
        lsSet: (key, value) => storage.set(key, value),
      },
    },
  };

  vm.runInNewContext(source, context);

  const toggle = elements.get("whats-new-toggle");
  const panel = elements.get("whats-new-panel");
  const unread = elements.get("whats-new-unread");
  const list = elements.get("whats-new-list");
  assert.ok(feed.length > 1, "the release feed must have entries");
  assert.equal(unread.hidden, false);
  assert.equal(unread.textContent, feed.length > 9 ? "9+" : String(feed.length));
  assert.equal(list.children.length, feed.length);
  assert.equal(list.children[0].children[1].textContent, feed[0].title);
  assert.equal(list.children[0].children[2].textContent, feed[0].message);
  assert.equal(list.children[1].children[1].textContent, feed[1].title);

  toggle.fire("click");
  assert.equal(panel.hidden, false);
  assert.equal(toggle.attributes["aria-expanded"], "true");
  assert.equal(unread.hidden, true);
  assert.equal(storage.get("abyss_whats_new_seen"), feed[0].id);

  keydown({ key: "Escape" });
  assert.equal(panel.hidden, true);
  assert.equal(toggle.focused, true);
});
