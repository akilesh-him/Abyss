import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import {
  isGoogleDocsUrl,
  MAX_TYPED_CHARACTERS,
  textCharacters,
  TYPE_INTERVAL_MS,
} from "../src/browser-extension/typing-policy.mjs";
import { createDocsTypingController } from "../src/browser-extension/background.mjs";

test("Docs typing is limited to secure Google Docs document URLs", () => {
  assert.equal(
    isGoogleDocsUrl("https://docs.google.com/document/d/abc123/edit"),
    true,
  );
  assert.equal(
    isGoogleDocsUrl("https://docs.google.com/document/u/0/d/abc123/edit"),
    true,
  );
  assert.equal(isGoogleDocsUrl("https://docs.google.com/spreadsheets/d/id"), false);
  assert.equal(
    isGoogleDocsUrl("https://docs.google.com.attacker.test/document/d/id"),
    false,
  );
  assert.equal(isGoogleDocsUrl("http://docs.google.com/document/d/id"), false);
  assert.equal(isGoogleDocsUrl("not a URL"), false);
});

test("Docs typing uses bounded text and a visible steady pace", () => {
  assert.equal(MAX_TYPED_CHARACTERS, 1800);
  assert.equal(TYPE_INTERVAL_MS, 100);
  assert.deepEqual(textCharacters("A🙂"), ["A", "🙂"]);
});

test("Docs extension has no broad website access or external message entry point", async () => {
  const manifest = JSON.parse(
    await readFile(new URL("../src/browser-extension/manifest.json", import.meta.url), "utf8"),
  );
  assert.deepEqual(manifest.host_permissions, ["https://docs.google.com/*"]);
  assert.ok(manifest.permissions.includes("debugger"));
  assert.equal(manifest.externally_connectable, undefined);
  assert.equal(manifest.content_scripts, undefined);
});

test("Docs extension types only into the active Google Docs tab after a request", async () => {
  const listeners = {};
  const inserted = [];
  const calls = [];
  const api = {
    runtime: {
      onInstalled: { addListener() {} },
      onMessage: {
        addListener(listener) {
          listeners.message = listener;
        },
      },
    },
    sidePanel: { setPanelBehavior() {} },
    tabs: {
      async query() {
        return [{ id: 12, title: "My document", url: "https://docs.google.com/document/d/abc/edit" }];
      },
    },
    debugger: {
      onDetach: { addListener(listener) { listeners.detach = listener; } },
      async attach(target) { calls.push(["attach", target.tabId]); },
      async sendCommand(target, command, args) {
        inserted.push([target.tabId, command, args.text]);
      },
      async detach(target) { calls.push(["detach", target.tabId]); },
    },
  };
  createDocsTypingController(api, { typeIntervalMs: 0 });

  const result = await new Promise((resolve) => {
    listeners.message(
      { type: "TYPE_DRAFT", text: "Hi🙂" },
      {},
      resolve,
    );
  });
  assert.deepEqual(result, {
    ok: true,
    inserted: 3,
    cancelled: false,
    title: "My document",
  });
  assert.deepEqual(inserted, [
    [12, "Input.insertText", "H"],
    [12, "Input.insertText", "i"],
    [12, "Input.insertText", "🙂"],
  ]);
  assert.deepEqual(calls, [["attach", 12], ["detach", 12]]);
});

test("Docs extension rejects non-Docs tabs and oversized drafts before attaching", async () => {
  const listeners = {};
  let attached = false;
  const api = {
    runtime: {
      onInstalled: { addListener() {} },
      onMessage: {
        addListener(listener) {
          listeners.message = listener;
        },
      },
    },
    sidePanel: { setPanelBehavior() {} },
    tabs: {
      async query() {
        return [{ id: 12, url: "https://example.com/document/d/abc/edit" }];
      },
    },
    debugger: {
      onDetach: { addListener() {} },
      async attach() { attached = true; },
      async sendCommand() {},
      async detach() {},
    },
  };
  createDocsTypingController(api, { typeIntervalMs: 0 });
  const request = (text) =>
    new Promise((resolve) => {
      listeners.message({ type: "TYPE_DRAFT", text }, {}, resolve);
    });

  const wrongTab = await request("Hi");
  assert.equal(wrongTab.ok, false);
  assert.match(wrongTab.error, /Google Docs/);
  assert.equal(attached, false);

  const oversized = await request("x".repeat(MAX_TYPED_CHARACTERS + 1));
  assert.equal(oversized.ok, false);
  assert.match(oversized.error, /1,800 characters/);
  assert.equal(attached, false);
});
