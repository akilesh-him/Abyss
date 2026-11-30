import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { aiPolicy } from "../static/ai/ai-policy.mjs";
import { parseScreenGuidance } from "../static/ai/ai-screen-guide.mjs";

test("screen guidance parses bounded target markers and leaves readable steps", () => {
  assert.deepEqual(
    parseScreenGuidance(
      "1. Open Settings.\n[[TARGET:1:Settings:42:58]]\n[[TARGET:2:Save changes:101:40]]",
    ),
    {
      text: "1. Open Settings.",
      targets: [{ number: 1, label: "Settings", x: 42, y: 58 }],
    },
  );
});

test("screen sharing supports only models explicitly marked as vision capable", () => {
  assert.ok(aiPolicy.models.some((model) => model.provider === "workers" && model.supportsVision));
  assert.ok(aiPolicy.models.some((model) => model.provider === "groq" && model.id === "qwen/qwen3.8-27b" && model.supportsVision));
  assert.ok(aiPolicy.models.some((model) => model.id === "google/gemini-3.8-flash" && model.supportsVision));
  assert.ok(aiPolicy.models.some((model) => model.id === "anthropic/claude-sonnet-4" && model.supportsVision));
  assert.ok(aiPolicy.models.filter((model) => model.provider === "groq" && model.id !== "qwen/qwen3.8-27b").every((model) => !model.supportsVision));
});

test("screen guide is available from the composer and renders a local guidance overlay", async () => {
  const html = await readFile(new URL("../static/index.html", import.meta.url), "utf8");
  const script = await readFile(new URL("../static/ai/ai.js", import.meta.url), "utf8");
  const formStart = html.indexOf('<form class="ai-compose" id="ai-form">');
  const composer = html.slice(formStart, html.indexOf("</form>", formStart));
  const sidebarStart = html.indexOf('<aside class="ai-chat-sidebar"');
  const sidebarEnd = html.indexOf('<div class="ai-main">', sidebarStart);
  const sidebar = html.slice(sidebarStart, sidebarEnd);
  assert.match(sidebar, /<aside class="ai-usage-panel"/);
  assert.doesNotMatch(html, /ai-screen-guide|Live screen guide|ai-page-tools/);
  assert.match(composer, /id="ai-screen-start"/);
  assert.match(composer, /id="ai-screen-stop"/);
  assert.match(html, /Only silent still frames are sent to the selected AI provider/);
  assert.match(html, /id="ai-screen-preview"/);
  assert.match(html, /id="ai-screen-status"/);
  assert.doesNotMatch(html, /id="ai-screen-task"/);
  assert.match(script, /getDisplayMedia/);
  assert.match(script, /setInterval\(requestScreenGuide, 30000\)/);
  assert.match(script, /renderScreenTargets\(guidance\.targets\)/);
  assert.match(script, /The screen check is taking longer than usual/);
  assert.match(script, /activeRequest\.abort/);
  assert.match(script, /screenStart\.disabled = !aiUnlimited && !snapshot\.remaining/);
  assert.match(script, /dataset\.supportsVision === "true"/);
  assert.match(script, /setEffort\(visionEffort, true\)/);
  assert.match(script, /data\.unlimitedUsage === true/);
  assert.match(script, /if \(!aiUnlimited\) \{\s*try \{\s*var consumed = usage\.consume\(\)/);
  assert.match(script, /Unlimited daily AI prompts for this account/);
});

test("voice features require explicit controls and leave dictation for user review", async () => {
  const html = await readFile(new URL("../static/index.html", import.meta.url), "utf8");
  const script = await readFile(new URL("../static/ai/ai.js", import.meta.url), "utf8");
  assert.match(html, /id="ai-voice-input"[^>]+aria-pressed="false"/);
  assert.match(html, /id="ai-voice-output"[^>]+aria-pressed="false"/);
  assert.match(html, /review the transcript before sending/i);
  assert.match(script, /recognition\.start\(\)/);
  assert.match(script, /input\.value = input\.value\.trim\(\)/);
  assert.match(script, /if \(!voiceOutputEnabled \|\| !window\.speechSynthesis/);
});
