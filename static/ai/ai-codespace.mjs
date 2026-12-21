import { openTerminal } from "./ai-terminal-ui.mjs";

const STORAGE_KEY = "abyss_ai_code_files_v1";
const MAX_FILES = 25;
const MAX_FILE_LENGTH = 250_000;
const STARTER_FILES = {
  "README.md": "# Local code workspace\n\nCreate files, edit them, and ask Abyss AI for help.\n\nFiles are saved in this browser on this device. They are separate from the Linux terminal sandbox and your website source code.\n",
  "main.js": 'console.log("Hello, Abyss!");\n',
};

export function isValidCodeFilename(name) {
  return typeof name === "string" &&
    name.length <= 64 &&
    /^[A-Za-z0-9._-]+$/.test(name) &&
    name !== "." &&
    name !== "..";
}

export function parseCodeFiles(value) {
  try {
    if (value === null || value === "") return { ...STARTER_FILES };
    const parsed = JSON.parse(value);
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return { ...STARTER_FILES };
    const files = {};
    for (const [name, content] of Object.entries(parsed)) {
      if (isValidCodeFilename(name) && typeof content === "string" && content.length <= MAX_FILE_LENGTH) {
        files[name] = content;
      }
      if (Object.keys(files).length >= MAX_FILES) break;
    }
    return files;
  } catch {
    return { ...STARTER_FILES };
  }
}

export function mountCodespace(document, storage) {
  const editor = document.getElementById("ai-code-editor");
  const modeChat = document.getElementById("ai-mode-chat");
  const modeCode = document.getElementById("ai-mode-code");
  const list = document.getElementById("ai-code-file-list");
  const source = document.getElementById("ai-code-source");
  const activeName = document.getElementById("ai-code-active-name");
  const status = document.getElementById("ai-code-save-status");
  const newForm = document.getElementById("ai-code-new-form");
  const newName = document.getElementById("ai-code-new-name");
  const saveButton = document.getElementById("ai-code-save");
  const deleteButton = document.getElementById("ai-code-delete");
  const app = document.getElementById("v-ai");
  const fileSidebar = document.querySelector("#v-ai .ai-chat-sidebar");
  const workspace = document.querySelector("#v-ai .ai-workspace");
  const conversation = document.getElementById("ai-messages");
  const compose = document.getElementById("ai-form");
  const suggestions = document.querySelector("#v-ai .ai-suggestions");
  const terminal = document.getElementById("ai-terminal");
  const terminalStart = document.getElementById("ai-terminal-start");

  if (!editor || !modeChat || !modeCode || !list || !source || !activeName || !status || !newForm || !newName || !saveButton || !deleteButton || !app || !fileSidebar || !workspace || !conversation || !compose || !suggestions || !terminal || !terminalStart) return;

  const explorer = editor.querySelector(".ai-code-explorer");
  const codePane = editor.querySelector(".ai-code-editor-main");
  const newChat = document.getElementById("ai-clear");
  const usagePanel = document.querySelector("#v-ai .ai-usage-panel");
  const sectionTitle = document.querySelector("#v-ai .ai-sidebar-section-title");
  const currentChat = document.getElementById("ai-current-chat");
  const sidebarSpacer = document.querySelector("#v-ai .ai-sidebar-spacer");
  const sidebarFooter = document.querySelector("#v-ai .ai-sidebar-footer");
  const assistant = document.createElement("section");
  assistant.className = "ai-code-assistant";
  assistant.setAttribute("aria-label", "AI assistant");
  if (!explorer || !codePane || !newChat || !usagePanel || !sectionTitle || !currentChat || !sidebarSpacer || !sidebarFooter) return;

  function restoreChatLayout() {
    editor.appendChild(explorer);
    editor.appendChild(codePane);
    assistant.remove();
    workspace.appendChild(conversation);
    workspace.appendChild(compose);
    terminal.hidden = !terminal.dataset.started;
    if (!terminal.hidden) workspace.appendChild(terminal);
    workspace.appendChild(suggestions);
  }

  function showChatMode() {
    app.classList.remove("ai-code-mode");
    app.classList.remove("ai-detector-mode");
    globalThis.window?.dispatchEvent(new Event("aicodemodechange"));
    modeChat.setAttribute("aria-pressed", "true");
    modeCode.setAttribute("aria-pressed", "false");
    const detector = document.getElementById("ai-mode-detector");
    if (detector) detector.setAttribute("aria-pressed", "false");
    const panel = document.getElementById("ai-detector-panel");
    if (panel) panel.hidden = true;
    workspace.hidden = false;
    editor.hidden = true;
    restoreChatLayout();
  }

  function showCodeMode() {
    app.classList.remove("ai-detector-mode");
    app.classList.add("ai-code-mode");
    globalThis.window?.dispatchEvent(new Event("aicodemodechange"));
    modeChat.setAttribute("aria-pressed", "false");
    modeCode.setAttribute("aria-pressed", "true");
    const detector = document.getElementById("ai-mode-detector");
    if (detector) detector.setAttribute("aria-pressed", "false");
    const panel = document.getElementById("ai-detector-panel");
    if (panel) panel.hidden = true;
    workspace.hidden = false;
    editor.hidden = false;
    terminal.hidden = false;
    fileSidebar.insertBefore(explorer, usagePanel);
    workspace.appendChild(codePane);
    assistant.append(conversation, compose);
    workspace.append(assistant, terminal);
    if (selected) source.focus();
  }

  let files;
  try {
    files = parseCodeFiles(storage.getItem(STORAGE_KEY));
  } catch (error) {
    files = { ...STARTER_FILES };
    status.textContent = "Browser storage is unavailable; changes may not persist.";
    console.error("Could not load local code files:", error);
  }
  let selected = Object.keys(files).sort()[0] || null;

  function persist() {
    try {
      const serialized = JSON.stringify(files);
      if (serialized.length > 500_000) throw new Error("The local workspace is full (500 KB maximum).");
      storage.setItem(STORAGE_KEY, serialized);
      status.textContent = "Saved on this device.";
      return true;
    } catch (error) {
      status.textContent = error.message || "Could not save to browser storage.";
      console.error("Could not save local code files:", error);
      return false;
    }
  }

  function renderFiles() {
    list.replaceChildren();
    Object.keys(files).sort().forEach((name) => {
      const button = document.createElement("button");
      button.type = "button";
      button.className = "ai-code-file";
      button.setAttribute("role", "treeitem");
      button.setAttribute("aria-selected", String(name === selected));
      button.textContent = name;
      button.addEventListener("click", () => selectFile(name));
      list.appendChild(button);
    });
  }

  function selectFile(name) {
    selected = name;
    activeName.textContent = name || "No file open";
    source.value = name ? files[name] : "";
    source.disabled = !name;
    deleteButton.disabled = !name;
    renderFiles();
  }

  modeChat.addEventListener("click", () => {
    showChatMode();
  });

  modeCode.addEventListener("click", () => {
    showCodeMode();
  });

  const modeDetector = document.getElementById("ai-mode-detector");
  modeDetector?.addEventListener("click", () => {
    app.classList.remove("ai-code-mode");
    app.classList.add("ai-detector-mode");
    globalThis.window?.dispatchEvent(new Event("aicodemodechange"));
    modeChat.setAttribute("aria-pressed", "false");
    modeCode.setAttribute("aria-pressed", "false");
    modeDetector.setAttribute("aria-pressed", "true");
    const panel = document.getElementById("ai-detector-panel");
    if (panel) panel.hidden = false;
    workspace.hidden = true;
    editor.hidden = true;
    restoreChatLayout();
  });

  terminalStart.addEventListener("click", () => {
    openTerminal().catch((error) => {
      terminal.querySelector(".ai-terminal-status").textContent = error.message || "Terminal could not start.";
    });
  });

  source.addEventListener("input", () => {
    if (!selected) return;
    if (source.value.length > MAX_FILE_LENGTH) {
      source.value = source.value.slice(0, MAX_FILE_LENGTH);
      status.textContent = "Files are limited to 250,000 characters.";
      return;
    }
    files[selected] = source.value;
    persist();
  });

  saveButton.addEventListener("click", () => {
    if (selected) {
      files[selected] = source.value;
      persist();
    }
  });

  newForm.addEventListener("submit", (event) => {
    event.preventDefault();
    const name = newName.value.trim();
    if (!isValidCodeFilename(name)) {
      status.textContent = "Use a simple file name with letters, numbers, dots, dashes, or underscores.";
      newName.focus();
      return;
    }
    if (Object.hasOwn(files, name)) {
      status.textContent = "A file with that name already exists.";
      newName.focus();
      return;
    }
    if (Object.keys(files).length >= MAX_FILES) {
      status.textContent = "The workspace can contain up to 25 files.";
      return;
    }
    files[name] = "";
    selected = name;
    newName.value = "";
    persist();
    selectFile(name);
    source.focus();
  });

  deleteButton.addEventListener("click", () => {
    if (!selected || !window.confirm(`Delete ${selected} from this local workspace?`)) return;
    delete files[selected];
    selected = Object.keys(files).sort()[0] || null;
    persist();
    selectFile(selected);
  });

  renderFiles();
  selectFile(selected);
}

if (typeof document !== "undefined") {
  const startCodespace = () => {
    let storage;
    try {
      storage = window.localStorage;
    } catch (error) {
      storage = {
        getItem() { throw error; },
        setItem() { throw error; },
      };
    }
    mountCodespace(document, storage);
  };
  if (document.readyState === "loading")
    document.addEventListener("DOMContentLoaded", startCodespace);
  else startCodespace();
}
