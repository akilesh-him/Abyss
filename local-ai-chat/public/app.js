/* Abyss Local AI — WebLLM in the browser.
 *
 * No API key, login, server or build step. The model is loaded from the MLC
 * CDN by @mlc-ai/web-llm and cached by the browser; inference runs on WebGPU.
 */
const CDN = "https://esm.run/@mlc-ai/web-llm";
const MODELS = new Map([
  ["Qwen2.5-3B-Instruct-q4f16_1-MLC", { label: "Qwen 2.5 · 3B" }],
  ["Llama-3.2-3B-Instruct-q4f16_1-MLC", { label: "Llama 3.2 · 3B" }],
  ["SmolLM2-1.7B-Instruct-q4f16_1-MLC", { label: "SmolLM2 · 1.7B" }],
]);
const SYSTEM_PROMPT =
  "You are Abyss Local AI, a concise, friendly assistant running entirely in the user's browser. " +
  "Answer clearly, use Markdown when it helps, and never claim to have sent data anywhere. " +
  "If you are unsure, say so. Keep most answers focused unless the user asks for depth.";

const $ = (id) => document.getElementById(id);
const els = {
  model: $("model-select"),
  clear: $("clear-chat"),
  status: $("engine-status"),
  notice: $("webgpu-notice"),
  panel: $("download-panel"),
  title: $("download-title"),
  detail: $("download-detail"),
  load: $("load-model"),
  bar: $("download-bar"),
  percent: $("download-percent"),
  progress: document.querySelector(".progress-track"),
  downloadStatus: $("download-status"),
  log: $("chat-log"),
  empty: $("empty-state"),
  composer: $("composer"),
  prompt: $("prompt"),
  send: $("send"),
  stop: $("stop"),
};

const state = {
  engine: null,
  webllm: null,
  model: "Qwen2.5-3B-Instruct-q4f16_1-MLC",
  history: [{ role: "system", content: SYSTEM_PROMPT }],
  generating: false,
  stopRequested: false,
  loaded: false,
  loading: false,
};

function setStatus(text, kind = "idle") {
  els.status.textContent = text;
  els.status.dataset.state = kind;
}

function setProgress(value, label) {
  const progress = Math.max(0, Math.min(1, Number(value) || 0));
  const percent = Math.round(progress * 100);
  els.bar.style.width = percent + "%";
  els.percent.textContent = percent + "%";
  if (els.progress) els.progress.setAttribute("aria-valuenow", String(percent));
  if (label) els.downloadStatus.textContent = label;
}

function setComposer(enabled) {
  els.prompt.disabled = !enabled;
  els.send.disabled = !enabled || state.generating;
  if (enabled) els.prompt.focus();
}

function setGenerating(generating) {
  state.generating = generating;
  els.stop.hidden = !generating;
  els.model.disabled = generating || state.loading;
  els.clear.disabled = generating;
  els.send.disabled = !state.loaded || generating;
  els.prompt.disabled = !state.loaded || generating;
}

function showNotice(title, body, small) {
  const heading = els.notice.querySelector("h2");
  const copy = els.notice.querySelectorAll("p");
  if (heading) heading.textContent = title;
  if (copy[0]) copy[0].textContent = body;
  if (copy[1] && small != null) copy[1].textContent = small;
  els.notice.hidden = false;
  els.panel.hidden = true;
  els.composer.hidden = true;
  setStatus("WebGPU unavailable", "error");
}

function escapeHtml(value) {
  return String(value ?? "").replace(/[&<>"']/g, (character) => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;",
  }[character]));
}

function safeHref(raw) {
  try {
    const url = new URL(raw, location.href);
    return ["http:", "https:", "mailto:"].includes(url.protocol) ? url.href : null;
  } catch {
    return null;
  }
}

function inlineMarkdown(text) {
  const tokens = [];
  let source = String(text);
  source = source.replace(/`([^`\n]+)`/g, (_, code) => {
    tokens.push('<code>' + escapeHtml(code) + "</code>");
    return "\u0000T" + (tokens.length - 1) + "\u0000";
  });
  source = source.replace(/\[([^\]]+)\]\(([^)\s]+)\)/g, (_, label, href) => {
    const safe = safeHref(href);
    tokens.push(
      safe
        ? '<a href="' + escapeHtml(safe) + '" target="_blank" rel="noopener noreferrer">' + escapeHtml(label) + "</a>"
        : escapeHtml(label),
    );
    return "\u0000T" + (tokens.length - 1) + "\u0000";
  });
  source = escapeHtml(source)
    .replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>")
    .replace(/__([^_]+)__/g, "<strong>$1</strong>")
    .replace(/~~([^~]+)~~/g, "<del>$1</del>")
    .replace(/(^|[^*])\*([^*\n]+)\*(?!\*)/g, "$1<em>$2</em>")
    .replace(/(^|[^_])_([^_\n]+)_(?!_)/g, "$1<em>$2</em>");
  return source.replace(/\u0000T(\d+)\u0000/g, (_, index) => tokens[Number(index)] || "");
}

function renderMarkdown(markdown) {
  const codeBlocks = [];
  let source = String(markdown || "").replace(
    /```([a-z0-9_+-]*)\s*\n?([\s\S]*?)```/gi,
    (_, language, code) => {
      const safeLanguage = /^[a-z0-9_+-]+$/i.test(language) ? language : "";
      codeBlocks.push(
        '<pre><code' +
          (safeLanguage ? ' class="language-' + safeLanguage + '"' : "") +
          ">" +
          escapeHtml(code.replace(/\s+$/, "")) +
          "</code></pre>",
      );
      return "\n\n\u0000B" + (codeBlocks.length - 1) + "\u0000\n\n";
    },
  );

  const lines = source.split(/\r?\n/);
  const out = [];
  let paragraph = [];
  let list = null;

  function flushParagraph() {
    if (!paragraph.length) return;
    out.push("<p>" + paragraph.map(inlineMarkdown).join("<br>") + "</p>");
    paragraph = [];
  }
  function flushList() {
    if (!list) return;
    out.push("<" + list.type + ">" + list.items.map((item) => "<li>" + inlineMarkdown(item) + "</li>").join("") + "</" + list.type + ">");
    list = null;
  }
  function flushAll() {
    flushParagraph();
    flushList();
  }

  for (const line of lines) {
    const trimmed = line.trim();
    const block = /^\u0000B(\d+)\u0000$/.exec(trimmed);
    if (block) {
      flushAll();
      out.push(codeBlocks[Number(block[1])] || "");
      continue;
    }
    if (!trimmed) {
      flushAll();
      continue;
    }
    const heading = /^(#{1,3})\s+(.+)$/.exec(trimmed);
    if (heading) {
      flushAll();
      const level = heading[1].length;
      out.push("<h" + level + ">" + inlineMarkdown(heading[2]) + "</h" + level + ">");
      continue;
    }
    if (/^(-{3,}|\*{3,}|_{3,})$/.test(trimmed)) {
      flushAll();
      out.push("<hr>");
      continue;
    }
    const quote = /^>\s?(.*)$/.exec(trimmed);
    if (quote) {
      flushAll();
      out.push("<blockquote>" + inlineMarkdown(quote[1]) + "</blockquote>");
      continue;
    }
    const unordered = /^[-*+]\s+(.+)$/.exec(trimmed);
    const ordered = /^\d+[.)]\s+(.+)$/.exec(trimmed);
    if (unordered || ordered) {
      flushParagraph();
      const type = unordered ? "ul" : "ol";
      if (!list || list.type !== type) {
        flushList();
        list = { type, items: [] };
      }
      list.items.push((unordered || ordered)[1]);
      continue;
    }
    flushList();
    paragraph.push(trimmed);
  }
  flushAll();
  return out.join("") || "<p></p>";
}

function makeMessage(role, content, options = {}) {
  const article = document.createElement("article");
  article.className = "message is-" + role + (options.error ? " is-error" : "");
  const avatar = document.createElement("span");
  avatar.className = "avatar";
  avatar.setAttribute("aria-hidden", "true");
  avatar.textContent = role === "user" ? "You" : "AI";
  const bubble = document.createElement("div");
  bubble.className = "bubble";
  if (options.typing) bubble.innerHTML = '<span class="typing" aria-label="Thinking"><i></i><i></i><i></i></span>';
  else bubble.innerHTML = renderMarkdown(content);
  article.append(avatar, bubble);
  return { article, bubble };
}

function appendMessage(role, content, options) {
  if (els.empty) els.empty.hidden = true;
  const message = makeMessage(role, content, options);
  els.log.append(message.article);
  scrollToBottom();
  return message;
}

function scrollToBottom() {
  els.log.scrollTop = els.log.scrollHeight;
}

async function checkWebGPU() {
  if (!("gpu" in navigator)) return false;
  try {
    const adapter = await navigator.gpu.requestAdapter();
    return !!adapter;
  } catch {
    return false;
  }
}

async function loadModel(modelId) {
  if (state.loading || state.generating) return;
  const selected = MODELS.has(modelId) ? modelId : state.model;
  state.model = selected;
  els.model.value = selected;
  try { localStorage.setItem("abyss_local_ai_model", selected); } catch {}
  state.loading = true;
  state.loaded = false;
  els.panel.hidden = false;
  els.empty.hidden = true;
  els.load.disabled = true;
  els.model.disabled = true;
  els.title.textContent = "Downloading " + MODELS.get(selected).label;
  els.detail.textContent = "The model is cached by your browser after this first run. Nothing is uploaded.";
  els.load.textContent = "Loading…";
  setProgress(0, "Contacting the model CDN…");
  setStatus("Loading model", "loading");
  setComposer(false);
  setGenerating(false);

  try {
    if (!state.webllm) state.webllm = await import(CDN);
    if (state.engine && typeof state.engine.unload === "function") {
      try { await state.engine.unload(); } catch {}
      state.engine = null;
    }
    const engine = await state.webllm.CreateMLCEngine(selected, {
      initProgressCallback(report) {
        const progress = Number(report && report.progress);
        setProgress(progress, String((report && report.text) || "Downloading model…"));
      },
    });
    state.engine = engine;
    state.loaded = true;
    state.loading = false;
    setProgress(1, "Model ready. Starting a private session…");
    setStatus("Ready · on-device", "ready");
    els.panel.hidden = true;
    els.empty.hidden = state.history.length > 1;
    els.load.disabled = false;
    els.load.textContent = "Reload model";
    els.model.disabled = false;
    setComposer(true);
    setGenerating(false);
    els.prompt.focus();
  } catch (error) {
    state.loading = false;
    state.loaded = false;
    state.engine = null;
    els.load.disabled = false;
    els.load.textContent = "Retry download";
    els.model.disabled = false;
    els.title.textContent = "The model could not start";
    els.detail.textContent = "Check your connection and WebGPU support, then try again. A smaller model is a good fallback.";
    setProgress(0, error && error.message ? String(error.message) : "Unknown model error.");
    setStatus("Load failed", "error");
    setComposer(false);
  }
}

async function sendMessage() {
  if (!state.loaded || state.generating || !state.engine) return;
  const text = els.prompt.value.trim();
  if (!text) return;
  els.prompt.value = "";
  resizePrompt();
  state.stopRequested = false;
  setGenerating(true);
  appendMessage("user", text);
  state.history.push({ role: "user", content: text });
  let requestMessages = state.history.slice();
  if (requestMessages.length > 17)
    requestMessages = [requestMessages[0], ...requestMessages.slice(-16)];
  const assistant = { role: "assistant", content: "" };
  state.history.push(assistant);
  const message = appendMessage("assistant", "", { typing: true });
  let lastPaint = 0;
  let scheduled = 0;

  function paint(force = false) {
    const now = performance.now();
    if (!force && now - lastPaint < 45) {
      if (!scheduled) scheduled = requestAnimationFrame(() => { scheduled = 0; paint(true); });
      return;
    }
    lastPaint = now;
    message.bubble.innerHTML = renderMarkdown(assistant.content);
    scrollToBottom();
  }

  try {
    const completion = await state.engine.chat.completions.create({
      messages: requestMessages,
      stream: true,
      temperature: 0.7,
      max_tokens: 1024,
    });
    for await (const chunk of completion) {
      if (state.stopRequested) break;
      const delta = chunk && chunk.choices && chunk.choices[0] && chunk.choices[0].delta;
      const content = delta && typeof delta.content === "string" ? delta.content : "";
      if (!content) continue;
      assistant.content += content;
      paint();
    }
    paint(true);
  } catch (error) {
    if (!state.stopRequested) {
      const detail = error && error.message ? error.message : "The model stopped unexpectedly.";
      assistant.content =
        (assistant.content ? assistant.content + "\n\n" : "") +
        "**Generation error:** " + detail;
      message.article.classList.add("is-error");
      message.bubble.innerHTML = renderMarkdown(assistant.content);
    }
  } finally {
    if (scheduled) cancelAnimationFrame(scheduled);
    if (!assistant.content) {
      assistant.content = state.stopRequested ? "Generation stopped." : "The model returned an empty response.";
      message.bubble.innerHTML = renderMarkdown(assistant.content);
    } else {
      message.bubble.innerHTML = renderMarkdown(assistant.content);
    }
    state.generating = false;
    setStatus("Ready · on-device", "ready");
    setGenerating(false);
    setComposer(true);
    scrollToBottom();
    els.prompt.focus();
  }
}

function stopGeneration() {
  if (!state.generating) return;
  state.stopRequested = true;
  try {
    if (state.engine && typeof state.engine.interruptGenerate === "function") state.engine.interruptGenerate();
  } catch {}
  setStatus("Stopping…", "loading");
  setTimeout(() => {
    if (!state.generating) setStatus("Ready · on-device", "ready");
  }, 50);
}

function clearChat() {
  if (state.generating) stopGeneration();
  state.history = [{ role: "system", content: SYSTEM_PROMPT }];
  for (const child of [...els.log.children]) {
    if (child !== els.empty) child.remove();
  }
  els.empty.hidden = false;
  els.prompt.value = "";
  resizePrompt();
  if (state.loaded) {
    setComposer(true);
    setStatus("Ready · on-device", "ready");
  }
  els.prompt.focus();
}

function resizePrompt() {
  els.prompt.style.height = "auto";
  els.prompt.style.height = Math.min(els.prompt.scrollHeight, 160) + "px";
}

function chooseModel() {
  const selected = els.model.value;
  state.model = selected;
  try { localStorage.setItem("abyss_local_ai_model", selected); } catch {}
  if (state.loading) return;
  if (state.loaded) {
    clearChat();
    void loadModel(selected);
  } else {
    setStatus("Ready to download", "idle");
    els.title.textContent = "Download " + MODELS.get(selected).label;
    els.downloadStatus.textContent = "Waiting to start. " + MODELS.get(selected).label + " loads once and is then cached.";
  }
}

function bind() {
  els.composer.addEventListener("submit", (event) => {
    event.preventDefault();
    void sendMessage();
  });
  els.prompt.addEventListener("keydown", (event) => {
    if (event.key === "Enter" && !event.shiftKey) {
      event.preventDefault();
      void sendMessage();
    }
  });
  els.prompt.addEventListener("input", resizePrompt);
  els.load.addEventListener("click", () => void loadModel(els.model.value));
  els.model.addEventListener("change", chooseModel);
  els.stop.addEventListener("click", stopGeneration);
  els.clear.addEventListener("click", clearChat);
  document.querySelectorAll("[data-prompt]").forEach((button) => {
    button.addEventListener("click", () => {
      els.prompt.value = button.dataset.prompt || "";
      resizePrompt();
      els.prompt.focus();
    });
  });
}

async function boot() {
  bind();
  try {
    const saved = localStorage.getItem("abyss_local_ai_model");
    if (saved && MODELS.has(saved)) {
      state.model = saved;
      els.model.value = saved;
    }
  } catch {}
  els.title.textContent = "Download " + MODELS.get(state.model).label;
  els.downloadStatus.textContent = "Waiting to start. " + MODELS.get(state.model).label + " loads once and is then cached.";
  const supported = await checkWebGPU();
  if (!supported) {
    showNotice(
      "WebGPU is not available",
      "This chat runs the model inside your browser. Enable WebGPU or use a current Chrome, Edge, or Safari 18+ on a WebGPU-capable device.",
      "Try updating the browser, enabling hardware acceleration, and reloading. No message is sent anywhere while this notice is shown.",
    );
    return;
  }
  setStatus("Ready to download", "idle");
  setComposer(false);
  els.load.disabled = false;
}

void boot();
