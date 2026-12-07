import { readdir, readFile, writeFile, cp, mkdir, rm, access, stat } from "node:fs/promises";
import { spawnSync } from "node:child_process";
import { resolve, dirname, join, basename } from "node:path";
for (const directory of ["static/account", "static/ai", "static/browser", "static/chat", "static/games", "static/ide", "static/media", "static/os", "static/runtimes", "static/shared", "static/vm", "tools", "tests", "api", "functions", "src", "src/browser-extension", "static/proxy-v2", "static/proxy-sherpa", "."]) {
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
const page = await readFile("static/index.html", "utf8");
for (const match of page.matchAll(
  /<(?:script|link)\b[^>]*(?:src|href)=["']([^"']+)["']/g,
)) {
  if (!/^(?:https?:|\/\/|#)/.test(match[1]))
    await access(resolve("static", match[1].split(/[?#]/, 1)[0]));
}
await rm("dist", { recursive: true, force: true });
await mkdir("dist");
for (const entry of [
  "index.html",
  "ai-share.html",
  "ide.html",
  "win32.html",
  "google27e80a49e4e7d982.html",
  "_headers",
  "sw.js",
  "proxy-v2",
  "proxy-sherpa",
  "sherpa",
  "account",
  "ai",
  "browser",
  "chat",
  "desktops-page",
  "ide",
  "media",
  "os",
  "store",
  "runtimes",
  "shared",
  "img",
  "game-pictures",
  "apps",
  "links",
  "terminal",
  "vm-desktop.html",
  "music",
  "vm",
  "boxedwine",
  // The self-hosted Roblox client shell. Its engine package is streamed by
  // the /roblox/webport/engine/ Functions route rather than published here.
  "roblox",
]) {
  // The static/ layout is the current one; the root layout is kept as a
  // fallback so a checkout from either generation still publishes the VM disk
  // and the Wine root (split into parts below) instead of silently dropping
  // them from dist/.
  for (const source of ["static/" + entry, entry]) {
    try {
      await cp(source, "dist/" + entry, { recursive: true });
      break;
    } catch {}
  }
}
await mkdir("dist/games", { recursive: true });
await cp("static/games/catalog.json", "dist/games/catalog.json");
/* The game library's data folders are far too large for hosting, so only the
   Games page's own code is published from games/ alongside the catalog. */
for (const entry of await readdir("static/games", { withFileTypes: true }))
  if (entry.isFile() && /\.(m?js|css|json)$/.test(entry.name))
    await cp("static/games/" + entry.name, "dist/games/" + entry.name);
/* Cloudflare Pages rejects any asset over 25 MiB in the build output. The
   Damn Small Linux image is ~51 MiB and the Wine root filesystem is ~48 MiB
   (both live in the repo, which the Docker/Render path serves whole), so the
   Pages build ships them as numbered parts that the runtime loaders fetch and
   concatenate. Returns null when the asset is small enough to ship whole. */
async function splitForPages(path, maxPart = 15 * 1024 * 1024) {
  const asset = await readFile(path).catch(() => null);
  if (!asset) {
    // The Pages build clones the repository, so a missing asset here means
    // the file never made it into git (or into the clone). Say so instead
    // of shipping a build where the hero video or the VM disk is absent.
    console.warn(`build: ${path} is missing; it will not be available in dist/.`);
    return null;
  }
  if (asset.subarray(0, 64).toString("utf8").includes("git-lfs.github.com"))
    throw new Error(
      `${path} is a Git LFS pointer, not the file itself. Run \`git lfs pull\` before building.`,
    );
  // Small enough to be a single asset on every host: ship it whole, so the
  // runtime loaders fetch one file instead of probing for absent parts.
  if (asset.length <= maxPart) return null;
  await rm(path);
  const parts = [];
  for (let part = 1, offset = 0; offset < asset.length; part++, offset += maxPart) {
    await writeFile(path + ".part" + part, asset.subarray(offset, offset + maxPart));
    parts.push(basename(path) + ".part" + part);
  }
  return { parts, size: asset.length };
}
await splitForPages("dist/vm/dsl.iso");
/* win32/index.html reads this manifest and rebuilds the zip in memory before
   starting BoxedWine, because its on-demand reader needs the whole file. */
const wineZip = "dist/boxedwine/fs/fullWine1.7.55-v8.zip";
const wineParts = await splitForPages(wineZip);
if (wineParts)
  await writeFile(
    wineZip + ".parts.json",
    JSON.stringify({ parts: wineParts.parts, size: wineParts.size }),
  );
const wispUrls = [];
if (process.env.WISP_URL) {
  const wispURL = new URL(process.env.WISP_URL);
  if (wispURL.protocol !== 'wss:' || wispURL.username || wispURL.password || wispURL.hash)
    throw new Error('WISP_URL must be a secure WebSocket URL without credentials or a fragment.');
  wispUrls.push(wispURL.href);
}
if (process.env.WISP_URLS) {
  for (const raw of process.env.WISP_URLS.split(',')) {
    // An empty WISP_URLS= line in .env must not fail the build.
    if (!raw.trim()) continue;
    const wispURL = new URL(raw.trim());
    if (wispURL.protocol !== 'wss:' || wispURL.username || wispURL.password || wispURL.hash)
      throw new Error('WISP_URLS must contain secure WebSocket URLs without credentials or a fragment.');
    wispUrls.push(wispURL.href);
  }
}
// Dead relays (a suspended Render box, an expired DuckDNS host) used to get
// baked into the config and cost a failed handshake on every page load. Probe
// each configured endpoint now and ship only the ones that answer.
async function probeWisp(url, timeoutMs = 5000) {
  if (typeof WebSocket !== "function") return null;
  return await new Promise((resolve) => {
    let socket = null;
    let settled = false;
    const finish = (ok) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      if (socket) try { socket.close(); } catch {}
      resolve(ok);
    };
    const timer = setTimeout(() => finish(false), timeoutMs);
    try {
      socket = new WebSocket(url);
    } catch {
      return finish(false);
    }
    socket.onopen = () => finish(true);
    socket.onerror = () => {};
    socket.onclose = () => finish(false);
  });
}
if (wispUrls.length) {
  // A known-good relay is probed alongside the configured list so a build
  // machine that has simply lost its network cannot be mistaken for "every
  // endpoint is dead" (and cannot silently delete a private relay either).
  const canary = "wss://wisp.mercurywork.shop/";
  const noWebSocket = typeof WebSocket !== "function";
  const [canaryOk, ...probed] = await Promise.all([
    noWebSocket ? Promise.resolve(null) : probeWisp(canary),
    ...wispUrls.map(async (url) => ({ url, ok: noWebSocket ? null : await probeWisp(url) })),
  ]);
  let shipped = wispUrls;
  if (noWebSocket) {
    console.warn("build: this Node has no WebSocket; shipping the Wisp list unverified.");
  } else if (canaryOk !== true) {
    console.warn("build: could not reach any public Wisp relay from this machine; shipping the configured list unverified.");
  } else {
    shipped = probed.filter((entry) => entry.ok === true).map((entry) => entry.url);
    for (const entry of probed)
      if (entry.ok !== true)
        console.warn(`build: dropping dead Wisp endpoint: ${entry.url}`);
  }
  // browser/proxy-runtime.js reads `wispURLs` (the spelling browser/proxy-config.js has
  // always used); writing `wispUrls` here silently dropped the whole list.
  await writeFile('dist/browser/proxy-config.js', 'window.SlipstreamProxyConfig = ' + JSON.stringify({ wispURLs: shipped }) + ';\n');
}
/* Engine assets are published under neutral paths and filenames (rt/, rt2/,
   rctl/) so neither the URLs a visitor's browser requests nor the page markup
   advertise the upstream engine's name to network filter crawlers. The files
   themselves stay byte-identical to the pinned packages; only the names in
   dist/ change. */
const ENGINES = {
  rt: { pkg: "scramjet", files: { "scramjet.all.js": "engine.js", "scramjet.sync.js": "sync.js", "scramjet.wasm.wasm": "core.wasm" } },
  rt2: { pkg: "scramjet-v2", files: { "scramjet_bundled.js": "bundle.js", "scramjet.wasm": "core.wasm" } },
  rctl: { pkg: "scramjet-controller", files: { "controller.api.js": "api.js", "controller.inject.js": "inject.js", "controller.sw.js": "sw.js" } },
};
for (const [name, { pkg, files }] of Object.entries(ENGINES)) {
  await mkdir("dist/" + name, { recursive: true });
  for (const [source, target] of Object.entries(files))
    await cp("node_modules/@mercuryworkshop/" + pkg + "/dist/" + source, "dist/" + name + "/" + target);
}
/* The game player's service worker lives beside the v2 engine it routes. */
await cp("static/proxy-v2/sw.js", "dist/rt2/sw.js");
for (const [name, path] of Object.entries({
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
await cp("static/uv.config.js", "dist/uv/uv.config.js");
/* Every file Cloudflare Pages serves has to stay below its 25 MiB
   per-asset limit, so walk the finished build and fail loudly if an
   oversized file slipped through (a skipped split, a newly added asset)
   rather than letting the deploy reject it. */
const MAX_ASSET = 25 * 1024 * 1024;
const oversized = [];
async function checkAssetSizes(directory) {
  for (const entry of await readdir(directory, { withFileTypes: true })) {
    const full = join(directory, entry.name);
    if (entry.isDirectory()) await checkAssetSizes(full);
    else {
      const { size } = await stat(full);
      if (size >= MAX_ASSET)
        oversized.push(`${full} (${(size / 1048576).toFixed(1)} MiB)`);
    }
  }
}
async function assertAssetSizes() {
  oversized.length = 0;
  await checkAssetSizes("dist");
  if (oversized.length)
    throw new Error(
      "Cloudflare Pages rejects files of 25 MiB or more; split these before deploying:\n  " +
        oversized.join("\n  "),
    );
}
await assertAssetSizes();
console.log(
  "Build complete. Cloudflare Pages provides the AI API; Wisp requires a WebSocket-capable server.",
);
/* Obfuscate the published scripts before standalone.html is assembled, so the
   inlined copy carries the same protection as the served files. Runs on dist/
   only; static/ stays readable. */
await import("./obfuscate.mjs");
/* Dual-target output: also emit a fully self-contained standalone.html (all
   JS/CSS/SVG/Base64 assets inlined) plus a data:text/html URI, so the same
   app runs from file://, data: and about:blank with no local server. */
await import("./build-standalone.mjs");
/* Re-check: standalone.html is emitted after the pass above, and it is the
   largest asset in dist/. */
await assertAssetSizes();
