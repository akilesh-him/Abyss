const $ = (id) => document.getElementById(id);

const detector = $("ai-mode-detector");
const chat = $("ai-mode-chat");
const code = $("ai-mode-code");
const workspace = document.querySelector(".ai-workspace");
const panel = $("ai-detector-panel");

if (detector && workspace && panel) {
  const textTab = $("ai-detector-text-tab");
  const urlTab = $("ai-detector-url-tab");
  const textWrap = $("ai-detector-text-input");
  const urlWrap = $("ai-detector-url-input");
  const textInput = $("ai-detector-text");
  const urlInput = $("ai-detector-url");
  const status = $("ai-detector-status");
  const results = $("ai-detector-results");
  const runButton = $("ai-detector-run");
  let mode = "text";

  detector.addEventListener("click", () => {
    workspace.hidden = true;
    panel.hidden = false;
    detector.setAttribute("aria-pressed", "true");
    chat?.setAttribute("aria-pressed", "false");
    code?.setAttribute("aria-pressed", "false");
  });

  function returnToWorkspace() {
    panel.hidden = true;
    workspace.hidden = false;
    detector.setAttribute("aria-pressed", "false");
  }
  chat?.addEventListener("click", returnToWorkspace);
  code?.addEventListener("click", returnToWorkspace);

  function setMode(next) {
    mode = next;
    const isText = mode === "text";
    textWrap.hidden = !isText;
    urlWrap.hidden = isText;
    textTab.classList.toggle("active", isText);
    urlTab.classList.toggle("active", !isText);
    textTab.setAttribute("aria-pressed", String(isText));
    urlTab.setAttribute("aria-pressed", String(!isText));
    status.textContent = isText ? "Paste text to analyze." : "Enter a public webpage URL.";
  }

  textTab.addEventListener("click", () => setMode("text"));
  urlTab.addEventListener("click", () => setMode("url"));

  $("ai-detector-text")?.addEventListener("input", () => {
    $("ai-detector-count").textContent =
      `${textInput.value.length.toLocaleString()} characters`;
  });

  function render(data, originalText) {
    results.replaceChildren();

    const score = Math.round(Math.max(0, Math.min(1, Number(data.score) || 0)) * 100);
    const summary = document.createElement("div");
    summary.className = "ai-detector-summary";

    const scoreBox = document.createElement("div");
    scoreBox.className = "ai-detector-score";
    const number = document.createElement("strong");
    number.textContent = `${score}%`;
    const label = document.createElement("span");
    label.textContent = "AI likelihood";
    scoreBox.append(number, label);

    const verdict = document.createElement("div");
    verdict.className = "ai-detector-verdict";
    const heading = document.createElement("h3");
    heading.textContent = data.verdict ||
      (score >= 70 ? "Likely AI-generated" : score >= 50 ? "Mixed signals" : "Likely human-written");
    const description = document.createElement("p");
    description.textContent = typeof data.ai_fraction === "number"
      ? `${Math.round(data.ai_fraction * 100)}% estimated AI-generated content`
      : "This result is an estimate.";
    verdict.append(heading, description);
    summary.append(scoreBox, verdict);
    results.append(summary);

    const source = String(originalText || data.text || "");
    if (source) {
      const section = document.createElement("section");
      section.className = "ai-detector-sentences";
      const title = document.createElement("h3");
      title.textContent = "Sentence analysis";
      const content = document.createElement("div");
      content.className = "ai-detector-highlighted-text";

      const chars = Array.from(source);
      const scores = Array.isArray(data.sentence_scores)
        ? [...data.sentence_scores].sort((a, b) => a.start - b.start)
        : [];
      let cursor = 0;

      for (const item of scores) {
        if (!Number.isInteger(item.start) || !Number.isInteger(item.end) ||
            item.start < cursor || item.end <= item.start || item.end > chars.length) continue;

        content.append(document.createTextNode(chars.slice(cursor, item.start).join("")));
        const mark = document.createElement("mark");
        const value = Number(item.score) || 0;
        mark.className = value >= .7 ? "high" : value >= .5 ? "medium" : "low";
        mark.textContent = chars.slice(item.start, item.end).join("");
        mark.title = `AI likelihood: ${Math.round(value * 100)}%`;
        content.append(mark);
        cursor = item.end;
      }
      content.append(document.createTextNode(chars.slice(cursor).join("")));
      section.append(title, content);
      results.append(section);
    }

    if (data.low_confidence) {
      const warning = document.createElement("p");
      warning.className = "ai-detector-warning";
      warning.textContent = "Low confidence: this sample may be too short for a reliable estimate.";
      results.append(warning);
    }

    results.hidden = false;
  }

  runButton.addEventListener("click", async () => {
    const value = (mode === "text" ? textInput.value : urlInput.value).trim();
    if (!value) {
      status.textContent = mode === "text" ? "Paste text first." : "Enter a URL first.";
      return;
    }

    runButton.disabled = true;
    runButton.textContent = "Analyzing…";
    status.textContent = "Analyzing your content…";
    results.hidden = true;

    try {
      const response = await fetch("/api/ai/detect", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(mode === "text" ? { text: value } : { url: value })
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Scan failed.");
      render(data, mode === "text" ? value : data.text);
      status.textContent = "Analysis complete.";
    } catch (error) {
      status.textContent = error.message || "Could not complete the scan.";
    } finally {
      runButton.disabled = false;
      runButton.textContent = "Analyze content";
    }
  });
}
