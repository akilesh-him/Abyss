export async function getAIAccountAccess(
  accessToken,
  env = process.env,
  fetchImpl = fetch,
) {
  const allowedEmails = new Set(
    String(env.AI_UNLIMITED_EMAILS || "")
      .split(",")
      .map((email) => email.trim().toLowerCase())
      .filter(Boolean),
  );
  if (!allowedEmails.size)
    return { configured: false, unlimitedUsage: false };
  if (!accessToken)
    return { configured: true, unlimitedUsage: false };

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
    return { configured: true, unlimitedUsage: false };
  if (!response.ok)
    throw new Error("Supabase could not verify the account session.");

  const user = await response.json();
  const confirmed = Boolean(user.email_confirmed_at || user.confirmed_at);
  return {
    configured: true,
    unlimitedUsage:
      confirmed &&
      typeof user.email === "string" &&
      allowedEmails.has(user.email.trim().toLowerCase()),
  };
}
