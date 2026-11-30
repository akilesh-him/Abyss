import { test } from "node:test";
import assert from "node:assert/strict";
import { createSlipstreamServer } from "../src/server.mjs";
import { getAIAccountAccess } from "../src/ai-account-access.mjs";

const env = {
  AI_UNLIMITED_EMAILS: "owner@example.com, second@example.com",
  AI_PRO_EMAILS: "pro@example.com",
  SUPABASE_URL: "https://project.supabase.co",
  SUPABASE_ANON_KEY: "public-test-key",
};

const free = {
  configured: true,
  unlimitedUsage: false,
  plan: "free",
  dailyLimit: 20,
};
const pro = {
  configured: true,
  unlimitedUsage: false,
  plan: "pro",
  dailyLimit: 200,
};
const unlimited = {
  configured: true,
  unlimitedUsage: true,
  plan: "unlimited",
  dailyLimit: null,
};

test("AI account allowance requires a confirmed matching Supabase user", async () => {
  let request;
  const access = await getAIAccountAccess("session-token", env, async (url, options) => {
    request = { url: String(url), options };
    return Response.json({
      email: "OWNER@example.com",
      email_confirmed_at: "2025-01-01T00:00:00Z",
    });
  });
  assert.deepEqual(access, unlimited);
  assert.equal(request.url, "https://project.supabase.co/auth/v1/user");
  assert.equal(request.options.headers.apikey, "public-test-key");
  assert.equal(request.options.headers.Authorization, "Bearer session-token");
});

test("Pro emails get 10x the Free daily limit", async () => {
  const access = await getAIAccountAccess("token", env, async () =>
    Response.json({
      email: "pro@example.com",
      email_confirmed_at: "2025-01-01T00:00:00Z",
    }),
  );
  assert.deepEqual(access, pro);
});

test("AI account allowance rejects unconfirmed, unlisted, and invalid sessions", async () => {
  const unconfirmed = await getAIAccountAccess("token", env, async () =>
    Response.json({ email: "owner@example.com" }),
  );
  const unlisted = await getAIAccountAccess("token", env, async () =>
    Response.json({
      email: "other@example.com",
      email_confirmed_at: "2025-01-01T00:00:00Z",
    }),
  );
  const invalid = await getAIAccountAccess("token", env, async () =>
    new Response("", { status: 401 }),
  );
  assert.deepEqual(unconfirmed, free);
  assert.deepEqual(unlisted, free);
  assert.deepEqual(invalid, free);
});

test("AI account allowance fails closed when verification configuration is invalid", async () => {
  assert.deepEqual(
    await getAIAccountAccess("", {}),
    {
      configured: false,
      unlimitedUsage: false,
      plan: "free",
      dailyLimit: 20,
    },
  );
  await assert.rejects(
    getAIAccountAccess("token", { ...env, SUPABASE_URL: "http://localhost" }),
    /URL is invalid/,
  );
  await assert.rejects(
    getAIAccountAccess("token", env, async () => new Response("", { status: 503 })),
    /could not verify/,
  );
});

test("AI account access endpoint verifies the bearer session and does not expose identity", async (t) => {
  const previous = {
    emails: process.env.AI_UNLIMITED_EMAILS,
    proEmails: process.env.AI_PRO_EMAILS,
    url: process.env.SUPABASE_URL,
    key: process.env.SUPABASE_ANON_KEY,
  };
  const originalFetch = globalThis.fetch;
  const server = createSlipstreamServer();
  process.env.AI_UNLIMITED_EMAILS = env.AI_UNLIMITED_EMAILS;
  process.env.AI_PRO_EMAILS = env.AI_PRO_EMAILS;
  process.env.SUPABASE_URL = env.SUPABASE_URL;
  process.env.SUPABASE_ANON_KEY = env.SUPABASE_ANON_KEY;
  globalThis.fetch = async (url, options) => {
    if (String(url) === "https://project.supabase.co/auth/v1/user") {
      assert.equal(options.headers.Authorization, "Bearer verified-session");
      return Response.json({
        email: "owner@example.com",
        email_confirmed_at: "2025-01-01T00:00:00Z",
      });
    }
    return originalFetch(url, options);
  };
  server.listen(0, "127.0.0.1");
  await new Promise((resolve) => server.once("listening", resolve));
  t.after(async () => {
    await new Promise((resolve) => server.close(resolve));
    globalThis.fetch = originalFetch;
    for (const [key, value] of Object.entries({
      AI_UNLIMITED_EMAILS: previous.emails,
      AI_PRO_EMAILS: previous.proEmails,
      SUPABASE_URL: previous.url,
      SUPABASE_ANON_KEY: previous.key,
    })) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  });

  const response = await originalFetch(
    "http://127.0.0.1:" + server.address().port + "/api/ai/access",
    { headers: { Authorization: "Bearer verified-session" } },
  );
  assert.deepEqual(await response.json(), unlimited);
});
