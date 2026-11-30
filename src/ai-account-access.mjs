import {
  AI_DAILY_PROMPT_LIMIT,
  AI_PRO_DAILY_PROMPT_LIMIT,
} from "../static/ai/ai-usage.mjs";

function emailSet(value) {
  return new Set(
    String(value || "")
      .split(",")
      .map((email) => email.trim().toLowerCase())
      .filter(Boolean),
  );
}

function access(configured, plan) {
  return {
    configured,
    unlimitedUsage: plan === "unlimited",
    plan,
    dailyLimit:
      plan === "unlimited"
        ? null
        : plan === "pro"
          ? AI_PRO_DAILY_PROMPT_LIMIT
          : AI_DAILY_PROMPT_LIMIT,
  };
}

export async function getAIAccountAccess(
  accessToken,
  env = process.env,
  fetchImpl = fetch,
) {
  const allowedEmails = emailSet(env.AI_UNLIMITED_EMAILS);
  const proEmails = emailSet(env.AI_PRO_EMAILS);
  const configured = allowedEmails.size > 0 || proEmails.size > 0;
  if (!configured) return access(false, "free");
  if (!accessToken) return access(true, "free");

  const supabaseUrl = env.SUPABASE_URL;
  const supabaseKey = env.SUPABASE_ANON_KEY;
  if (!supabaseUrl || !supabaseKey)
    throw new Error("Supabase account verification is not configured.");

  const base = new URL(supabaseUrl);
  if (base.protocol !== "https:" || base.username || base.password)
    throw new Error("Supabase account verification URL is invalid.");

  const response = await fetchImpl(new URL("/auth/v1/user", base), {
    method: "GET",
    headers: {
      apikey: supabaseKey,
      Authorization: "Bearer " + accessToken,
    },
    signal: AbortSignal.timeout(5000),
  });
  if (response.status === 401 || response.status === 403)
    return access(true, "free");
  if (!response.ok)
    throw new Error("Supabase could not verify the account session.");

  const user = await response.json();
  const confirmed = Boolean(user.email_confirmed_at || user.confirmed_at);
  const email =
    confirmed && typeof user.email === "string"
      ? user.email.trim().toLowerCase()
      : "";
  if (!email) return access(true, "free");
  if (allowedEmails.has(email)) return access(true, "unlimited");
  if (proEmails.has(email)) return access(true, "pro");
  return access(true, "free");
}
