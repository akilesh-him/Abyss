#!/usr/bin/env node
/* Downloads game files for every provider into games/<provider>/ and writes
 * games/manifest.json so the server can serve them from disk without hitting
 * the upstream CDN. Run with: node tools/fetch-games.mjs [--force] */
import { mkdir, readFile, writeFile, stat, rename, unlink } from "node:fs/promises";
import { resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const gamesDir = resolve(root, "games");
const manifestPath = resolve(gamesDir, "manifest.json");
const force = process.argv.includes("--force");

const catalog = JSON.parse(await readFile(resolve(root, "static/shared/provider-catalog.json"), "utf8"));
const entries = catalog.games || [];

const UGS_BASE = "https://cdn.jsdelivr.net/gh/bubbls/ugs-singlefile@main/UGS-Files/";
const UGS_LIST = "https://data.jsdelivr.com/v1/packages/gh/bubbls/ugs-singlefile@main?structure=flat";

const targets = new Map();
function add(provider, file, url) {
  if (!file || !url) return;
  const key = provider + "|" + file;
  if (!targets.has(key)) targets.set(key, { provider, file, url });
}

for (const game of entries) {
  // endis pages are vendored under games/endis/ by tools/import-endis.mjs; a
  // second download under games/endis/https_/... would double the library.
  if (game.provider === "endis") continue;
  add(game.provider, game.file, game.file);
}

let ugsFiles = [];
try {
  const res = await fetch(UGS_LIST);
  const data = await res.json();
  const walk = (node) => {
    if (!node) return;
    if (node.type === "file" && node.name && /^cl[^/]+\.html$/.test(node.name)) ugsFiles.push(node.name);
    for (const child of node.files || []) walk(child);
  };
  walk(data);
} catch {
  // fall back to the bundled snapshot ids
  const snapshot = await readFile(resolve(root, "static/games/games-data.js"), "utf8");
  const start = snapshot.indexOf("[");
  const end = snapshot.indexOf("];", start);
  const ids = JSON.parse(snapshot.slice(start, end + 1));
  ugsFiles = ids.map((id) => id + ".html");
}
for (const name of ugsFiles) add("ugs", name, UGS_BASE + encodeURIComponent(name));

const slug = (value) =>
  value
    .split("/")
    .map((part) => part.replace(/[^a-zA-Z0-9._-]/g, "_"))
    .filter(Boolean)
    .join("/");

const jobs = [];
for (const { provider, file, url } of targets.values()) {
  let filename = String(file).split('/').pop().split(/[?#]/)[0];
  if (!/^[A-Za-z0-9][A-Za-z0-9._-]*$/.test(filename)) filename = 'index.html';
  if (filename === 'index.html') {
    const parts = String(file).split('/');
    filename = parts[parts.length - 2] + '.html';
  }
  const local = provider + "/" + slug(file);
  jobs.push({ provider, file: filename, url, local });
}

console.log("Total game files:", jobs.length);

const existing = new Map();
try {
  const saved = JSON.parse(await readFile(manifestPath, "utf8"));
  for (const [key, value] of Object.entries(saved.files || {})) existing.set(key, value);
} catch {}

const UA =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36";

async function fetchBuffer(url) {
  const tries = [url];
  const match = url.match(/^https:\/\/cdn\.jsdelivr\.net\/gh\/([^/]+)\/([^/@]+)(?:@([^/]+))?\/(.+)$/);
  if (match) {
    const [, owner, repo, , rest] = match;
    tries.push("https://raw.githubusercontent.com/" + owner + "/" + repo + "/main/" + rest);
    tries.push("https://raw.githubusercontent.com/" + owner + "/" + repo + "/master/" + rest);
  }
  if (url.startsWith("https://ubg98.github.io/")) {
    tries.push("https://raw.githubusercontent.com/ubg98/ubg98.github.io/main/" + url.split("/").pop());
  }
  for (const candidate of tries) {
    try {
      const res = await fetch(candidate, {
        redirect: "follow",
        headers: { "User-Agent": UA, Accept: "*/*" },
        signal: AbortSignal.timeout(30000),
      });
      if (res.ok) return Buffer.from(await res.arrayBuffer());
    } catch {}
  }
  return null;
}

const manifest = { updated: new Date().toISOString(), files: {} };
let done = 0;
let failed = [];
const CONCURRENCY = 12;

async function worker() {
  while (jobs.length) {
    const job = jobs.shift();
    const key = job.provider + "|" + job.file;
    const target = resolve(gamesDir, job.local);
    if (!force) {
      try {
        const info = await stat(target);
        if (info.isFile()) {
          manifest.files[key] = job.local;
          done++;
          continue;
        }
      } catch {}
    }
    const buffer = await fetchBuffer(job.url);
    if (!buffer) {
      failed.push(job.url);
      continue;
    }
    const existingInfo = await stat(target).catch(() => null);
    if (existingInfo?.isDirectory()) {
      failed.push(job.url);
      continue;
    }
    try {
      await mkdir(dirname(target), { recursive: true });
      await writeFile(target, buffer);
    } catch (error) {
      failed.push(job.url + " :: " + error.message);
      continue;
    }
    manifest.files[key] = job.local;
    done++;
    if (done % 200 === 0) console.log("downloaded", done);
  }
}

await Promise.all(Array.from({ length: CONCURRENCY }, () => worker()));

await mkdir(gamesDir, { recursive: true });
await writeFile(manifestPath, JSON.stringify(manifest, null, 0) + "\n");
console.log("Saved", Object.keys(manifest.files).length, "files");
console.log("Failed", failed.length);
if (failed.length) console.log(failed.slice(0, 40).join("\n"));
