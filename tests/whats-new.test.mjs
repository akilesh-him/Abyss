import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import vm from "node:vm";

const source = await readFile(new URL("../js/whats-new.js", import.meta.url), "utf8");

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
  assert.equal(unread.hidden, false);
  assert.equal(unread.textContent, "6");
  assert.equal(list.children.length, 6);
  assert.equal(list.children[0].children[1].textContent, "More room in Browser");
  assert.match(list.children[0].children[2].textContent, /CAPTCHAs clickable/);
  assert.equal(list.children[1].children[1].textContent, "Tardigrades are swimming");
  assert.equal(list.children[2].children[1].textContent, "Adsterra placements");
  assert.equal(list.children[3].children[1].textContent, "Sherpa browser engine");
  assert.equal(list.children[4].children[1].textContent, "Live player count and glass navigation");
  assert.equal(list.children[5].children[1].textContent, "Meet What’s new");

  toggle.fire("click");
  assert.equal(panel.hidden, false);
  assert.equal(toggle.attributes["aria-expanded"], "true");
  assert.equal(unread.hidden, true);
  assert.equal(storage.get("tardigrade_whats_new_seen"), "browser-page-interaction");

  keydown({ key: "Escape" });
  assert.equal(panel.hidden, true);
  assert.equal(toggle.focused, true);
});
