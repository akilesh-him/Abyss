/* Guards for the things that silently break a shipped app: an App Store entry
 * whose built-in app id or entry file is gone, a provider that has models in
 * the policy but no credentials branch in resolveModel (it would quietly bill
 * the AI Gateway key instead), and a provider catalog with malformed rows.
 *
 * These are cheap source/JSON reads, so a broken catalogue fails the default
 * test run instead of only showing up as a dead tile in the browser.
 */

import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { existsSync } from "node:fs";

import { aiPolicy } from "../static/ai/ai-policy.mjs";
import { resolveModel } from "../src/ai-service.mjs";

const read = (relative) => readFile(new URL("../" + relative, import.meta.url), "utf8");

const catalog = JSON.parse(await read("static/store/catalog.json"));
const providerCatalog = JSON.parse(await read("static/shared/provider-catalog.json"));
const appSource = await read("static/os/os-apps.mjs");

/* Built-in ids live in a literal array; extracting them keeps this test free of
 * a DOM, which the app module needs at import time. */
const registryBlock = appSource.slice(
  appSource.indexOf("const APPS = ["),
  appSource.indexOf("function findApp"),
);
const builtinIds = new Set(
  [...registryBlock.matchAll(/\{\s*id:\s*"([^"]+)"/g)].map((match) => match[1]),
);

function fileExists(relative) {
  return existsSync(new URL("../" + relative, import.meta.url));
}

test("App Store catalog ids are unique and every app has the fields the UI reads", () => {
  assert.ok(Array.isArray(catalog.apps) && catalog.apps.length > 10);
  const ids = new Set();
  for (const app of catalog.apps) {
    assert.match(app.id, /^[a-z0-9][a-z0-9._:-]{1,80}$/, app.id);
    assert.ok(!ids.has(app.id), "duplicate store id " + app.id);
    ids.add(app.id);
    assert.ok(app.name, app.id + " needs a name");
    assert.ok(app.summary, app.id + " needs a summary");
    assert.ok(["app", "widget", "theme", "shortcut"].includes(app.type), app.id + " type");
    assert.ok(app.icon, app.id + " needs an icon");
    if (app.url) assert.match(app.url, /^https?:\/\//, app.id + " url");
    for (const download of app.downloads || []) {
      assert.ok(download.platform, app.id + " download platform");
      assert.ok(download.file, app.id + " download file");
      assert.match(download.url, /^https?:\/\//, app.id + " download url");
    }
  }
});

test("every built-in app a store entry targets is registered in the shell", () => {
  assert.ok(builtinIds.size >= 8, "the built-in registry should not shrink");
  const builtins = catalog.apps.filter((app) => app.builtin);
  assert.ok(builtins.length > 0, "catalog should expose built-in apps");
  for (const app of builtins) {
    assert.ok(
      builtinIds.has(app.builtin),
      app.id + " opens built-in “" + app.builtin + "”, which is not registered",
    );
  }
});

test("every local entry, widget, theme and screenshot in the catalog exists", () => {
  for (const app of catalog.apps) {
    for (const key of ["entry", "css"]) {
      const value = app[key];
      if (typeof value === "string" && value && !/^https?:\/\//.test(value)) {
        assert.ok(fileExists("static/" + value), app.id + " references missing " + key + " " + value);
      }
    }
    for (const shot of app.screenshots || []) {
      if (typeof shot === "string" && shot && !/^https?:\/\//.test(shot)) {
        assert.ok(fileExists("static/" + shot), app.id + " references missing screenshot " + shot);
      }
    }
    if (/^[\w./-]+\.(png|svg|jpe?g|webp)$/i.test(app.icon) && !/^https?:/.test(app.icon)) {
      assert.ok(fileExists("static/" + app.icon.replace(/^\.?\//, "")), app.id + " icon missing");
    }
  }
});

const providerEnv = {
  CLOUDFLARE_ACCOUNT_ID: "0123456789abcdef0123456789abcdef",
  CLOUDFLARE_API_TOKEN: "cf-token",
  GROQ_API_KEY: "groq-key",
  AI_GATEWAY_API_KEY: "gateway-key",
  COHERE_API_KEY: "cohere-key",
  LLM7_API_KEY: "llm7-key",
  KILO_API_KEY: "kilo-key",
};

const expectedEndpoints = {
  workers: /^https:\/\/api\.cloudflare\.com\/client\/v4\/accounts\//,
  groq: /^https:\/\/api\.groq\.com\/openai\/v1\/chat\/completions$/,
  vercel: /^https:\/\/ai-gateway\.vercel\.sh\/v1\/chat\/completions$/,
  cohere: /^https:\/\/api\.cohere\.com\/v2\/chat\/completions$/,
  llm7: /^https:\/\/api\.llm7\.io\/v1\/chat\/completions$/,
};

test("every provider in the policy resolves to its own endpoint and key", () => {
  const providers = [...new Set(aiPolicy.models.map((model) => model.provider))];
  assert.ok(providers.length >= 5, "provider list should stay broad");
  for (const provider of providers) {
    const model = aiPolicy.models.find((item) => item.provider === provider);
    const resolved = resolveModel({ provider, model: model.id }, providerEnv, aiPolicy.models);
    assert.equal(resolved.endpoint.startsWith("https://"), true, provider + " endpoint must be https");
    assert.ok(resolved.apiKey, provider + " needs a key");
    if (expectedEndpoints[provider]) {
      assert.match(resolved.endpoint, expectedEndpoints[provider], provider + " endpoint");
    }
    if (provider !== "vercel") {
      assert.notEqual(
        resolved.endpoint,
        "https://ai-gateway.vercel.sh/v1/chat/completions",
        provider + " must not fall through to the Vercel gateway",
      );
      assert.notEqual(resolved.apiKey, providerEnv.AI_GATEWAY_API_KEY, provider + " reused the gateway key");
    }
  }
});

test("a provider with no configured key reports itself instead of using another key", () => {
  const env = { AI_GATEWAY_API_KEY: "gateway-key" };
  for (const model of aiPolicy.models) {
    if (model.provider === "vercel") continue;
    assert.throws(
      () => resolveModel({ provider: model.provider, model: model.id }, env, aiPolicy.models),
      /not configured/i,
      model.provider + " should refuse to run without its own key",
    );
  }
});

test("unknown or unfree model selections are rejected", () => {
  assert.throws(
    () => resolveModel({ provider: "nope", model: "nope" }, providerEnv, aiPolicy.models),
    /supported AI model/i,
  );
  assert.throws(
    () => resolveModel({ provider: "vercel", model: "made-up/model" }, providerEnv, aiPolicy.models),
    /supported AI model/i,
  );
});

test("the game provider catalog has unique ids and well-formed rows", () => {
  assert.ok(Array.isArray(providerCatalog.games) && providerCatalog.games.length > 0);
  const ids = new Set();
  for (const game of providerCatalog.games) {
    assert.equal(typeof game.id, "string");
    assert.ok(game.id, "game needs an id");
    assert.ok(!ids.has(game.id), "duplicate provider game id " + game.id);
    ids.add(game.id);
    assert.equal(typeof game.provider, "string");
    assert.ok(game.provider, game.id + " needs a provider");
    assert.ok(game.name, game.id + " needs a name");
    assert.match(game.file, /^https:\/\//, game.id + " file must be an https URL");
    if (game.cover && /^https?:\/\//.test(game.cover)) continue;
    if (game.cover) {
      assert.ok(
        fileExists("static/" + game.cover.replace(/^\.?\//, "")),
        game.id + " references missing local cover " + game.cover,
      );
    }
  }
});
