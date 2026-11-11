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
    const app = document.getElementById("ubg-root") || document.body;
    app.classList.remove("ai-code-mode");
    globalThis.window?.dispatchEvent(new Event("aicodemodechange"));
    workspace.hidden = true;
    const editor = $("ai-code-editor");
    if (editor) editor.hidden = true;
    panel.hidden = false;
    detector.setAttribute("aria-pressed", "true");
    chat?.setAttribute("aria-pressed", "false");
    code?.setAttribute("aria-pressed", "false");
  });

  function returnToWorkspace() {
    panel.hidden = true;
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

  function updateCount() {
    const textEl = $("ai-detector-text");
    const countEl = $("ai-detector-count");
    if (textEl && countEl) {
      countEl.textContent = `${textEl.value.length.toLocaleString()} characters`;
    }
  }

  document.addEventListener("input", (e) => {
    if (e.target && e.target.id === "ai-detector-text") updateCount();
  });
  document.addEventListener("keyup", (e) => {
    if (e.target && e.target.id === "ai-detector-text") updateCount();
  });

  function render(data, originalText) {
    results.replaceChildren();

    const source = String(originalText || data.text || "");
    const sentenceScores = Array.isArray(data.sentence_scores) ? data.sentence_scores : [];

    let calculatedScore = Number(data.score) || 0;
    if (source.length > 0 && sentenceScores.length > 0) {
      let aiChars = 0;
      for (const s of sentenceScores) {
        const sScore = Number(s.score) || 0;
        if (sScore >= 0.5 && Number.isInteger(s.start) && Number.isInteger(s.end) && s.end > s.start) {
          aiChars += (s.end - s.start);
        }
      }
      if (aiChars > 0) {
        calculatedScore = Math.max(calculatedScore, aiChars / source.length);
      }
    }

    const rawScore = Math.max(0, Math.min(1, calculatedScore)) * 100;
    const score = Math.round(rawScore * 10) / 10;
    const verdictText = data.verdict ||
      (score >= 70 ? "Your Text is Likely AI-generated" : score >= 50 ? "Your Text Has Mixed Signals" : "Your Text is Human written");

    const topVerdict = document.createElement("h2");
    topVerdict.className = "ai-detector-main-verdict";
    topVerdict.textContent = verdictText;
    results.append(topVerdict);

    const summary = document.createElement("div");
    summary.className = "ai-detector-summary";

    const gaugeWrap = document.createElement("div");
    gaugeWrap.className = "ai-detector-gauge";

    const svgNS = "http://www.w3.org/2000/svg";
    const svg = document.createElementNS(svgNS, "svg");
    svg.setAttribute("viewBox", "0 0 200 110");
    svg.setAttribute("class", "ai-detector-gauge-svg");
    svg.setAttribute("style", "width: 180px; height: 100px; display: block; margin: 0 auto;");

    const track = document.createElementNS(svgNS, "path");
    track.setAttribute("d", "M 20 100 A 80 80 0 0 1 180 100");
    track.setAttribute("fill", "none");
    track.setAttribute("stroke", "rgba(255, 255, 255, 0.15)");
    track.setAttribute("stroke-width", "16");
    track.setAttribute("stroke-linecap", "round");
    track.setAttribute("class", "ai-detector-gauge-track");

    const progress = document.createElementNS(svgNS, "path");
    progress.setAttribute("d", "M 20 100 A 80 80 0 0 1 180 100");
    progress.setAttribute("fill", "none");
    progress.setAttribute("stroke", "#8b5cf6");
    progress.setAttribute("stroke-width", "16");
    progress.setAttribute("stroke-linecap", "round");
    progress.setAttribute("class", "ai-detector-gauge-progress");
    const dasharray = 251.2;
    const dashoffset = dasharray - (dasharray * (score / 100));
    progress.setAttribute("stroke-dasharray", String(dasharray));
    progress.setAttribute("stroke-dashoffset", String(dashoffset));

    svg.append(track, progress);

    const gaugeCenter = document.createElement("div");
    gaugeCenter.className = "ai-detector-gauge-center";
    const number = document.createElement("strong");
    number.textContent = `${score}%`;
    const label = document.createElement("span");
    label.textContent = "AI GPT*";
    gaugeCenter.append(number, label);

    gaugeWrap.append(svg, gaugeCenter);
    summary.append(gaugeWrap);
    results.append(summary);

    const analyzedText = String(originalText || data.text || "");
    if (analyzedText) {
      const section = document.createElement("section");
      section.className = "ai-detector-sentences";
      const content = document.createElement("div");
      content.className = "ai-detector-highlighted-text";

      const chars = Array.from(analyzedText);
      const scores = Array.isArray(data.sentence_scores)
        ? [...data.sentence_scores].sort((a, b) => a.start - b.start)
        : [];
      let cursor = 0;

      for (const item of scores) {
        if (!Number.isInteger(item.start) || !Number.isInteger(item.end) ||
            item.start < cursor || item.end <= item.start || item.end > chars.length) continue;

        content.append(document.createTextNode(chars.slice(cursor, item.start).join("")));
        const value = Number(item.score) || 0;

        if (value >= 0.5) {
          const mark = document.createElement("mark");
          mark.className = value >= 0.7 ? "high" : "medium";
          mark.textContent = chars.slice(item.start, item.end).join("");
          mark.title = `AI likelihood: ${Math.round(value * 100)}%`;
          content.append(mark);
        } else {
          content.append(document.createTextNode(chars.slice(item.start, item.end).join("")));
        }
        cursor = item.end;
      }
      content.append(document.createTextNode(chars.slice(cursor).join("")));
      section.append(content);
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
