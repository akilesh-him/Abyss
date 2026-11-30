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
    this.dataset = {};
    this.classList = { add() {} };
    this.disabled = false;
    this.hidden = false;
    this.scrollHeight = 0;
    this.form = { querySelector: () => ({ disabled: false }) };
  }
  append(...items) {
    items.forEach(item => {
      item.parentNode = this;
      this.children.push(item);
    });
  }
  appendChild(item) {
    item.parentNode = this;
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
  addEventListener(type, listener) {
    if (!this.listeners) this.listeners = {};
    this.listeners[type] = listener;
  }
  fire(type, event = {}) {
    if (this.listeners && this.listeners[type]) {
      this.listeners[type](event);
    }
  }
  querySelector(selector) {
    const target = selector.replace(/^[#.]/, '');
    const search = (node) => {
      if (!node) return null;
      if (node.id === target || (node.className && typeof node.className === 'string' && node.className.includes(target))) return node;
      if (Array.isArray(node.children)) {
        for (const child of node.children) {
          const found = search(child);
          if (found) return found;
        }
      }
      return null;
    };
    return search(this);
  }
  focus() {}
}

test("public chat only renders the shared general channel", async () => {
  const html = await readFile(new URL("../static/index.html", import.meta.url), "utf8");
  const script = await readFile(new URL("../static/chat/chat.js", import.meta.url), "utf8");
  const sql = await readFile(new URL("../config/supabase-chat.sql", import.meta.url), "utf8");
  const profile = await readFile(new URL("../static/account/profile.js", import.meta.url), "utf8");
  assert.match(html, /<span>general<\/span>/);
  assert.match(html, /placeholder="Message #general"/);
  assert.doesNotMatch(html, /createCommunityRoom|joinCommunityRoom|Room code|invite code/i);
  assert.doesNotMatch(script, /function createCommunityRoom|function joinCommunityRoom/);
  assert.match(sql, /chat rooms are addressed by p_room/);
  assert.match(sql, /create or replace function public\.chat_channel_id/);
  // Each channel the UI can switch to must exist before a message references it
  // (messages.channel_id is a foreign key), or posting fails.
  assert.match(sql, /'55555555-5555-5555-5555-555555555555', '00000000-0000-0000-0000-000000000001', 'movies'/);
  assert.match(sql, /when 'movies' then '55555555-5555-5555-5555-555555555555'::uuid/);
  assert.match(sql, /returns table \(display_name text, online boolean, is_you boolean\)/);
  assert.match(sql, /drop function if exists public\.refresh_chat_presence\(text, text\)/);
  assert.match(sql, /from auth\.users as auth_user/);
  assert.match(sql, /create table if not exists public\.chat_registered_names/);
  assert.match(sql, /on conflict \(user_id\) do nothing/);
  assert.match(sql, /create trigger capture_chat_registered_name/);
  assert.doesNotMatch(sql, /returns table \([^)]*\bemail\b/i);
  // The roster is only readable by signed-in members: anonymous visitors must not be
  // able to enumerate registered users.
  assert.match(sql, /revoke all on function public\.get_registered_chat_users\(\) from public, anon/);
  assert.match(sql, /grant execute on function public\.get_registered_chat_users\(\) to authenticated/);
  assert.match(profile, /id="p-name"/);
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
  vm.runInNewContext(await readFile(new URL("../static/chat/chat.js", import.meta.url), "utf8"), context);

  await context.window.UBGChat.start();
  assert.deepEqual(calls.map(call => call.name), ["get_chat_messages", "refresh_chat_presence", "get_registered_chat_users"]);
  assert.equal(calls[1].args.p_user, "registered-id");
  assert.ok(calls.every(call => !call.args || !("p_room" in call.args) || call.args.p_room === "GENERAL"));
  const messages = getElementById("community-chat-messages").children;
  assert.equal(messages[0].children[1].textContent.split(" • ")[0], "<img src=x>");
  assert.equal(messages[0].children[2].textContent, "<script>no</script>");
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
        auth: { async getSession() { return { data: { session: { user: { id: "test-user" } } }, error: null }; } },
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
  vm.runInNewContext(await readFile(new URL("../static/chat/chat.js", import.meta.url), "utf8"), context);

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
        auth: { async getSession() { return { data: { session: { user: { id: "test-user" } } }, error: null }; } },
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
  vm.runInNewContext(await readFile(new URL("../static/chat/chat.js", import.meta.url), "utf8"), context);

  await context.window.UBGChat.start();
  assert.match(getElementById("community-chat-status").textContent, /outdated or has a database error/);
});

test("clicking a user in chat opens profile card modal with direct message, view profile, and call options", async () => {
  const elements = new Map();
  const getElementById = id => {
    if (!elements.has(id)) elements.set(id, new Element(id));
    return elements.get(id);
  };
  const bodyChildren = [];
  const context = {
    window: {
      UBG_SUPABASE: {
        auth: { async getSession() { return { data: { session: { user: { id: "test-user" } } }, error: null }; } },
        async rpc() { return { data: [], error: null }; },
      },
      addEventListener() {},
    },
    document: {
      getElementById,
      createElement: id => new Element(id),
      addEventListener() {},
      body: {
        appendChild: el => {
          bodyChildren.push(el);
          if (el.id) elements.set(el.id, el);
          return el;
        },
      },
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
  vm.runInNewContext(await readFile(new URL("../static/chat/chat.js", import.meta.url), "utf8"), context);

  const modal = context.window.UBGChat.showUserProfileModal("TestUser", "user-123", true, false);
  assert.equal(modal.hidden, false);
  assert.equal(modal.querySelector("#profile-card-name").textContent, "TestUser");
  assert.equal(modal.querySelector("#profile-card-dm").textContent, "💬 Direct Message");
  assert.equal(modal.querySelector("#profile-card-view").textContent, "👤 View Profile");
  assert.equal(modal.querySelector("#profile-card-call").textContent, "📞 Call");

  modal.querySelector("#profile-card-dm").onclick();
  assert.equal(getElementById("community-chat-input").value, "@TestUser ");
});

test("typing @ in chat input suggests users for mention autocomplete", async () => {
  const elements = new Map([
    ["chat-mention-suggestions", new Element("chat-mention-suggestions")],
  ]);
  const getElementById = id => {
    if (!elements.has(id)) elements.set(id, new Element(id));
    return elements.get(id);
  };
  const context = {
    window: {
      UBG_SUPABASE: {
        auth: { async getSession() { return { data: { session: { user: { id: "test-user" } } }, error: null }; } },
        async rpc(name) {
          if (name === "get_registered_chat_users") {
            return {
              data: [
                { display_name: "Alice", online: true, is_you: false },
                { display_name: "Bob", online: true, is_you: false },
              ],
              error: null,
            };
          }
          return { data: [], error: null };
        },
      },
      addEventListener() {},
    },
    document: {
      getElementById,
      createElement: id => new Element(id),
      addEventListener() {},
      body: { appendChild: el => el },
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
  vm.runInNewContext(await readFile(new URL("../static/chat/chat.js", import.meta.url), "utf8"), context);

  await context.window.UBGChat.start();
  const input = getElementById("community-chat-input");
  input.value = "Hey @Al";
  input.selectionStart = 7;
  input.fire("input");
  const dropdown = getElementById("chat-mention-suggestions");
  assert.equal(dropdown.hidden, false);
  assert.equal(dropdown.children.length, 1);
  assert.equal(dropdown.children[0].children[1].textContent, "Alice");

  dropdown.children[0].onclick();
  assert.equal(input.value, "Hey @Alice ");
  assert.equal(dropdown.hidden, true);
});
