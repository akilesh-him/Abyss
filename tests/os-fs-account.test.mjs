import { test } from "node:test";
import assert from "node:assert/strict";

if (typeof globalThis.CustomEvent !== "function") {
  globalThis.CustomEvent = class CustomEvent {
    constructor(type, init) {
      this.type = type;
      this.detail = init && init.detail;
    }
  };
}

function installWindow(extra = {}) {
  const previous = globalThis.window;
  globalThis.window = {
    dispatchEvent() {},
    addEventListener() {},
    removeEventListener() {},
    ...extra,
  };
  return () => {
    if (previous === undefined) delete globalThis.window;
    else globalThis.window = previous;
  };
}

let imports = 0;
const fsUrl = new URL("../static/os/os-fs.mjs", import.meta.url).href;
function loadFs() {
  // A fresh query string gives each simulated page load its own module state.
  imports += 1;
  return import(fsUrl + "?test=" + imports);
}

function fakeClient(user) {
  let listener = null;
  let currentUser = user;
  const client = {
    rows: [],
    auth: {
      async getSession() {
        return { data: { session: currentUser ? { user: currentUser } : null }, error: null };
      },
      onAuthStateChange(callback) {
        listener = callback;
        return { data: { subscription: { unsubscribe() { listener = null; } } } };
      },
      signOut() {
        currentUser = null;
        if (listener) listener("SIGNED_OUT", null);
      },
    },
    from(table) {
      assert.equal(table, "slipstream_desktop_files");
      return {
        select() {
          return {
            eq() {
              return {
                order() {
                  return {
                    async range(from, to) {
                      return { data: client.rows.slice(from, to + 1).map((row) => ({ ...row })), error: null };
                    },
                  };
                },
              };
            },
          };
        },
        async upsert(values) {
          for (const value of values) {
            const index = client.rows.findIndex((row) => row.path === value.path);
            if (index >= 0) client.rows[index] = { ...value };
            else client.rows.push({ ...value });
          }
          return { error: null };
        },
        delete() {
          return {
            eq() {
              return {
                async in(column, list) {
                  client.rows = client.rows.filter((row) => !list.includes(row[column]));
                  return { error: null };
                },
              };
            },
          };
        },
      };
    },
    authenticate(next) {
      currentUser = next;
      if (listener) listener("SIGNED_IN", { user: next });
    },
  };
  return client;
}

test("signed out: files live in memory only and a fresh tab starts empty", async () => {
  const restore = installWindow({ UBG_SUPABASE: null });
  try {
    const first = await loadFs();
    await first.fs.writeText("/Desktop/draft.txt", "only in this tab");
    assert.equal(await first.fs.readText("/Desktop/draft.txt"), "only in this tab");
    assert.equal(first.fs.storage().mode, "guest");

    // A reload is a fresh module + fresh memory: the file must be gone.
    const second = await loadFs();
    const names = (await second.fs.list("/Desktop")).map((node) => node.name);
    assert.deepEqual(names, []);
    assert.equal(await second.fs.stat("/Desktop/draft.txt"), null);
    assert.match(second.fs.storage().message, /not saved/i);
  } finally {
    restore();
  }
});

test("signed in: files are written to the account and restored on reload", async () => {
  const user = { id: "user-1", email: "player@example.com" };
  const client = fakeClient(user);
  const restore = installWindow({ UBG_SUPABASE: client });
  try {
    const first = await loadFs();
    await first.fs.init();
    assert.equal(first.fs.storage().mode, "account");
    assert.ok(client.rows.some((row) => row.path === "/Desktop"));

    await first.fs.writeText("/Desktop/hello.txt", "saved to profile");
    await first.fs.flush();
    const saved = client.rows.find((row) => row.path === "/Desktop/hello.txt");
    assert.equal(saved.user_id, "user-1");
    assert.equal(saved.text_content, "saved to profile");
    assert.equal(saved.kind, "file");

    // A reload reads the account rows back.
    const second = await loadFs();
    assert.equal(await second.fs.readText("/Desktop/hello.txt"), "saved to profile");

    await second.fs.remove("/Desktop/hello.txt");
    await second.fs.flush();
    assert.equal(client.rows.some((row) => row.path === "/Desktop/hello.txt"), false);
  } finally {
    restore();
  }
});

test("signing out drops the account desktop and stops writing", async () => {
  const user = { id: "user-1", email: "player@example.com" };
  const client = fakeClient(user);
  const restore = installWindow({ UBG_SUPABASE: client });
  try {
    const fsModule = await loadFs();
    await fsModule.fs.init();
    await fsModule.fs.writeText("/Desktop/kept.txt", "account file");
    await fsModule.fs.flush();
    const before = client.rows.length;

    client.auth.signOut();
    await new Promise((resolve) => setTimeout(resolve, 0));
    assert.equal(fsModule.fs.storage().mode, "guest");
    assert.match(fsModule.fs.storage().message, /Signed out/i);
    assert.equal(await fsModule.fs.stat("/Desktop/kept.txt"), null);

    await fsModule.fs.writeText("/Desktop/after-signout.txt", "temporary");
    await fsModule.fs.flush();
    assert.equal(client.rows.length, before);
    assert.equal(client.rows.some((row) => row.path === "/Desktop/after-signout.txt"), false);
  } finally {
    restore();
  }
});

test("a desktop saved on this device is adopted when the user signs in", async () => {
  const user = { id: "user-2", email: "new@example.com" };
  const client = fakeClient(null);
  const restore = installWindow({ UBG_SUPABASE: client });
  try {
    const fsModule = await loadFs();
    await fsModule.fs.init();
    await fsModule.fs.writeText("/Documents/notes.txt", "made before signing in");

    client.authenticate(user);
    await new Promise((resolve) => setTimeout(resolve, 20));
    await fsModule.fs.flush();

    const adopted = client.rows.find((row) => row.path === "/Documents/notes.txt");
    assert.ok(adopted, "the pre-sign-in file is uploaded to the account");
    assert.equal(adopted.text_content, "made before signing in");
    assert.equal(adopted.user_id, "user-2");
  } finally {
    restore();
  }
});
