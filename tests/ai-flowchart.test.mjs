import { test } from "node:test";
import assert from "node:assert/strict";
import { mountFlowchart } from "../static/ai/ai-flowchart.mjs";

class MockElement {
  constructor(id) {
    this.id = id;
    this.attributes = {};
    this.children = [];
    this.listeners = {};
    this.dataset = {};
    this.value = "";
    this.textContent = "";
    this.hidden = false;
    this.disabled = false;
    this.parentNode = null;
    this.classList = {
      values: new Set(),
      add(value) { this.values.add(value); },
      remove(value) { this.values.delete(value); },
      toggle(value, force) {
        if (force ?? !this.values.has(value)) this.values.add(value);
        else this.values.delete(value);
      }
    };
  }
  addEventListener(type, listener) { this.listeners[type] = listener; }
  appendChild(child) {
    child.remove();
    child.parentNode = this;
    this.children.push(child);
  }
  append(...children) { children.forEach((child) => this.appendChild(child)); }
  replaceChildren(...children) {
    this.children.forEach((child) => { child.parentNode = null; });
    this.children = [];
    children.forEach((child) => this.appendChild(child));
  }
  remove() {
    if (!this.parentNode) return;
    this.parentNode.children = this.parentNode.children.filter((child) => child !== this);
    this.parentNode = null;
  }
  setAttribute(name, value) { this.attributes[name] = value; }
  getAttribute(name) { return this.attributes[name]; }
  querySelector(selector) { return null; }
  querySelectorAll(selector) { return []; }
  fire(type, event = {}) {
    if (this.listeners[type]) return this.listeners[type](event);
  }
}

test("FigJam flowchart mode switches panels and renders flowchart canvas nodes", async () => {
  const elements = new Map();
  const get = (id) => {
    if (!elements.has(id)) elements.set(id, new MockElement(id));
    return elements.get(id);
  };

  const documentMock = {
    getElementById: get,
    createElement: (tag) => new MockElement(tag),
    querySelector: (sel) => {
      if (sel === ".ai-workspace") return get("ai-workspace");
      return null;
    },
    querySelectorAll: () => []
  };

  mountFlowchart(documentMock);

  const flowchartBtn = get("ai-mode-flowchart");
  const flowchartPanel = get("ai-flowchart-panel");
  const input = get("ai-flowchart-input");
  const runBtn = get("ai-flowchart-run");

  input.value = "What's x if x+30=90";
  flowchartBtn.fire("click");

  assert.equal(flowchartPanel.hidden, false);
  assert.equal(flowchartBtn.getAttribute("aria-pressed"), "true");

  runBtn.fire("click");
  const results = get("ai-flowchart-results");
  assert.ok(results.children.length > 0);
});
