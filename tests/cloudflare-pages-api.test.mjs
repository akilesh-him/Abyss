import { test } from "node:test";
import assert from "node:assert/strict";
import { onRequest } from "../functions/api/ai/[[path]].js";

test("Cloudflare Pages AI model route always responds with JSON", async () => {
  const response = await onRequest({
    request: new Request("https://tardigrade-fr.pages.dev/api/ai/models"),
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
    request: new Request("https://tardigrade-fr.pages.dev/api/ai/models", {
      headers: { Origin: "https://example.com" },
    }),
    env: {},
  });
  assert.equal(blocked.status, 403);
  assert.match(blocked.headers.get("content-type"), /application\/json/);

  const unknown = await onRequest({
    request: new Request("https://tardigrade-fr.pages.dev/api/ai/other"),
    env: {},
  });
  assert.equal(unknown.status, 404);
  assert.match(unknown.headers.get("content-type"), /application\/json/);
});
