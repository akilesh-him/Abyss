import { test } from "node:test";
import assert from "node:assert/strict";
import {
  createWorkspaceStore,
  normalizeWorkspace,
} from "../static/shared/workspace-state.mjs";

function memoryStorage() {
  const values = new Map();
  return {
    getItem: (key) => values.get(key) ?? null,
    setItem: (key, value) => values.set(key, String(value)),
  };
}

test("saved workspace round-trips the active game and local route", () => {
  const store = createWorkspaceStore(memoryStorage(), () => 1234);
  const saved = store.save({
    route: "#games",
    gameId: "provider:favorite-game",
    browserUrl: "",
  });
  assert.deepEqual(saved, {
    route: "#games",
    gameId: "provider:favorite-game",
    browserUrl: "",
    savedAt: 1234,
  });
  assert.deepEqual(store.load(), saved);
});

test("workspace storage preserves browser URLs but rejects unsafe or malformed state", () => {
  const store = createWorkspaceStore(memoryStorage(), () => 5678);
  store.save({
    route: "#browser",
    browserUrl: "https://example.org/watch?id=42",
  });
  assert.equal(store.load().browserUrl, "https://example.org/watch?id=42");
  assert.equal(
    normalizeWorkspace({ route: "#browser", browserUrl: "javascript:alert(1)" }).browserUrl,
    "",
  );
  assert.equal(
    normalizeWorkspace({ route: "#browser", browserUrl: "https://user:pass@example.org" }).browserUrl,
    "",
  );
  assert.equal(normalizeWorkspace({ route: "#javascript:alert(1)" }), null);
});

test("workspace persistence reports storage failures to its caller", () => {
  const store = createWorkspaceStore({
    getItem() {
      throw new Error("storage disabled");
    },
    setItem() {
      throw new Error("storage disabled");
    },
  });
  assert.throws(() => store.save({ route: "#home" }), /storage disabled/);
  assert.throws(() => store.load(), /storage disabled/);
});
