import { test } from "node:test";
import assert from "node:assert/strict";
import {
  createAccountSync,
  mergeAccountData,
} from "../static/account/account-sync.mjs";

function accountClient(row = null) {
  let authListener;
  const writes = [];
  const client = {
    auth: {
      onAuthStateChange(callback) {
        authListener = callback;
        return { data: { subscription: { unsubscribe() {} } } };
      },
    },
    from(table) {
      assert.equal(table, "slipstream_account_data");
      return {
        select(column) {
          assert.equal(column, "data");
          return {
            eq(columnName, userId) {
              assert.equal(columnName, "user_id");
              assert.equal(userId, "user-1");
              return {
                async maybeSingle() {
                  return { data: row, error: null };
                },
              };
            },
          };
        },
        async upsert(value, options) {
          assert.deepEqual(options, { onConflict: "user_id" });
          writes.push(value);
          row = value;
          return { error: null };
        },
      };
    },
    authenticate(user = { id: "user-1", email: "player@example.com" }) {
      authListener("SIGNED_IN", { user });
    },
    signOut() {
      authListener("SIGNED_OUT", null);
    },
  };
  return { client, writes };
}

test("account data merge preserves local progress and combines device collections", () => {
  const merged = mergeAccountData(
    {
      profile: {
        name: "Cloud name",
        xp: 100,
        coins: 25,
        avatarSettings: { owned: ["frame-silver"] },
      },
      favorites: ["Cloud game"],
      history: [{ name: "Cloud game", time: 20 }],
      settings: { compact: true },
    },
    {
      profile: {
        name: "Local name",
        xp: 250,
        coins: 40,
        avatarSettings: { owned: ["avatar-fox"] },
      },
      favorites: ["Local game", "Cloud game"],
      history: [{ name: "Local game", time: 30 }],
      collections: ["Favorites"],
      settings: { reducedMotion: true },
    },
  );
  assert.equal(merged.profile.name, "Cloud name");
  assert.equal(merged.profile.xp, 250);
  assert.equal(merged.profile.coins, 40);
  assert.deepEqual(merged.profile.avatarSettings.owned, [
    "avatar-fox",
    "frame-silver",
  ]);
  assert.deepEqual(merged.favorites, ["Local game", "Cloud game"]);
  assert.deepEqual(merged.history.map((item) => item.name), [
    "Local game",
    "Cloud game",
  ]);
  assert.deepEqual(merged.collections, ["Favorites"]);
  assert.deepEqual(merged.settings, { compact: true, reducedMotion: true });
});

test("first account sync saves local data; existing account merges before syncing", async () => {
  const localData = {
    profile: { name: "Local player", xp: 20, coins: 15 },
    favorites: ["One"],
    history: [],
    collections: [],
    friends: [],
    activity: [],
    requests: [],
    achievements: [],
    settings: {},
  };
  const first = accountClient();
  const firstStatuses = [];
  const firstSync = createAccountSync({
    client: first.client,
    getData: () => localData,
    setData: () => assert.fail("A new account should keep local data."),
    onStatus: (value) => firstStatuses.push(value.status),
    debounceMs: 10000,
  });
  first.client.authenticate();
  await new Promise((resolve) => setTimeout(resolve, 10));
  assert.ok(firstStatuses.some((status) => status.includes("Account created")));
  assert.equal(first.writes.length, 1);
  assert.equal(first.writes[0].user_id, "user-1");
  assert.deepEqual(first.writes[0].data.favorites, ["One"]);
  firstSync.stop();

  const remoteData = {
    profile: { name: "Cloud player", xp: 50, coins: 35 },
    favorites: ["Two"],
    history: [],
    collections: [],
    friends: [],
    activity: [],
    requests: [],
    achievements: [],
    settings: {},
  };
  const existing = accountClient({ data: remoteData });
  const existingStatuses = [];
  let appliedData = localData;
  const existingSync = createAccountSync({
    client: existing.client,
    getData: () => appliedData,
    setData(data) {
      appliedData = data;
    },
    onStatus: (value) => existingStatuses.push(value.status),
    debounceMs: 10000,
  });
  existing.client.authenticate();
  await new Promise((resolve) => setTimeout(resolve, 10));
  assert.ok(existingStatuses.some((status) => status.includes("loaded and synced")));
  assert.equal(appliedData.profile.name, "Cloud player");
  assert.equal(appliedData.profile.xp, 50);
  assert.deepEqual(appliedData.favorites, ["One", "Two"]);
  assert.deepEqual(existing.writes[0].data.favorites, ["One", "Two"]);
  existingSync.stop();
});

test("account changes sync after authentication and stop syncing on sign-out", async () => {
  const previousWindow = globalThis.window;
  const listeners = new Map();
  globalThis.window = {
    addEventListener(name, callback) {
      listeners.set(name, callback);
    },
    removeEventListener(name) {
      listeners.delete(name);
    },
  };
  try {
    const data = { profile: { name: "Player", xp: 0, coins: 0 } };
    const { client, writes } = accountClient();
    const sync = createAccountSync({
      client,
      getData: () => data,
      setData() {},
      debounceMs: 1,
    });
    client.authenticate();
    await new Promise((resolve) => setTimeout(resolve, 10));
    assert.equal(writes.length, 1);
    data.profile.xp = 10;
    listeners.get("ubgstatechange")();
    await new Promise((resolve) => setTimeout(resolve, 10));
    assert.equal(writes.length, 2);
    assert.equal(writes[1].data.profile.xp, 10);
    client.signOut();
    data.profile.xp = 20;
    listeners.get("ubgstatechange")();
    await new Promise((resolve) => setTimeout(resolve, 10));
    assert.equal(writes.length, 2);
    sync.stop();
    assert.equal(listeners.has("ubgstatechange"), false);
  } finally {
    if (previousWindow === undefined) delete globalThis.window;
    else globalThis.window = previousWindow;
  }
});
