import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import {
  isValidCodeFilename,
  mountCodespace,
  parseCodeFiles,
} from "../static/ai/ai-codespace.mjs";
import { getTerminalDimensions } from "../static/ai/ai-terminal-ui.mjs";

class Element {
  constructor() {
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
    };
  }
  addEventListener(type, listener) { this.listeners[type] = listener; }
  appendChild(child) {
    child.remove();
    child.parentNode = this;
    this.children.push(child);
  }
  append(...children) { children.forEach((child) => this.appendChild(child)); }
  insertBefore(child, reference) {
    child.remove();
    child.parentNode = this;
    const index = this.children.indexOf(reference);
    this.children.splice(index < 0 ? this.children.length : index, 0, child);
  }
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
  focus() { this.focused = true; }
  querySelector(selector) { return this.queries?.[selector] || null; }
  fire(type, event = {}) { this.listeners[type](event); }
}

test("local code workspace validates file names and recovers invalid saved data", () => {
  assert.equal(isValidCodeFilename("app.test.js"), true);
  assert.equal(isValidCodeFilename("../app.js"), false);
  assert.equal(isValidCodeFilename("folder/app.js"), false);
  assert.equal(isValidCodeFilename(""), false);
  assert.deepEqual(parseCodeFiles("{broken"), parseCodeFiles(null));
  assert.deepEqual(parseCodeFiles('{"bad/name":"x"}'), {});
  assert.deepEqual(parseCodeFiles("{}"), {});
});

test("terminal dimensions track the dock size within sandbox limits", () => {
  assert.deepEqual(getTerminalDimensions(800, 280), { cols: 99, rows: 16 });
  assert.deepEqual(getTerminalDimensions(0, 0), { cols: 20, rows: 8 });
  assert.deepEqual(getTerminalDimensions(10000, 2000), { cols: 240, rows: 80 });
});

test("Codespaces mode keeps editable files local and retains the AI chat", async () => {
  const ids = [
    "ai-code-editor",
    "ai-mode-chat",
    "ai-mode-code",
    "ai-code-file-list",
    "ai-code-source",
    "ai-code-active-name",
    "ai-code-save-status",
    "ai-code-new-form",
    "ai-code-new-name",
    "ai-code-save",
    "ai-code-delete",
    "v-ai",
    "ai-clear",
    "ai-usage-panel",
    "ai-sidebar-section-title",
    "ai-current-chat",
    "ai-sidebar-spacer",
    "ai-sidebar-footer",
    "ai-code-explorer",
    "ai-code-editor-main",
    "ai-chat-sidebar",
    "ai-workspace",
    "ai-messages",
    "ai-form",
    "ai-suggestions",
    "ai-terminal",
    "ai-terminal-start",
  ];
  const elements = new Map(ids.map((id) => [id, new Element()]));
  const editor = elements.get("ai-code-editor");
  const explorer = elements.get("ai-code-explorer");
  const codePane = elements.get("ai-code-editor-main");
  editor.appendChild(explorer);
  editor.appendChild(codePane);
  const sidebar = elements.get("ai-chat-sidebar");
  const brand = new Element();
  sidebar.append(brand, elements.get("ai-clear"), elements.get("ai-usage-panel"),
    elements.get("ai-sidebar-section-title"), elements.get("ai-current-chat"),
    elements.get("ai-sidebar-spacer"), elements.get("ai-sidebar-footer"));
  const workspace = elements.get("ai-workspace");
  workspace.append(editor, elements.get("ai-messages"), elements.get("ai-form"),
    elements.get("ai-terminal"), elements.get("ai-suggestions"));
  elements.get("ai-code-editor").queries = {
    ".ai-code-explorer": explorer,
    ".ai-code-editor-main": codePane,
  };
  elements.get("ai-terminal").queries = {
    ".ai-terminal-status": new Element(),
  };
  sidebar.queries = {
    ".ai-code-explorer": explorer,
  };
  elements.get("v-ai").queries = {};
  const document = {
    getElementById: (id) => elements.get(id),
    querySelector(selector) {
      const queries = {
        "#v-ai .ai-chat-sidebar": sidebar,
        "#v-ai .ai-workspace": workspace,
        "#v-ai .ai-suggestions": elements.get("ai-suggestions"),
        "#v-ai .ai-usage-panel": elements.get("ai-usage-panel"),
        "#v-ai .ai-sidebar-section-title": elements.get("ai-sidebar-section-title"),
        "#v-ai .ai-sidebar-spacer": elements.get("ai-sidebar-spacer"),
        "#v-ai .ai-sidebar-footer": elements.get("ai-sidebar-footer"),
      };
      return queries[selector] || null;
    },
    createElement: () => new Element(),
  };
  const values = new Map();
  const storage = {
    getItem: (key) => values.get(key) ?? null,
    setItem: (key, value) => values.set(key, value),
  };
  mountCodespace(document, storage);

  const app = elements.get("v-ai");
  const modeCode = elements.get("ai-mode-code");
  modeCode.fire("click");
  assert.equal(editor.hidden, false);
  assert.equal(app.classList.values.has("ai-code-mode"), true);
  assert.equal(modeCode.attributes["aria-pressed"], "true");
  assert.equal(explorer.parentNode, sidebar);
  assert.equal(codePane.parentNode, workspace);
  assert.equal(elements.get("ai-messages").parentNode.className, "ai-code-assistant");
  assert.equal(elements.get("ai-terminal").hidden, false);

  const source = elements.get("ai-code-source");
  source.value = "console.log('saved');";
  source.fire("input");
  const saved = JSON.parse(values.get("abyss_ai_code_files_v1"));
  assert.equal(saved["README.md"], "console.log('saved');");

  const newName = elements.get("ai-code-new-name");
  newName.value = "notes.md";
  elements.get("ai-code-new-form").fire("submit", { preventDefault() {} });
  assert.equal(elements.get("ai-code-active-name").textContent, "notes.md");
  assert.equal(JSON.parse(values.get("abyss_ai_code_files_v1"))["notes.md"], "");

  elements.get("ai-mode-chat").fire("click");
  assert.equal(editor.hidden, true);
  assert.equal(app.classList.values.has("ai-code-mode"), false);
  assert.equal(explorer.parentNode, editor);
  assert.equal(codePane.parentNode, editor);
  assert.equal(elements.get("ai-messages").parentNode, workspace);

  const [html, css] = await Promise.all([
    readFile(new URL("../static/index.html", import.meta.url), "utf8"),
    readFile(new URL("../static/ai/ai.css", import.meta.url), "utf8"),
  ]);
  const [scroll, terminalUi] = await Promise.all([
    readFile(new URL("../static/ai/ai-scroll.mjs", import.meta.url), "utf8"),
    readFile(new URL("../static/ai/ai-terminal-ui.mjs", import.meta.url), "utf8"),
  ]);
  assert.match(html, /id="ai-mode-code"/);
  assert.match(html, /id="ai-code-source"/);
  assert.match(html, /id="ai-terminal-start"/);
  assert.match(html, /class="ai-terminal-stop" hidden/);
  assert.match(html, /src="ai\/ai-codespace\.mjs"/);
  assert.match(css, /#v-ai\.ai-code-mode \.ai-workspace\s*\{[^}]*grid-template-columns: minmax\(0, 1fr\) minmax\(290px, 36%\)/);
  assert.match(css, /#v-ai\.ai-code-mode \.ai-code-explorer\s*\{[^}]*display: flex/);
  assert.match(css, /#v-ai\.ai-code-mode \.ai-terminal\s*\{[^}]*grid-area: 2 \/ 1 \/ 3 \/ 3/);
  assert.match(css, /#v-ai\.ai-code-mode \.ai-terminal\[hidden\]\s*\{\s*display: none/);
  assert.match(css, /body\.ai-active #v-ai\.ai-code-mode \.ai-main \.ai-workspace\s*\{[^}]*width: 100%;\s*max-width: none/);
  assert.match(css, /#v-ai\.ai-code-mode \.ai-workspace\s*\{[^}]*grid-template-rows: minmax\(0, 1fr\) clamp\(190px, 29vh, 320px\)/);
  assert.match(css, /#v-ai\.ai-code-mode \.ai-terminal-screen \.xterm\s*\{\s*height: 100%/);
  assert.match(scroll, /log\.scrollHeight - log\.clientHeight - log\.scrollTop <= 90/);
  assert.match(scroll, /log\.scrollTo\(\{\s*top: log\.scrollHeight/);
  assert.match(terminalUi, /terminal\.write\(text, \(\) => terminal\.scrollToBottom\(\)\)/);
});
