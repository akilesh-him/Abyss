import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import vm from "node:vm";
import { webcrypto } from "node:crypto";

class Element {
  constructor(id = "") {
    this.id = id;
    this.value = "";
    this.textContent = "";
    this.className = "";
    this.children = [];
    this.attributes = {};
    this.disabled = false;
    this.scrollHeight = 0;
    this.form = { querySelector: () => ({ disabled: false }) };
  }
  append(...items) {
    this.children.push(...items);
  }
  appendChild(item) {
    this.children.push(item);
    return item;
  }
  replaceChildren(...items) {
    this.children = items;
  }
  setAttribute(name, value) {
    this.attributes[name] = value;
  }
  removeAttribute(name) {
    delete this.attributes[name];
  }
  focus() {}
}

test("public chat only renders the shared general channel", async () => {
  const html = await readFile(new URL("../index.html", import.meta.url), "utf8");
  const script = await readFile(new URL("../js/chat.js", import.meta.url), "utf8");
  const sql = await readFile(new URL("../supabase-chat.sql", import.meta.url), "utf8");
  const profile = await readFile(new URL("../js/profile.js", import.meta.url), "utf8");
  assert.match(html, /<span>general<\/span>/);
  assert.match(html, /placeholder="Message #general"/);
  assert.doesNotMatch(html, /createCommunityRoom|joinCommunityRoom|Room code|invite code/i);
  assert.doesNotMatch(script, /function createCommunityRoom|function joinCommunityRoom/);
  assert.match(sql, /only the GENERAL chat is available/);
  assert.match(sql, /returns table \(display_name text, online boolean, is_you boolean\)/);
  assert.match(sql, /drop function if exists public\.refresh_chat_presence\(text, text\)/);
  assert.match(sql, /from auth\.users as auth_user/);
  assert.match(sql, /create table if not exists public\.chat_registered_names/);
  assert.match(sql, /on conflict \(user_id\) do nothing/);
  assert.match(sql, /create trigger capture_chat_registered_name/);
  assert.doesNotMatch(sql, /returns table \([^)]*\bemail\b/i);
  assert.match(sql, /grant execute on function public\.get_registered_chat_users\(\) to anon, authenticated/);
  assert.match(profile, /id="account-page-display-name"/);
  assert.match(profile, /window\.confirm\('Your display name "/);
  assert.match(profile, /options: \{ data: \{ display_name: chosenDisplayName \} \}/);
});

test("general chat loads shared messages and renders public names as text", async () => {
  const elements = new Map();
  const getElementById = id => {
    if (!elements.has(id)) elements.set(id, new Element(id));
    return elements.get(id);
  };
  const calls = [];
  const database = {
    async rpc(name, args) {
      calls.push({ name, args });
      if (name === "get_chat_messages") {
        return {
          data: [{
            id: "history-1",
            user_id: "another-user",
            name: "<img src=x>",
            body: "<script>no</script>",
            created_at: new Date("2026-11-04T20:00:00Z").toISOString(),
          }],
          error: null,
        };
      }
      if (name === "refresh_chat_presence") {
        return { data: null, error: null };
      }
      if (name === "get_registered_chat_users") {
        return {
          data: [
            { display_name: "<Admin>", online: true, is_you: true },
            { display_name: "Guest", online: false, is_you: false },
          ],
          error: null,
        };
      }
      return { data: null, error: null };
    },
  };
  const local = new Map();
  const context = {
    window: {
      UBG_SUPABASE: {
        auth: {
          async getSession() {
            return {
              data: {
                session: {
                  user: { id: "registered-id", user_metadata: { display_name: "Changed metadata" } },
                },
              },
              error: null,
            };
          },
        },
        rpc: database.rpc,
      },
      addEventListener() {},
    },
    document: {
      getElementById,
      createElement: () => new Element(),
      addEventListener() {},
    },
    localStorage: {
      getItem: key => local.get(key) ?? null,
      setItem: (key, value) => local.set(key, String(value)),
    },
    crypto: webcrypto,
    location: { hash: "#chat" },
    console,
    setInterval: () => 1,
    clearInterval() {},
  };
  vm.runInNewContext(await readFile(new URL("../js/chat.js", import.meta.url), "utf8"), context);

  await context.window.UBGChat.start();
  assert.deepEqual(calls.map(call => call.name), ["get_chat_messages", "refresh_chat_presence", "get_registered_chat_users"]);
  assert.equal(calls[1].args.p_user, "registered-id");
  assert.ok(calls.every(call => !call.args || !("p_room" in call.args) || call.args.p_room === "GENERAL"));
  const messages = getElementById("community-chat-messages").children;
  assert.equal(messages[0].children[0].textContent.split(" • ")[0], "<img src=x>");
  assert.equal(messages[0].children[1].textContent, "<script>no</script>");
  const memberNodes = getElementById("community-chat-members-list").children;
  assert.deepEqual(memberNodes.map(node => node.textContent), ["Online — 1", "", "Offline — 1", ""]);
  assert.equal(memberNodes[1].children[1].textContent, "<Admin> (you)");
  assert.equal(memberNodes[3].children[1].textContent, "Guest");
  assert.equal(getElementById("community-chat-name").value, "<Admin>");
  assert.equal(getElementById("community-chat-name").readOnly, true);

  const input = getElementById("community-chat-input");
  input.value = "Hello #general";
  await context.window.sendCommunityMessage({ preventDefault() {} });
  const post = calls.find(call => call.name === "post_chat_message");
  assert.equal(post.args.p_room, "GENERAL");
  assert.equal(post.args.p_user, "registered-id");
  assert.equal(post.args.p_name, "<Admin>");
  assert.equal(post.args.p_body, "Hello #general");
  assert.equal(input.value, "");
});

test("missing chat RPCs explain how to finish Supabase setup", async () => {
  const elements = new Map();
  const getElementById = id => {
    if (!elements.has(id)) elements.set(id, new Element(id));
    return elements.get(id);
  };
  const context = {
    window: {
      UBG_SUPABASE: {
        auth: { async getSession() { return { data: { session: null }, error: null }; } },
        async rpc() {
          return {
            data: null,
            error: { code: "PGRST202", message: "function not found in schema cache" },
          };
        },
      },
      addEventListener() {},
    },
    document: {
      getElementById,
      createElement: () => new Element(),
      addEventListener() {},
    },
    localStorage: {
      getItem: () => null,
      setItem() {},
    },
    crypto: webcrypto,
    location: { hash: "#chat" },
    console: { error() {} },
    setInterval: () => 1,
    clearInterval() {},
  };
  vm.runInNewContext(await readFile(new URL("../js/chat.js", import.meta.url), "utf8"), context);

  await context.window.UBGChat.start();
  assert.match(
    getElementById("community-chat-status").textContent,
    /Run supabase-chat\.sql in the project SQL Editor/,
  );
});

test("presence database errors include the actionable Supabase error", async () => {
  const elements = new Map();
  const getElementById = id => {
    if (!elements.has(id)) elements.set(id, new Element(id));
    return elements.get(id);
  };
  const context = {
    window: {
      UBG_SUPABASE: {
        auth: { async getSession() { return { data: { session: null }, error: null }; } },
        async rpc(name) {
          if (name === "get_chat_messages") return { data: [], error: null };
          return {
            data: null,
            error: { code: "42702", message: "column reference is ambiguous" },
          };
        },
      },
      addEventListener() {},
    },
    document: {
      getElementById,
      createElement: () => new Element(),
      addEventListener() {},
    },
    localStorage: {
      getItem: () => null,
      setItem() {},
    },
    crypto: webcrypto,
    location: { hash: "#chat" },
    console: { error() {} },
    setInterval: () => 1,
    clearInterval() {},
  };
  vm.runInNewContext(await readFile(new URL("../js/chat.js", import.meta.url), "utf8"), context);

  await context.window.UBGChat.start();
  assert.match(getElementById("community-chat-status").textContent, /outdated or has a database error/);
});
