export function mountFlowchart(document) {
  const $ = (id) => document.getElementById(id);
  const flowchartBtn = $("ai-mode-flowchart");
  const chatBtn = $("ai-mode-chat");
  const codeBtn = $("ai-mode-code");
  const detectorBtn = $("ai-mode-detector");
  const workspace = document.querySelector(".ai-workspace");
  const editor = $("ai-code-editor");
  const detectorPanel = $("ai-detector-panel");
  const flowchartPanel = $("ai-flowchart-panel");

  if (!flowchartBtn || !flowchartPanel) return;
  if (flowchartPanel.dataset.mounted === "true") return;
  flowchartPanel.dataset.mounted = "true";

  const channel = typeof BroadcastChannel === "function" ? new BroadcastChannel("abyss_flowchart_sync") : null;
  // Node exposes BroadcastChannel too; an open channel keeps the process alive
  // in tests and non-browser runtimes. `unref` is a no-op where it is absent.
  channel?.unref?.();
  let currentSteps = [];

  function broadcastSteps(steps) {
    currentSteps = steps;
    try {
      channel?.postMessage({ type: "UPDATE_FLOWCHART", steps: steps });
    } catch (e) {}
  }

  function showFlowchartMode() {
    // `ai-code-mode` is toggled on the AI view, not on the document element.
    const aiView = $("v-ai");
    if (aiView) aiView.classList.remove("ai-code-mode");
    globalThis.window?.dispatchEvent(new Event("aicodemodechange"));
    if (workspace) workspace.hidden = true;
    if (editor) editor.hidden = true;
    if (detectorPanel) detectorPanel.hidden = true;
    flowchartPanel.hidden = false;

    flowchartBtn.setAttribute("aria-pressed", "true");
    if (chatBtn) chatBtn.setAttribute("aria-pressed", "false");
    if (codeBtn) codeBtn.setAttribute("aria-pressed", "false");
    if (detectorBtn) detectorBtn.setAttribute("aria-pressed", "false");
  }

  function returnToWorkspace() {
    flowchartPanel.hidden = true;
    flowchartBtn.setAttribute("aria-pressed", "false");
    if (workspace) workspace.hidden = false;
  }

  flowchartBtn.addEventListener("click", showFlowchartMode);
  // Chat is the only mode this panel can hand back to. Code and Detector own
  // their own visibility; listening here made the workspace visible again
  // right after those handlers hid it.
  chatBtn?.addEventListener("click", returnToWorkspace);
  const closeBtn = $("ai-flowchart-close");
  closeBtn?.addEventListener("click", returnToWorkspace);

  const input = $("ai-flowchart-input");
  const runBtn = $("ai-flowchart-run");
  const statusEl = $("ai-flowchart-status");
  const resultsEl = $("ai-flowchart-results");
  const popoutBtn = $("ai-flowchart-popout");

  function escapeHtml(str) {
    return String(str)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  function renderFigJamFlowchart(steps) {
    if (!resultsEl) return;
    resultsEl.replaceChildren();
    broadcastSteps(steps);

    steps.forEach((step, index) => {
      if (index > 0) {
        const line = document.createElement("div");
        line.className = "ai-flowchart-connector-line";
        line.innerHTML = `<span>↓</span>${step.connectionLabel ? `<small style="background:#21262d;padding:2px 6px;border-radius:4px;font-size:10px;color:#8b949e;">${escapeHtml(step.connectionLabel)}</small>` : ""}`;
        resultsEl.appendChild(line);
      }

      if (step.branch && Array.isArray(step.branch)) {
        const branchContainer = document.createElement("div");
        branchContainer.className = "ai-flowchart-branch";
        step.branch.forEach((subStep) => {
          branchContainer.appendChild(createNodeCard(subStep));
        });
        resultsEl.appendChild(branchContainer);
      } else {
        resultsEl.appendChild(createNodeCard(step));
      }
    });
  }

  function createNodeCard(step) {
    const card = document.createElement("article");
    card.className = "ai-flowchart-node";

    if (step.section) {
      const badge = document.createElement("span");
      badge.className = "ai-flowchart-section-badge";
      badge.textContent = step.section;
      card.appendChild(badge);
    }

    if (step.title) {
      const h4 = document.createElement("h4");
      h4.textContent = step.title;
      card.appendChild(h4);
    }

    if (step.content || step.description) {
      const p = document.createElement("p");
      p.innerHTML = escapeHtml(step.content || step.description);
      card.appendChild(p);
    }

    return card;
  }

  function getFigJamSteps(question) {
    const q = question.toLowerCase();
    if (q.includes("x+30=90") || q.includes("x + 30 = 90") || q.includes("x+30")) {
      return [
        { section: "Section 1", title: "User", content: "“What's x if x + 30 = 90? Show me step by step.”" },
        { section: "Section 2", title: "AI", content: "“Sure Thing! Let's isolate x by subtracting 30 from both sides.”" },
        {
          section: "Section 3 & 4",
          branch: [
            { section: "Section 3", title: "Operation", content: "x = 90 - 30" },
            { section: "Section 4", title: "Result", content: "x = 60" }
          ]
        }
      ];
    } else if (q.includes("tree") || q.includes("science") || q.includes("paper")) {
      return [
        { section: "Section 1", title: "User", content: "“hey, make a paper for science about how trees are amazing, then make 1 subagent to review the work, then you make the changes accordingly”" },
        { section: "Section 2", title: "AI", content: "“Sure Thing! Let me make that paper, and create a reviewer subagent.”" },
        {
          section: "Section 3 & 4",
          branch: [
            { section: "Section 3", title: "tool call", content: "subagent_create" },
            { section: "Section 4", title: "file_creation", content: "science_paper.md" }
          ]
        }
      ];
    } else {
      return [
        { section: "Section 1", title: "User", content: `“${question}”` },
        { section: "Section 2", title: "AI", content: "“Analyzing problem and planning step-by-step resolution flowchart.”" },
        {
          section: "Section 3 & 4",
          branch: [
            { section: "Section 3", title: "Step A", content: "Deconstruct input parameters" },
            { section: "Section 4", title: "Step B", content: "Compute final result" }
          ]
        }
      ];
    }
  }

  runBtn?.addEventListener("click", () => {
    const text = input ? input.value.trim() : "What's x if x+30=90";
    if (statusEl) statusEl.textContent = "Rendering FigJam flowchart canvas...";
    const steps = getFigJamSteps(text);
    renderFigJamFlowchart(steps);
    if (statusEl) statusEl.textContent = "FigJam flowchart rendered successfully.";
  });

  popoutBtn?.addEventListener("click", async () => {
    try {
      if (window.documentPictureInPicture && typeof window.documentPictureInPicture.requestWindow === "function") {
        const pipWindow = await window.documentPictureInPicture.requestWindow({ width: 800, height: 600 });
        pipWindow.document.body.style.cssText = "margin:0; background:#0b0f17; color:#f0f6fc; font-family:Inter,system-ui,sans-serif;";
        const iframe = pipWindow.document.createElement("iframe");
        iframe.src = "ai-share.html";
        iframe.style.cssText = "width:100%; height:100%; border:none;";
        pipWindow.document.body.appendChild(iframe);
        return;
      }
    } catch (e) {
      console.error("Document PiP failed, falling back to window.open:", e);
    }
    window.open("ai-share.html", "abyssShare", "width=800,height=600,left=150,top=150,resizable=yes,scrollbars=yes");
  });

  renderFigJamFlowchart(getFigJamSteps("What's x if x+30=90"));
}

if (typeof document !== "undefined") {
  if (document.readyState === "loading")
    document.addEventListener("DOMContentLoaded", () => mountFlowchart(document));
  else mountFlowchart(document);
}
