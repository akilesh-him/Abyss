#!/usr/bin/env node
/**
 * Prints the size of every self-hosted asset the Browser VM Hub can load and
 * fails if one would be rejected by a static host.
 *
 * Cloudflare Pages rejects any asset over 25 MiB (26,214,400 bytes), and most
 * other static hosts have the same rule or push you onto Git LFS. One file in
 * the repo is larger than that by design: vm/dsl.iso (the legacy 51 MiB DSL
 * desktop). tools/build.mjs splits anything
 * over 15 MiB into `.partN` chunks in dist/, so the deployment unit is the
 * chunk, not the source file — this script checks the chunks in dist/ when it
 * is present and reports the source file separately.
 *
 * Usage: npm run check:vm
 */
import { readdir, stat } from "node:fs/promises";
import { existsSync } from "node:fs";
import path from "node:path";

const LIMIT = 26214400; // 25 MiB
const MiB = 1024 * 1024;

/** Assets the hub itself needs, with the reason each one matters. */
const REQUIRED = [
  ["static/vm/libv86.js", "v86 emulator runtime"],
  ["static/vm/v86.wasm", "v86 CPU core (WebAssembly)"],
  ["static/vm/seabios.bin", "system BIOS"],
  ["static/vm/vgabios.bin", "VGA BIOS"],
  ["static/vm/linux.iso", "v86 guest image"],
  ["static/vm/ubuntu.html", "Ubuntu console machine"],
  ["static/vm/ubuntu/rootfs.xz", "Ubuntu guest rootfs"],
  ["static/vm/ubuntu/kernel.xz", "Ubuntu guest kernel"],
  ["static/vm/ubuntu/bbl.xz", "RISC-V boot loader"],
];

const EXTERNAL = [
  ["https://bellard.org/jslinux/vm.html", "JSLinux — framed, no local copy"],
  ["https://webvm.io/", "WebVM — framed, disk image stays on their CDN"],
];

const rows = [];

async function walk(dir) {
  const out = [];
  let entries;
  try {
    entries = await readdir(dir, { withFileTypes: true });
  } catch {
    return out;
  }
  for (const entry of entries) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) out.push(...(await walk(full)));
    else out.push(full);
  }
  return out;
}

const assetPattern = /\.(iso|img|bin|wasm|js|mjs|cfg|ext2|qcow2|xz|html)(\.part\d+)?$/i;

/* Windows' path.join gives backslashes; report every path the same way. */
const posix = (file) => file.split(path.sep).join("/");

function classify(file) {
  if (/\.part\d+$/i.test(file)) return "chunk";
  if (/^(static\/vm|vm|dist\/vm)\//.test(file)) return "vm";
  return "other";
}

for (const root of ["static/vm"]) {
  for (const raw of await walk(root)) {
    if (!assetPattern.test(raw)) continue;
    const info = await stat(raw);
    const file = posix(raw);
    rows.push({ file, bytes: info.size, kind: classify(file), deployed: false });
  }
}

// The Pages build: what actually ships, chunked by tools/build.mjs.
if (existsSync("dist/vm")) {
  for (const raw of await walk("dist/vm")) {
    if (!assetPattern.test(raw)) continue;
    const info = await stat(raw);
    const file = posix(raw);
    rows.push({ file, bytes: info.size, kind: classify(file), deployed: true });
  }
}

rows.sort((a, b) => b.bytes - a.bytes || a.file.localeCompare(b.file));

const fail = [];
const pad = (text, width) => String(text).padEnd(width);

console.log("");
console.log("Browser VM Hub — self-hosted asset sizes");
console.log("limit: 25 MiB (26,214,400 bytes) per file\n");
console.log(pad("file", 42) + pad("MiB", 10) + pad("bytes", 14) + "status");
console.log("-".repeat(84));

for (const row of rows) {
  const over = row.bytes > LIMIT;
  const status = over
    ? row.deployed
      ? "OVER LIMIT"
      : row.kind === "chunk"
        ? "ok (chunk)"
        : "OVER LIMIT — split at build"
    : "ok";
  if (over && row.deployed) fail.push(row.file);
  console.log(
    pad(row.file, 42) +
      pad((row.bytes / MiB).toFixed(2), 10) +
      pad(row.bytes, 14) +
      status,
  );
}
console.log("-".repeat(84));

const missing = [];
for (const [file, why] of REQUIRED) {
  const found = rows.some((row) => row.file === file || row.file === "dist/" + file);
  if (!found) missing.push(file + "  (" + why + ")");
}

console.log("\nrequired for the browser machines:");
for (const [file, why] of REQUIRED) {
  const row = rows.find((item) => item.file === file || item.file === "dist/" + file);
  const state = row ? (row.bytes / MiB).toFixed(2) + " MiB" : "MISSING";
  console.log("  " + (state === "MISSING" ? "✗" : "✓") + " " + pad(file, 24) + pad(state, 12) + why);
}

console.log("\nframed (third-party, downloaded by the visitor's browser, not by this repo):");
for (const [url, note] of EXTERNAL) console.log("  → " + pad(url, 40) + note);

if (fail.length) {
  console.log("\nFAIL: deployed assets over 25 MiB: " + fail.join(", "));
  process.exitCode = 1;
} else if (missing.length) {
  console.log("\nFAIL: missing hub assets: " + missing.join(", "));
  process.exitCode = 1;
} else {
  console.log("\nOK: every deployed asset is under 25 MiB.");
}
console.log("");
