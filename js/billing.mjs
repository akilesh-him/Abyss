import { createAIUsage } from "./ai-usage.mjs";

const root = document.getElementById("v-billing");
if (root) {
  const plansTab = document.getElementById("billing-tab-plans");
  const usageTab = document.getElementById("billing-tab-usage");
  const plansPanel = document.getElementById("billing-plans-panel");
  const usagePanel = document.getElementById("billing-usage-panel");

  function showTab(tab) {
    const showUsage = tab === "usage";
    plansPanel.hidden = showUsage;
    usagePanel.hidden = !showUsage;
    plansTab.classList.toggle("is-active", !showUsage);
    usageTab.classList.toggle("is-active", showUsage);
    plansTab.setAttribute("aria-selected", String(!showUsage));
    usageTab.setAttribute("aria-selected", String(showUsage));
    if (showUsage) refreshUsage();
  }

  function refreshUsage() {
    let snapshot = { used: 0, limit: 20, remaining: 20, percent: 0, date: "" };
    try {
      snapshot = createAIUsage(window.localStorage).snapshot();
    } catch {}
    const count = document.getElementById("billing-usage-count");
    const remaining = document.getElementById("billing-usage-remaining");
    const fill = document.getElementById("billing-usage-fill");
    const date = document.getElementById("billing-usage-date");
    count.textContent = snapshot.used + " / " + snapshot.limit;
    remaining.textContent = snapshot.remaining + " prompts left today";
    fill.style.width = snapshot.percent + "%";
    date.textContent = "Usage for " + new Date().toLocaleDateString(undefined, {
      weekday: "long", month: "long", day: "numeric"
    });
  }

  plansTab.addEventListener("click", () => showTab("plans"));
  usageTab.addEventListener("click", () => showTab("usage"));
  window.addEventListener("ubgstatechange", refreshUsage);
  window.addEventListener("storage", refreshUsage);
  refreshUsage();
}
