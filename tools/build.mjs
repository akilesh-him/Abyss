import { readdir, readFile, writeFile, cp, mkdir, rm, access } from "node:fs/promises";
import { spawnSync } from "node:child_process";
import { resolve, dirname } from "node:path";
for (const directory of ["js", "tools", "tests", "api", "functions", "browser-extension", "proxy-v2", "proxy-sherpa", "."]) {
  for (const entry of await readdir(directory, { withFileTypes: true })) {
    if (!entry.isFile() || !/\.(m?js|cjs)$/.test(entry.name)) continue;
    const result = spawnSync(
      process.execPath,
      ["--check", resolve(directory, entry.name)],
      { encoding: "utf8" },
    );
    if (result.status !== 0) throw new Error(result.stderr);
    const filename = resolve(directory, entry.name);
    const source = await readFile(filename, "utf8");
    for (const match of source.matchAll(
      /(?:from\s*|import\s*\(\s*)["'](\.{1,2}\/[^"']+)["']/g,
    )) {
      await access(resolve(dirname(filename), match[1]));
    }
  }
}
const page = await readFile("index.html", "utf8");
for (const match of page.matchAll(
  /<(?:script|link)\b[^>]*(?:src|href)=["']([^"']+)["']/g,
)) {
  if (!/^(?:https?:|\/\/|#)/.test(match[1]))
    await access(resolve(match[1].split(/[?#]/, 1)[0]));
}
await rm("dist", { recursive: true, force: true });
await mkdir("dist");
for (const entry of [
  "index.html",
  "sw.js",
  "proxy-v2",
  "proxy-sherpa",
  "sherpa",
  "css",
  "js",
  "img",
  "apps",
  "links",
  "terminal",
  "game-pictures",
  "vm",
  "vm-desktop.html",
  "vm-agent",
  "vm-sandbox.mjs",
])
  await cp(entry, "dist/" + entry, { recursive: true });
/* Cloudflare Pages rejects any asset over 25 MiB in the build output; the
   Damn Small Linux image is ~51 MiB and the homepage hero video ~42 MiB
   (both live in the repo, which the Docker/Render path serves whole), so
   the Pages build ships them as numbered parts that js/inbrowser-vm.mjs and
   js/purple-thundercloud.mjs fetch and concatenate at runtime. */
async function splitForPages(path) {
  const asset = await readFile(path).catch(() => null);
  if (!asset) return;
  await rm(path);
  const maxPart = 15 * 1024 * 1024;
  for (let part = 1, offset = 0; offset < asset.length; part++, offset += maxPart)
    await writeFile(path + ".part" + part, asset.subarray(offset, offset + maxPart));
}
await splitForPages("dist/vm/dsl.iso");
await splitForPages("dist/img/purple-thundercloud.mp4");
const wispUrls = [];
if (process.env.WISP_URL) {
  const wispURL = new URL(process.env.WISP_URL);
  if (wispURL.protocol !== 'wss:' || wispURL.username || wispURL.password || wispURL.hash)
    throw new Error('WISP_URL must be a secure WebSocket URL without credentials or a fragment.');
  wispUrls.push(wispURL.href);
}
if (process.env.WISP_URLS) {
  for (const raw of process.env.WISP_URLS.split(',')) {
    const wispURL = new URL(raw.trim());
    if (wispURL.protocol !== 'wss:' || wispURL.username || wispURL.password || wispURL.hash)
      throw new Error('WISP_URLS must contain secure WebSocket URLs without credentials or a fragment.');
    wispUrls.push(wispURL.href);
  }
}
if (wispUrls.length) {
  await writeFile('dist/js/proxy-config.js', 'window.SlipstreamProxyConfig = ' + JSON.stringify({ wispUrls }) + ';\n');
}
for (const [name, path] of Object.entries({
  scramjet: "scramjet",
  "scramjet-v2": "scramjet-v2",
  "controller-v2": "scramjet-controller",
  baremux: "bare-mux",
  epoxy: "epoxy-transport",
}))
  await cp("node_modules/@mercuryworkshop/" + path + "/dist", "dist/" + name, {
    recursive: true,
  });
await mkdir("dist/uv");
for (const file of ["uv.bundle.js", "uv.client.js", "uv.handler.js", "uv.sw.js"])
  await cp(
    "node_modules/@titaniumnetwork-dev/ultraviolet/dist/" + file,
    "dist/uv/" + file,
  );
await cp("uv.config.js", "dist/uv/uv.config.js");
console.log(
  "Build complete. Cloudflare Pages provides the AI API; Wisp requires a WebSocket-capable server.",
);
