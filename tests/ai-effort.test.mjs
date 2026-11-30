import test from "node:test";
import assert from "node:assert/strict";
import { AI_EFFORT_LEVELS, assignEffortModels } from "../static/ai/ai-effort.mjs";
import { aiPolicy } from "../static/ai/ai-policy.mjs";

const catalog = [
  { provider: "groq", id: "openai/gpt-oss-20b", supportsTools: true },
  { provider: "workers", id: "@cf/google/gemma-4-26b-a4b-it", supportsTools: true },
  { provider: "workers", id: "@cf/meta/llama-3.3-70b-instruct-fp8-fast", supportsTools: true },
  { provider: "groq", id: "openai/gpt-oss-120b", supportsTools: true },
  { provider: "workers", id: "not-tool-capable", supportsTools: false },
];

test("effort levels map to four distinct tool-capable models when available", () => {
  const choices = assignEffortModels(catalog);
  assert.deepEqual(choices.map((choice) => choice.id), [
    "instant",
    "medium",
    "high",
    "ultrathink",
  ]);
  assert.deepEqual(choices.map((choice) => choice.model.id), [
    "openai/gpt-oss-20b",
    "@cf/google/gemma-4-26b-a4b-it",
    "@cf/meta/llama-3.3-70b-instruct-fp8-fast",
    "openai/gpt-oss-120b",
  ]);
  assert.ok(choices.every((choice) => choice.model.supportsTools));
});

test("effort levels gracefully reuse the available tool-capable model", () => {
  const available = catalog.filter((model) => model.provider === "workers").slice(0, 1);
  const choices = assignEffortModels(available);
  assert.equal(choices.length, 4);
  assert.ok(choices.every((choice) => choice.model === available[0]));
});

test("effort levels have no model when the catalog has no tool-capable options", () => {
  assert.ok(assignEffortModels([{ provider: "workers", id: "text", supportsTools: false }])
    .every((choice) => choice.model === null));
  assert.equal(AI_EFFORT_LEVELS.length, 4);
});

test("the four Vercel effort models are explicitly configured for tool use", () => {
  const ids = [
    "google/gemini-3.8-flash",
    "openai/gpt-6-astra",
    "anthropic/claude-sonnet-4",
    "openai/gpt-6.1-sol",
  ];
  for (const id of ids) {
    assert.equal(
      aiPolicy.models.find((model) => model.provider === "vercel" && model.id === id)
        ?.supportsTools,
      true,
    );
  }
});
