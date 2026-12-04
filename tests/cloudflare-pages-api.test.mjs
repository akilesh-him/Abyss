import { test } from "node:test";
import assert from "node:assert/strict";
import { onRequest } from "../functions/api/ai/[[path]].js";
import { onRequest as roblox } from "../functions/api/roblox/[[path]].js";
import {
  AI_PAGES_ORIGIN,
  SURGE_MIRROR_HOSTS,
  getAIAPIURL,
} from "../static/ai/ai-api-config.mjs";
import { createRandomMirrorHosts } from "../tools/add-surge-mirrors.mjs";

test("Cloudflare Pages AI model route always responds with JSON", async () => {
  const response = await onRequest({
    request: new Request("https://abyss-fr.pages.dev/api/ai/models"),
    env: {},
  });

  assert.equal(response.status, 200);
  assert.match(response.headers.get("content-type"), /application\/json/);
  assert.deepEqual(await response.json(), {
    models: [],
    warnings: [],
    defaultModel: null,
  });
});

test("Cloudflare Pages AI routes reject other origins and unknown paths as JSON", async () => {
  const blocked = await onRequest({
    request: new Request("https://abyss-fr.pages.dev/api/ai/models", {
      headers: { Origin: "https://example.com" },
    }),
    env: {},
  });
  assert.equal(blocked.status, 403);
  assert.match(blocked.headers.get("content-type"), /application\/json/);

  const unknown = await onRequest({
    request: new Request("https://abyss-fr.pages.dev/api/ai/other"),
    env: {},
  });
  assert.equal(unknown.status, 404);
  assert.match(unknown.headers.get("content-type"), /application\/json/);
});

test("Surge mirrors use the Pages AI API and pass CORS preflight", async () => {
  assert.ok(SURGE_MIRROR_HOSTS.length > 0);
  assert.equal(SURGE_MIRROR_HOSTS.length, new Set(SURGE_MIRROR_HOSTS).size);
  /* Mirrors are named abyss-cc-<adj>-<noun>-<adj>-<noun>.surge.sh. */
  assert.ok(SURGE_MIRROR_HOSTS.every((host) => /^abyss-cc(?:-[a-z]+){4}\.surge\.sh$/.test(host)));
  assert.equal(
    getAIAPIURL("/api/ai/models", SURGE_MIRROR_HOSTS[0]),
    `${AI_PAGES_ORIGIN}/api/ai/models`,
  );
  assert.equal(getAIAPIURL("/api/ai/models", "abyss-fr.pages.dev"), "/api/ai/models");

  const origin = `https://${SURGE_MIRROR_HOSTS[0]}`;
  const preflight = await onRequest({
    request: new Request(`${AI_PAGES_ORIGIN}/api/ai`, {
      method: "OPTIONS",
      headers: {
        Origin: origin,
        "Access-Control-Request-Method": "POST",
        "Access-Control-Request-Headers": "content-type",
      },
    }),
    env: {},
  });
  assert.equal(preflight.status, 204);
  assert.equal(preflight.headers.get("Access-Control-Allow-Origin"), origin);
  assert.match(preflight.headers.get("Access-Control-Allow-Headers"), /Content-Type/i);

  const models = await onRequest({
    request: new Request(`${AI_PAGES_ORIGIN}/api/ai/models`, {
      headers: { Origin: origin },
    }),
    env: {},
  });
  assert.equal(models.status, 200);
  assert.equal(models.headers.get("Access-Control-Allow-Origin"), origin);
  assert.match(models.headers.get("content-type"), /application\/json/);
});

test("random mirror generation adds unique four-word domains", () => {
  const hosts = createRandomMirrorHosts(SURGE_MIRROR_HOSTS, 5);
  assert.equal(hosts.length, SURGE_MIRROR_HOSTS.length + 5);
  assert.equal(hosts.length, new Set(hosts).size);
  assert.ok(hosts.slice(-5).every((host) => /^abyss-cc(?:-[a-z]+){4}\.surge\.sh$/.test(host)));
});

test("Cloudflare Pages Roblox routes default to the shipped webport", async () => {
  const launch = await roblox({
    request: new Request(`${AI_PAGES_ORIGIN}/api/roblox/launch?id=4483381587`),
    env: {},
  });
  assert.equal(launch.status, 302);
  const location = new URL(launch.headers.get("location"), AI_PAGES_ORIGIN);
  assert.equal(location.pathname, "/roblox/webport/");
  assert.equal(location.searchParams.get("placeId"), "4483381587");
  assert.equal(
    location.searchParams.get("wisp"),
    "wss://khan-academy-v8py.onrender.com/wisp/",
  );

  const games = await roblox({
    request: new Request(`${AI_PAGES_ORIGIN}/api/roblox/games`),
    env: {},
  });
  assert.equal(games.status, 200);
  assert.equal((await games.json()).webport.url, "https://khan-academy-v8py.onrender.com");
});

test("Cloudflare Pages AI preflight rejects origins outside the approved mirrors", async () => {
  const response = await onRequest({
    request: new Request(`${AI_PAGES_ORIGIN}/api/ai`, {
      method: "OPTIONS",
      headers: { Origin: "https://not-a-mirror.surge.sh" },
    }),
    env: {},
  });
  assert.equal(response.status, 403);
  assert.equal(response.headers.get("Access-Control-Allow-Origin"), null);
});
