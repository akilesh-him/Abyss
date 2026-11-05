import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import {
  AI_DAILY_PROMPT_LIMIT,
  createAIUsage,
} from "../js/ai-usage.mjs";

function memoryStorage() {
  const values = new Map();
  return {
    getItem: (key) => values.get(key) ?? null,
    setItem: (key, value) => values.set(key, String(value)),
  };
}

test("daily AI usage increments prompts and enforces the twenty-prompt cap", () => {
  const storage = memoryStorage();
  const usage = createAIUsage(storage, () => new Date(2026, 10, 4, 12));
  assert.equal(usage.snapshot().percent, 0);

  for (let count = 1; count <= AI_DAILY_PROMPT_LIMIT; count++) {
    const result = usage.consume();
    assert.equal(result.allowed, true);
    assert.equal(result.used, count);
    assert.equal(result.percent, count * 5);
  }

  assert.equal(usage.snapshot().remaining, 0);
  assert.equal(usage.consume().allowed, false);
  assert.equal(usage.snapshot().used, AI_DAILY_PROMPT_LIMIT);
});

test("daily AI usage resets on the next local calendar day", () => {
  const storage = memoryStorage();
  let date = new Date(2026, 10, 4, 23, 59);
  const usage = createAIUsage(storage, () => date);
  usage.consume();
  usage.consume();
  date = new Date(2026, 10, 5, 0, 1);
  assert.equal(usage.snapshot().used, 0);
  assert.equal(usage.consume().used, 1);
});

test("AI usage reports browser storage failures instead of bypassing the cap", () => {
  const usage = createAIUsage({
    getItem() {
      throw new Error("storage disabled");
    },
    setItem() {
      throw new Error("storage disabled");
    },
  });
  assert.throws(() => usage.snapshot(), /storage disabled/);
  assert.throws(() => usage.consume(), /storage disabled/);
});

test("AI page exposes its quota meter and blocks prompts after the allowance", async () => {
  const html = await readFile(new URL("../index.html", import.meta.url), "utf8");
  const source = await readFile(new URL("../js/ai.js", import.meta.url), "utf8");
  assert.match(html, /id="ai-usage-progress" max="20"/);
  assert.match(html, /id="ai-usage-percent"/);
  assert.match(source, /var consumed = usage\.consume\(\)/);
  assert.match(source, /if \(!consumed\.allowed\)/);
});
