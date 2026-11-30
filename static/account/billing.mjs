import {
  AI_DAILY_PROMPT_LIMIT,
  AI_PRO_DAILY_PROMPT_LIMIT,
  createAIUsage,
} from "../ai/ai-usage.mjs";
import { getAIAPIURL } from "../ai/ai-api-config.mjs";

const root = document.getElementById("v-billing");
if (root) {
  const plansTab = document.getElementById("billing-tab-plans");
  const usageTab = document.getElementById("billing-tab-usage");
  const plansPanel = document.getElementById("billing-plans-panel");
  const usagePanel = document.getElementById("billing-usage-panel");
  const currentPlan = document.getElementById("billing-current-plan");
  const proCard = root.querySelector(".billing-plan-pro");
  const proBadge = document.getElementById("billing-pro-badge");
  const proPrice = document.getElementById("billing-pro-price");
  const proPriceLabel = document.getElementById("billing-pro-price-label");
  const proCta = document.getElementById("billing-pro-cta");
  const proRenewal = document.getElementById("billing-pro-renewal");
  const proFootnote = document.getElementById("billing-pro-footnote");
  const usageCopy = document.querySelector("#v-billing .billing-usage-copy");

  let plan = "free";
  let accessCheck = 0;
  const usage = createAIUsage(
    window.localStorage,
    undefined,
    AI_DAILY_PROMPT_LIMIT,
  );

  function applyPlan(next) {
    plan = next === "pro" || next === "unlimited" ? next : "free";
    const paid = plan !== "free";
    if (currentPlan) {
      currentPlan.textContent =
        plan === "unlimited" ? "Owner plan" : plan === "pro" ? "Pro plan" : "Free plan";
      currentPlan.classList.toggle("is-pro", paid);
    }
    proCard?.classList.toggle("is-current", paid);
    if (proBadge) {
      proBadge.textContent =
        plan === "pro" ? "YOUR PLAN" : plan === "unlimited" ? "ACTIVE" : "COMING SOON";
    }
    if (proPrice) proPrice.textContent = paid ? "Included" : "—";
    if (proPriceLabel) {
      proPriceLabel.textContent = paid ? "assigned access" : "not available yet";
    }
    if (proCta) {
      proCta.disabled = true;
      proCta.textContent =
        plan === "pro"
          ? "Pro is active on this account"
          : plan === "unlimited"
            ? "Owner access is active"
            : "Pro is coming soon";
    }
    if (proRenewal) {
      proRenewal.textContent = paid
        ? "10× AI allowance is active on this account."
        : "Pro cannot be purchased yet.";
    }
    if (proFootnote) {
      proFootnote.textContent = paid
        ? "Pro access is assigned to this account. No checkout is required."
        : "Pro cannot be purchased yet.";
    }
    if (usageCopy) {
      usageCopy.textContent =
        plan === "unlimited"
          ? "This account has unlimited daily AI prompts."
          : plan === "pro"
            ? "Pro gets 10× the Free allowance: " + AI_PRO_DAILY_PROMPT_LIMIT + " prompts a day instead of " + AI_DAILY_PROMPT_LIMIT + "."
            : "Free accounts get " + AI_DAILY_PROMPT_LIMIT + " prompts a day. Pro gets " + AI_PRO_DAILY_PROMPT_LIMIT + ".";
    }
    usage.setLimit(
      plan === "pro" ? AI_PRO_DAILY_PROMPT_LIMIT : AI_DAILY_PROMPT_LIMIT,
    );
    refreshUsage();
  }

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
    const count = document.getElementById("billing-usage-count");
    const remaining = document.getElementById("billing-usage-remaining");
    const fill = document.getElementById("billing-usage-fill");
    const date = document.getElementById("billing-usage-date");
    if (!count || !remaining || !fill || !date) return;

    if (plan === "unlimited") {
      count.textContent = "Unlimited";
      remaining.textContent = "Unlimited prompts for this account";
      fill.style.width = "100%";
    } else {
      let snapshot = {
        used: 0,
        limit: plan === "pro" ? AI_PRO_DAILY_PROMPT_LIMIT : AI_DAILY_PROMPT_LIMIT,
        remaining: plan === "pro" ? AI_PRO_DAILY_PROMPT_LIMIT : AI_DAILY_PROMPT_LIMIT,
        percent: 0,
      };
      try {
        snapshot = usage.snapshot();
      } catch {}
      count.textContent = snapshot.used + " / " + snapshot.limit;
      remaining.textContent =
        snapshot.remaining +
        (snapshot.remaining === 1 ? " prompt left today" : " prompts left today");
      fill.style.width = snapshot.percent + "%";
    }
    date.textContent = "Usage for " + new Date().toLocaleDateString(undefined, {
      weekday: "long",
      month: "long",
      day: "numeric",
    });
  }

  async function refreshAccess() {
    const check = ++accessCheck;
    const client = window.UBG_SUPABASE;
    if (!client?.auth) {
      applyPlan("free");
      return;
    }
    try {
      const result = await client.auth.getSession();
      if (result.error) throw result.error;
      const token = result.data?.session?.access_token;
      if (!token) {
        if (check === accessCheck) applyPlan("free");
        return;
      }
      const response = await fetch(getAIAPIURL("/api/ai/access"), {
        cache: "no-store",
        headers: { Authorization: "Bearer " + token },
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Could not read the AI plan.");
      if (check !== accessCheck) return;
      applyPlan(
        data.unlimitedUsage === true
          ? "unlimited"
          : data.plan === "pro"
            ? "pro"
            : "free",
      );
    } catch (error) {
      if (check !== accessCheck) return;
      applyPlan("free");
      console.error("Could not read the AI plan:", error);
    }
  }

  plansTab.addEventListener("click", () => showTab("plans"));
  usageTab.addEventListener("click", () => showTab("usage"));
  window.addEventListener("ubgstatechange", refreshUsage);
  window.addEventListener("storage", refreshUsage);
  window.UBG_SUPABASE?.auth?.onAuthStateChange(() => {
    void refreshAccess();
  });
  applyPlan("free");
  void refreshAccess();
}
