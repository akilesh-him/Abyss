/* File system for the desktop layout.
 *
 * Storage depends on who is using the desktop:
 *
 *   - Signed in: every entry is a row in the account table
 *     `slipstream_desktop_files` (see supabase-desktop-files.sql), so files
 *     follow the user to any device and survive a reload.
 *   - Signed out: entries live in memory for this tab only. Nothing is
 *     written to the browser or the network, so a reload starts fresh.
 *     Files saved locally by older builds (IndexedDB "abyss-os-fs") are
 *     adopted into the account the first time that browser signs in.
 *
 * Directories are implicit parents; creating a file creates missing ancestors.
 */
const DB_NAME = "abyss-os-fs";
const STORE = "nodes";
const TABLE = "slipstream_desktop_files";
const ROOT = "/";
const MAX_CLOUD_FILE = 4 * 1024 * 1024;
const MEM = new Map();
const DEFAULT_DIRS = ["Desktop", "Documents", "Downloads", "Pictures", "Music"];

let db = null;
let ready = null;
let client = null;
let sessionUser = null;
let mode = "guest";
let authWatched = false;
let accountGeneration = 0;
let loadingUser = null;
let timer = null;
let flushing = null;
let flushAgain = false;
let legacyLoaded = false;
let legacyCache = [];
const dirty = new Set();
const removed = new Set();
const skipped = new Set();
let status = {
  mode: "guest",
  user: null,
  message: "Not signed in — files stay in this tab and are not saved.",
  pending: 0,
  error: "",
};

function req(request) {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

function openDb() {
  if (typeof indexedDB === "undefined") return Promise.resolve(null);
  return new Promise((resolve) => {
    let settled = false;
    const finish = (value) => { if (!settled) { settled = true; resolve(value); } };
    try {
      const request = indexedDB.open(DB_NAME, 1);
      request.onupgradeneeded = () => {
        const database = request.result;
        if (!database.objectStoreNames.contains(STORE)) database.createObjectStore(STORE, { keyPath: "path" });
      };
      request.onsuccess = () => finish(request.result);
      request.onerror = () => finish(null);
      request.onblocked = () => finish(null);
    } catch {
      finish(null);
    }
  });
}

/* Entries from builds that kept everything in this browser. They are uploaded
   to the account on first sign-in and then left untouched. */
async function legacyNodes() {
  if (legacyLoaded) return legacyCache;
  legacyLoaded = true;
  db = db || (await openDb());
  if (!db) return legacyCache;
  try {
    legacyCache = await req(db.transaction(STORE, "readonly").objectStore(STORE).getAll());
  } catch {
    legacyCache = [];
  }
  return legacyCache;
}

function normalize(path) {
  const absolute = String(path || "").startsWith("/") ? path : "/" + path;
  const parts = [];
  for (const part of absolute.split("/")) {
    if (!part || part === ".") continue;
    if (part === "..") parts.pop();
    else parts.push(part);
  }
  return "/" + parts.join("/");
}

function emit() {
  if (typeof window === "undefined" || !window.dispatchEvent) return;
  window.dispatchEvent(new CustomEvent("osfschange"));
}

function publish(patch) {
  status = { ...status, ...patch };
  if (typeof window === "undefined" || !window.dispatchEvent) return;
  window.dispatchEvent(new CustomEvent("osfsstorage", { detail: { ...status } }));
}

export function storage() {
  return { ...status, pending: dirty.size + removed.size, skipped: skipped.size };
}

function baseName(path) {
  return path.slice(path.lastIndexOf("/") + 1);
}

function parentOf(path) {
  const index = path.lastIndexOf("/");
  return index <= 0 ? ROOT : path.slice(0, index);
}

function join(parent, name) {
  return parent === ROOT ? "/" + name : parent.replace(/\/$/, "") + "/" + name;
}

/* ---------- account rows ---------- */

function fromRow(row) {
  const node = {
    path: normalize(row.path),
    name: row.name || baseName(normalize(row.path)),
    parent: row.parent || parentOf(normalize(row.path)),
    kind: row.kind === "dir" ? "dir" : "file",
    updated: Number(row.updated) || Date.now(),
    size: Number(row.size) || 0,
  };
  if (node.kind !== "file") return node;
  node.mime = row.mime || "application/octet-stream";
  if (typeof row.text_content === "string") {
    node.text = row.text_content;
  } else if (typeof row.content === "string" && row.content) {
    try {
      const bytes = Uint8Array.from(atob(row.content), (char) => char.charCodeAt(0));
      node.blob = new Blob([bytes], { type: node.mime });
    } catch {
      node.text = "";
    }
  }
  return node;
}

function blobToBase64(blob) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result).split(",")[1] || "");
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(blob);
  });
}

function syncable(node) {
  if (node.kind !== "file") return true;
  if (typeof node.text === "string") return node.text.length <= MAX_CLOUD_FILE;
  return (node.size || 0) <= MAX_CLOUD_FILE;
}

async function toRow(node) {
  const row = {
    user_id: sessionUser.id,
    path: node.path,
    name: node.name,
    parent: node.parent,
    kind: node.kind,
    mime: node.mime || null,
    text_content: null,
    content: null,
    size: Number(node.size) || 0,
    updated: Number(node.updated) || Date.now(),
  };
  if (node.kind === "file") {
    if (typeof node.text === "string") row.text_content = node.text;
    else if (node.blob) row.content = await blobToBase64(node.blob);
  }
  return row;
}

function chunks(list, size) {
  const out = [];
  for (let index = 0; index < list.length; index += size) out.push(list.slice(index, index + size));
  return out;
}

async function fetchRows(user) {
  const rows = [];
  const page = 500;
  for (let from = 0; ; from += page) {
    const result = await client
      .from(TABLE)
      .select("*")
      .eq("user_id", user.id)
      .order("path", { ascending: true })
      .range(from, from + page - 1);
    if (result.error) throw result.error;
    const batch = result.data || [];
    rows.push(...batch);
    if (batch.length < page) break;
  }
  return rows;
}

/* ---------- saving ---------- */

function schedule() {
  clearTimeout(timer);
  timer = setTimeout(() => void flush(), 600);
}

function markPut(node) {
  if (mode !== "account" || !sessionUser) return;
  removed.delete(node.path);
  if (!syncable(node)) {
    dirty.delete(node.path);
    skipped.add(node.path);
    publish({ error: node.name + " is too large to save to your account (limit " + Math.round(MAX_CLOUD_FILE / 1048576) + " MB)." });
    return;
  }
  skipped.delete(node.path);
  dirty.add(node.path);
  publish({ pending: dirty.size + removed.size });
  schedule();
}

function markDelete(path) {
  if (mode !== "account" || !sessionUser) return;
  dirty.delete(path);
  skipped.delete(path);
  removed.add(path);
  publish({ pending: dirty.size + removed.size });
  schedule();
}

export async function flush() {
  if (mode !== "account" || !sessionUser) return;
  if (flushing) {
    flushAgain = true;
    return flushing;
  }
  const paths = [...dirty];
  const gone = [...removed];
  dirty.clear();
  removed.clear();
  if (!paths.length && !gone.length) return;

  const user = sessionUser;
  const generation = accountGeneration;
  flushing = (async () => {
    try {
      const rows = [];
      for (const path of paths) {
        const node = MEM.get(path);
        if (node) rows.push(await toRow(node));
      }
      if (rows.length) {
        const { error } = await client.from(TABLE).upsert(rows, { onConflict: "user_id,path" });
        if (error) throw error;
      }
      for (const chunk of chunks(gone, 100)) {
        const { error } = await client.from(TABLE).delete().eq("user_id", user.id).in("path", chunk);
        if (error) throw error;
      }
      if (generation === accountGeneration && sessionUser?.id === user.id) {
        publish({ message: "Desktop saved to your account.", error: "", pending: dirty.size + removed.size });
      }
    } catch (error) {
      if (generation === accountGeneration) {
        paths.forEach((path) => dirty.add(path));
        gone.forEach((path) => removed.add(path));
        publish({ message: "Could not save the desktop.", error: error.message || String(error) });
      }
    } finally {
      flushing = null;
      if (flushAgain) {
        flushAgain = false;
        if (dirty.size || removed.size) void flush();
      }
    }
  })();
  return flushing;
}

/* ---------- defaults + boot ---------- */

function welcomeText() {
  return mode === "account"
    ? "Welcome to your desktop.\n\nEverything here is saved to your account, so your files follow you to any device.\n\nUse Files to browse, Notepad to edit and Studio to run code."
    : "Welcome to the desktop.\n\nYou are not signed in, so this desktop is temporary: files stay in this tab and are cleared when you reload.\n\nSign in (Personalization → Files & storage) to save files to your account.";
}

async function ensureDir(path) {
  const target = normalize(path);
  if (target === ROOT) return;
  const node = MEM.get(target);
  if (node && node.kind === "dir") return;
  const parent = parentOf(target);
  if (parent !== ROOT) await ensureDir(parent);
  await putNode({ path: target, name: baseName(target), parent, kind: "dir", updated: Date.now() });
}

async function seedDefaults() {
  if (MEM.size) return;
  for (const name of DEFAULT_DIRS) await ensureDir("/" + name);
  const welcome = welcomeText();
  await putNode({
    path: "/Documents/Welcome.txt",
    name: "Welcome.txt",
    parent: "/Documents",
    kind: "file",
    mime: "text/plain",
    text: welcome,
    size: new Blob([welcome]).size,
    updated: Date.now(),
  });
}

async function putNode(node) {
  MEM.set(node.path, node);
  markPut(node);
}

async function loadAccount(user) {
  if (!client || typeof client.from !== "function") {
    publish({ mode: "guest", user: null, message: "Account services are unavailable — this desktop is not saved.", error: "" });
    return;
  }
  const generation = ++accountGeneration;
  loadingUser = user.id;
  sessionUser = user;
  mode = "account";
  publish({
    mode: "account-loading",
    user: { id: user.id, email: user.email || "" },
    message: "Loading your desktop…",
    error: "",
    pending: 0,
  });

  try {
    const rows = await fetchRows(user);
    if (generation !== accountGeneration) return;
    const cloud = new Map(rows.map((row) => [normalize(row.path), fromRow(row)]));
    for (const node of cloud.values()) MEM.set(node.path, node);
    const candidates = [...MEM.values(), ...(await legacyNodes())];
    if (generation !== accountGeneration) return;
    for (const node of candidates) {
      const existing = cloud.get(node.path);
      if (!existing || (Number(node.updated) || 0) >= (Number(existing.updated) || 0)) MEM.set(node.path, node);
    }
    if (!MEM.size) await seedDefaults();
    if (generation !== accountGeneration) return;

    const upload = [...MEM.values()].filter((node) => {
      const existing = cloud.get(node.path);
      return !existing || (Number(node.updated) || 0) > (Number(existing.updated) || 0);
    });
    for (const node of upload) {
      if (syncable(node)) dirty.add(node.path);
      else skipped.add(node.path);
    }
    mode = "account";
    publish({
      mode: "account",
      user: { id: user.id, email: user.email || "" },
      message: cloud.size ? "Desktop loaded from your account." : "Desktop saved to your account.",
      error: skipped.size ? skipped.size + " file(s) are too large to save to your account." : "",
      pending: dirty.size,
    });
    if (dirty.size) await flush();
    emit();
  } catch (error) {
    if (generation !== accountGeneration) return;
    mode = "guest";
    sessionUser = null;
    publish({
      mode: "guest",
      user: { id: user.id, email: user.email || "" },
      message: "Your desktop could not be loaded, so changes are not being saved.",
      error: (error.message || String(error)) + " — check that supabase-desktop-files.sql has been run.",
    });
    if (!MEM.size) await seedDefaults();
    emit();
  } finally {
    if (generation === accountGeneration) loadingUser = null;
  }
}

function signOutLocal() {
  accountGeneration++;
  sessionUser = null;
  mode = "guest";
  loadingUser = null;
  dirty.clear();
  removed.clear();
  skipped.clear();
  clearTimeout(timer);
  MEM.clear();
  publish({
    mode: "guest",
    user: null,
    message: "Signed out — files stay in this tab and are not saved.",
    pending: 0,
    error: "",
  });
  void seedDefaults().then(emit);
}

function watchAuth() {
  if (authWatched || !client?.auth || typeof client.auth.onAuthStateChange !== "function") return;
  authWatched = true;
  client.auth.onAuthStateChange((event, session) => {
    const user = session?.user || null;
    if (!user) {
      if (mode !== "guest" || sessionUser) signOutLocal();
      return;
    }
    if (mode === "account" && sessionUser?.id === user.id) return;
    if (loadingUser === user.id) return;
    void loadAccount(user);
  });
}

async function currentSession() {
  if (!client?.auth || typeof client.auth.getSession !== "function") return null;
  let timeout = null;
  try {
    const result = await Promise.race([
      client.auth.getSession(),
      new Promise((resolve) => {
        timeout = setTimeout(() => resolve(null), 5000);
      }),
    ]);
    return result?.data?.session?.user || null;
  } catch {
    return null;
  } finally {
    clearTimeout(timeout);
  }
}

export async function init() {
  if (ready) return ready;
  ready = (async () => {
    client = (typeof window !== "undefined" && window.UBG_SUPABASE) || null;
    const user = await currentSession();
    watchAuth();
    if (user) await loadAccount(user);
    else {
      await seedDefaults();
      publish({
        mode: "guest",
        user: null,
        message: "Not signed in — files stay in this tab and are not saved.",
        pending: 0,
        error: "",
      });
    }
    return true;
  })();
  return ready;
}

/* ---------- public API ---------- */

export async function list(dir = ROOT) {
  await init();
  const target = normalize(dir);
  const children = [...MEM.values()]
    .filter((node) => node.path !== target && parentOf(node.path) === target)
    .map((node) => ({ ...node }));
  children.sort((a, b) => (a.kind === b.kind ? a.name.localeCompare(b.name) : a.kind === "dir" ? -1 : 1));
  return children;
}

export async function stat(path) {
  await init();
  const target = normalize(path);
  if (target === ROOT) return { path: ROOT, name: "This PC", kind: "dir", parent: null };
  return MEM.get(target) || null;
}

export async function mkdir(path) {
  await init();
  await ensureDir(path);
  emit();
  return normalize(path);
}

export async function writeText(path, text) {
  await init();
  const target = normalize(path);
  await ensureDir(parentOf(target));
  const value = String(text ?? "");
  const node = {
    path: target,
    name: baseName(target),
    parent: parentOf(target),
    kind: "file",
    mime: "text/plain",
    text: value,
    size: new Blob([value]).size,
    updated: Date.now(),
  };
  await putNode(node);
  emit();
  return node;
}

export async function writeFile(path, file) {
  await init();
  const target = normalize(path);
  await ensureDir(parentOf(target));
  const blob = file instanceof Blob ? file : new Blob([file]);
  const node = {
    path: target,
    name: baseName(target),
    parent: parentOf(target),
    kind: "file",
    mime: file.type || "application/octet-stream",
    blob,
    size: blob.size,
    updated: Date.now(),
  };
  await putNode(node);
  emit();
  return node;
}

export async function readText(path) {
  await init();
  const node = await stat(path);
  if (!node || node.kind !== "file") throw new Error("Not a file: " + path);
  if (typeof node.text === "string") return node.text;
  if (node.blob) return await node.blob.text();
  return "";
}

export async function blobOf(path) {
  await init();
  const node = await stat(path);
  if (!node || node.kind !== "file") return null;
  if (node.blob) return node.blob;
  return new Blob([node.text || ""], { type: node.mime || "text/plain" });
}

export function objectUrl(path) {
  return blobOf(path).then((blob) => (blob ? URL.createObjectURL(blob) : ""));
}

export async function remove(path) {
  await init();
  const target = normalize(path);
  if (target === ROOT) return;
  for (const entry of [...MEM.values()]) {
    if (entry.path === target || entry.path.startsWith(target + "/")) {
      MEM.delete(entry.path);
      markDelete(entry.path);
    }
  }
  emit();
}

export async function rename(path, nextName) {
  await init();
  const target = normalize(path);
  const node = MEM.get(target);
  if (!node || !nextName) return target;
  const clean = String(nextName).replace(/[\\/:*?"<>|]/g, "").trim();
  if (!clean) return target;
  const destination = join(parentOf(target), clean);
  if (destination === target) return target;
  if (MEM.has(destination)) throw new Error("Already exists: " + clean);
  for (const entry of [...MEM.values()]) {
    if (entry.path !== target && !entry.path.startsWith(target + "/")) continue;
    const suffix = entry.path.slice(target.length);
    const movedPath = destination + suffix;
    const moved = {
      ...entry,
      path: movedPath,
      name: baseName(movedPath),
      parent: parentOf(movedPath),
      updated: Date.now(),
    };
    MEM.delete(entry.path);
    markDelete(entry.path);
    MEM.set(movedPath, moved);
    markPut(moved);
  }
  emit();
  return destination;
}

export async function downloadFile(path) {
  const blob = await blobOf(path);
  if (!blob) return;
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = baseName(path);
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}

if (typeof window !== "undefined" && window.addEventListener) {
  window.addEventListener("pagehide", () => { void flush(); });
}

export const fs = {
  init,
  list,
  stat,
  mkdir,
  writeText,
  writeFile,
  readText,
  blobOf,
  objectUrl,
  remove,
  rename,
  downloadFile,
  flush,
  storage,
  join,
  parentOf,
  baseName,
  normalize,
  ROOT,
};
export default fs;
