/* Build a fully self-contained standalone.html for null-origin use.
 *
 * Reads index.html, then inlines every same-origin asset it references:
 *   - <script src="...">            -> <script>...contents...</script>
 *   - <script type="module" src>    -> <script type="module">...contents...</script>
 *   - <link rel="stylesheet">       -> <style>...contents...</style>
 *   - <link rel="icon/preload">     -> data: URI
 *   - <img src>, <source data-src>  -> data: URI (Base64)
 *   - <video poster>                -> data: URI
 *   - Inline <svg>/markup is kept verbatim.
 *
 * Absolute https:// resources (CDN scripts, Google Fonts, Supabase, PeerJS,
 * React) are left as-is: they already load cross-origin and work from a null
 * origin. The result is written to dist/standalone.html and mirrored to
 * Abyss.svg. A base64 data: URI edition is not emitted: it is ~33% larger than
 * the html it encodes, so it can never pass Cloudflare's 25 MiB asset limit.
 *
 * Usage: node tools/build-standalone.mjs  (after the main build copied dist/)
 */
import { readFile, writeFile, mkdir, access } from "node:fs/promises";
import { deflateRawSync } from "node:zlib";
import { resolve, dirname, extname, join } from "node:path";

const ROOT = resolve(dirname(new URL(import.meta.url).pathname).replace(/^\/([A-Za-z]:)/, "$1"), "..");
const DIST = join(ROOT, "dist");
const ENTRY = join(DIST, "index.html");

/* Absolute remote backend used when a referenced module cannot be inlined
   (ES module graphs with relative imports must be fetched as a unit). Mirrors
   the <meta name="abyss-backend"> default in shared/app-env.js. Override with
   ABYSS_REMOTE_BASE in the environment. */
const REMOTE_BASE = (process.env.ABYSS_REMOTE_BASE || "https://abyss-cc.wasmer.app").replace(/\/+$/, "");

const MIME = {
  ".js": "text/javascript",
  ".mjs": "text/javascript",
  ".css": "text/css",
  ".json": "application/json",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".webp": "image/webp",
  ".gif": "image/gif",
  ".ico": "image/x-icon",
  ".woff": "font/woff",
  ".woff2": "font/woff2",
  ".ttf": "font/ttf",
  ".otf": "font/otf",
  ".mp4": "video/mp4",
  ".webm": "video/webm",
  ".mp3": "audio/mpeg",
  ".wav": "audio/wav",
  ".wasm": "application/wasm",
};

function mimeFor(path) {
  return MIME[extname(path).toLowerCase()] || "application/octet-stream";
}

async function exists(path) {
  try { await access(path); return true; } catch { return false; }
}

/* Resolve a relative reference from index.html against DIST. Returns the
   absolute filesystem path, or null if it is external or unresolvable. */
function resolveAsset(ref) {
  if (!ref) return null;
  if (/^(?:[a-z][a-z0-9+.-]*:|\/\/)/i.test(ref)) return null; // absolute / CDN
  if (ref.startsWith("#")) return null; // hash
  const clean = ref.split(/[?#]/, 1)[0];
  if (!clean) return null;
  // Reject parent traversal out of dist for safety.
  const full = resolve(DIST, clean);
  if (!full.startsWith(DIST)) return null;
  return full;
}

async function inlineAsset(ref) {
  const full = resolveAsset(ref);
  if (!full) return { external: true, ref };
  if (!(await exists(full))) return { missing: ref };
  const buf = await readFile(full);
  const mime = mimeFor(full);
  return { data: `data:${mime};base64,${buf.toString("base64")}` };
}

async function inlineCode(ref) {
  const full = resolveAsset(ref);
  if (!full) return { external: true, ref };
  if (!(await exists(full))) return { missing: ref };
  return { code: await readFile(full, "utf8") };
}

const MAX_INLINE_ASSET = 6 * 1024 * 1024; // 6 MB; larger assets are left as-is

function attr(html, name, tag) {
  const re = new RegExp(`<${tag}\\b[^>]*\\b${name}=["']([^"']*)["']`, "i");
  const m = html.match(re);
  return m ? m[1] : null;
}

// Detect whether a module body contains static import/export-from declarations
// that would need sibling files to resolve. Dynamic import() is fine.
function hasStaticImports(code) {
  // import ... from '...'  |  import '...'  |  export ... from '...'
  return /(?:^|[\s;])(?:import|export)\b[^;]*?\bfrom\s*["'][^"']+["']/.test(code) ||
         /(?:^|[\s;])import\s*["'][^"']+["']/.test(code);
}

// Rewrite relative/absolute-path import specifiers inside a module body to
// absolute remote-backend URLs so they resolve from a data:/file: origin.
function rewriteImportSpecifiers(code) {
  return code.replace(
    /(\bfrom\s*|\bimport\s*)(["'])(\.\.?\/[^"']+|\/[^"']+)\2/g,
    (full, kw, q, spec) => `${kw}${q}${REMOTE_BASE}${spec.startsWith("/") ? "" : "/"}${spec}${q}`
  );
}

// Replace <script ... src="X" ...></script>, inlining classic scripts and
// self-contained modules, while keeping multi-file module graphs external.
async function inlineScripts(html) {
  let count = 0, externalized = 0, missing = [];
  const scriptRe = /<script\b([^>]*?)\bsrc=["']([^"']+)["']([^>]*)>\s*<\/script>/gi;
  const replacements = [];
  let m;
  while ((m = scriptRe.exec(html))) {
    const [full, beforeSrc, src, afterSrc] = m;
    const attrs = (beforeSrc + afterSrc).trim();
    const typeMatch = attrs.match(/\btype=["']([^"']+)["']/i);
    const type = typeMatch ? typeMatch[1].toLowerCase() : "text/javascript";
    const isModule = type === "module";
    const result = await inlineCode(src);
    if (result.external) {
      // CDN scripts already absolute; leave as-is.
      continue;
    }
    if (result.missing) {
      missing.push(result.missing);
      continue;
    }
    // Module graphs with static imports cannot be inlined (their relative
    // specifiers would resolve against the data: URL). Keep them external
    // but point them at the remote backend absolute URL.
    if (isModule && hasStaticImports(result.code)) {
      externalized++;
      const abs = `${REMOTE_BASE}/${src.replace(/^\.?\//, "")}`;
      replacements.push([full, `<script type="module" src="${abs}"></script>`]);
      continue;
    }
    count++;
    let body = result.code;
    if (isModule) body = rewriteImportSpecifiers(body);
    // Escape </script> sequences so inlined JS can't break out.
    const safe = body.replace(/<\/script/gi, "<\\/script");
    const attrsOut = isModule ? ` type="module"` : "";
    replacements.push([full, `<script${attrsOut}>\n${safe}\n</script>`]);
  }
  for (const [full, out] of replacements) html = html.split(full).join(out);
  return { html, count, externalized, missing };
}

// Inline <script type="module"> blocks (no src). Modules with no imports are
// converted to classic scripts (no module/CORS issues from a data: origin).
// Modules WITH imports are externalized to the remote backend as a module
// graph, because their relative specifiers cannot resolve from a data: URL.
async function rewriteInlineModules(html) {
  let converted = 0, externalized = 0;
  const modRe = /<script\b([^>]*)>([\s\S]*?)<\/script>/gi;
  const replacements = [];
  let m;
  while ((m = modRe.exec(html))) {
    const [full, attrs, body] = m;
    if (!/\btype=["']module["']/i.test(attrs)) continue;
    if (/\bsrc=/.test(attrs)) continue; // external module, handled elsewhere
    if (hasStaticImports(body) || /import\s*\(/.test(body)) {
      // Has static or dynamic imports that need the module graph. Externalize
      // to the remote backend. We cannot inline a unique URL, so use a
      // data:text/javascript fallback that re-exports nothing — instead keep
      // the inline module but rewrite static imports to absolute URLs.
      // (Inline modules with only dynamic import() of absolute paths work.)
      externalized++;
      const rewritten = rewriteImportSpecifiers(body);
      replacements.push([full, `<script type="module">${rewritten}</script>`]);
      continue;
    }
    // No imports: keep the module as-is. Module scope is what these files
    // expect (top-level export and per-module helper names); converting them
    // to classic scripts changes their semantics and can collide globals.
    continue;
  }
  for (const [full, out] of replacements) html = html.split(full).join(out);
  return { html, converted, externalized };
}

// Replace <link ... rel="stylesheet" ... href="X" ...> with <style>...</style>
// (handles href before rel, rel before href, and any attribute order).
async function inlineStyles(html) {
  let count = 0, missing = [];
  // Find every <link ...> tag, then inspect its attributes individually.
  const linkRe = /<link\b[^>]*>/gi;
  const replacements = [];
  let m;
  while ((m = linkRe.exec(html))) {
    const tag = m[0];
    const relMatch = tag.match(/\brel=["']([^"']+)["']/i);
    const hrefMatch = tag.match(/\bhref=["']([^"']+)["']/i);
    if (!relMatch || !/\bstylesheet\b/i.test(relMatch[1])) continue;
    if (!hrefMatch) continue;
    const href = hrefMatch[1];
    const result = await inlineCode(href);
    if (result.external) continue;
    if (result.missing) { missing.push(result.missing); continue; }
    count++;
    const safe = result.code.replace(/<\/style/gi, "<\\/style");
    replacements.push([tag, `<style>\n${safe}\n</style>`]);
  }
  for (const [full, out] of replacements) html = html.split(full).join(out);
  return { html, count, missing };
}

// Replace <link rel="icon|preload|apple-touch-icon" ... href="X" ...> with a
// data URI (any attribute order).
async function inlineLinkAssets(html) {
  let count = 0, missing = [];
  const linkRe = /<link\b[^>]*>/gi;
  const replacements = [];
  let m;
  while ((m = linkRe.exec(html))) {
    const tag = m[0];
    const relMatch = tag.match(/\brel=["']([^"']+)["']/i);
    const hrefMatch = tag.match(/\bhref=["']([^"']+)["']/i);
    if (!relMatch || !/^(icon|preload|apple-touch-icon|mask-icon)$/i.test(relMatch[1])) continue;
    if (!hrefMatch) continue;
    const href = hrefMatch[1];
    // preload of scripts/styles is handled elsewhere; skip those.
    if (/^preload$/i.test(relMatch[1]) && /\bas=["'](script|style)["']/i.test(tag)) continue;
    const result = await inlineAsset(href);
    if (result.external) continue;
    if (result.missing) { missing.push(result.missing); continue; }
    if (!result.data) continue;
    count++;
    replacements.push([tag, tag.replace(href, result.data)]);
  }
  for (const [full, out] of replacements) html = html.split(full).join(out);
  return { html, count, missing };
}

// Replace <img src>, <source src|data-src>, <video poster> with data URIs.
async function inlineMedia(html) {
  let count = 0, missing = [];
  const replacements = [];
  const patterns = [
    /(<img\b[^>]*\bsrc=)["']([^"']+)["']/gi,
    /(<source\b[^>]*\b(?:src|data-src)=)["']([^"']+)["']/gi,
    /(<video\b[^>]*\bposter=)["']([^"']+)["']/gi,
  ];
  for (const re of patterns) {
    let m;
    while ((m = re.exec(html))) {
      const [full, prefix, src] = m;
      if (/^(?:data:|blob:|#)/i.test(src)) continue;
      const result = await inlineAsset(src);
      if (result.external) continue;
      if (result.missing) { missing.push(result.missing); continue; }
      if (!result.data) continue;
      if (result.data.length > MAX_INLINE_ASSET * 4) continue; // base64 inflates ~33%
      count++;
      replacements.push([full, `${prefix}"${result.data}"`]);
    }
  }
  for (const [full, out] of replacements) html = html.split(full).join(out);
  return { html, count, missing };
}

// Inline any url(...) references inside <style> blocks that point at
// same-origin files (e.g. background-image: url('static/img/x.png')).
async function inlineCssUrls(html) {
  let count = 0, missing = [];
  const styleRe = /<style\b[^>]*>([\s\S]*?)<\/style>/gi;
  const replacements = [];
  let sm;
  while ((sm = styleRe.exec(html))) {
    const [full, css] = sm;
    const urlRe = /url\(\s*["']?([^"')]+)["']?\s*\)/gi;
    let updated = css;
    let um;
    while ((um = urlRe.exec(css))) {
      const [fullUrl, ref] = um;
      // Skip data/blob/hash, protocol-relative/absolute, and percent-encoded
      // fragment refs (e.g. url(%23n) inside an inlined SVG).
      if (/^(?:data:|blob:|#|\/\/|https?:|%)/i.test(ref)) continue;
      if (ref.startsWith("#")) continue;
      const result = await inlineAsset(ref);
      if (result.external) continue;
      if (result.missing) { missing.push(result.missing); continue; }
      if (!result.data) continue;
      count++;
      updated = updated.split(fullUrl).join(`url("${result.data}")`);
    }
    replacements.push([full, `<style>${updated}</style>`]);
  }
  for (const [full, out] of replacements) html = html.split(full).join(out);
  return { html, count, missing };
}

/* The games page fetches its provider catalogue at runtime. A null-origin
 * standalone page cannot fetch that same-origin JSON, so bake it into the head
 * where games.js can pick it up without a server. */
async function inlineProviderCatalog(html) {
  const path = join(DIST, "shared/provider-catalog.json");
  if (!(await exists(path))) return html;
  const json = await readFile(path, "utf8");
  JSON.parse(json); // fail the build on a malformed catalogue
  const tag = `<script>window.UBG_PROVIDER_CATALOG=${json.replace(/<\//g, "<\\/")};</script>`;
  return html.replace(/<head\b[^>]*>/i, (match) => match + tag);
}

/* Externalized module scripts are the remaining null-origin CORS failures.
 * Their whole graph is small, so bundle it into blob: module URLs at runtime:
 * no server, no CORS headers needed. Relative specifiers are replaced with
 * __ABYSS_DEP_<n>__ tokens that resolve to the dependency's blob URL. */
const MODULE_TAG_RE = /<script\b[^>]*\btype=["']module["'][^>]*\bsrc=["']https:\/\/abyss-cc\.wasmer\.app\/([^"']+)["'][^>]*>\s*<\/script>/gi;
const IMPORT_SPEC_RE = /((?:from|import)\s*\(?\s*)(["'])(\.\.?\/[^"']+|\/[^"']+)\2/g;

function normalizeModulePath(spec, from) {
  const parts = from.split("/").slice(0, -1).concat(spec.split("/"));
  const out = [];
  for (const part of parts) {
    if (!part || part === ".") continue;
    if (part === "..") out.pop();
    else out.push(part);
  }
  return out.join("/");
}

async function inlineModuleGraphs(html) {
  const entries = [];
  const tags = [];
  let m;
  while ((m = MODULE_TAG_RE.exec(html))) {
    const path = m[1].split("?")[0];
    if (!entries.includes(path)) entries.push(path);
    tags.push(m[0]);
  }
  if (!entries.length) return { html, files: 0 };

  // Modules the app imports on demand also become blob URLs, so dynamic
  // imports through AbyssEnv.net.url keep working from a null origin.
  const extras = [];
  for (const path of [
    "account/account-sync.mjs",
    "account/profile-picture.mjs",
    "vm/vm-dashboard.mjs",
    "vm/vm-hub.mjs",
    // The browser's Wisp fallback so a throttled relay does not leave the tab
    // with no transport at all. Its Epoxy engine (1.7 MB) is fetched from a
    // CORS-enabled copy of the site on first use instead of being inlined: the
    // standalone file already sits close to the 25 MiB per-asset host limit.
    "browser/wisp-engine.mjs",
  ]) {
    if (await exists(join(DIST, path))) extras.push(path);
  }

  const code = new Map();
  const order = [];
  const state = new Map();
  let broken = false;

  async function visit(path) {
    if (state.get(path) === 2) return;
    if (state.get(path) === 1) { broken = true; return; }
    state.set(path, 1);
    let src;
    try { src = await readFile(join(DIST, path), "utf8"); } catch { broken = true; return; }
    code.set(path, src);
    let spec;
    IMPORT_SPEC_RE.lastIndex = 0;
    const deps = [];
    while ((spec = IMPORT_SPEC_RE.exec(src))) {
      const target = normalizeModulePath(spec[3], path);
      if (await exists(join(DIST, target))) deps.push(target);
    }
    for (const dep of deps) await visit(dep);
    state.set(path, 2);
    order.push(path);
  }
  for (const entry of entries.concat(extras)) await visit(entry);
  if (broken) return { html, files: 0 };

  const index = new Map(order.map((path, i) => [path, i]));
  const sources = order.map((path) => {
    const src = code.get(path);
    let out = "", last = 0, spec;
    IMPORT_SPEC_RE.lastIndex = 0;
    while ((spec = IMPORT_SPEC_RE.exec(src))) {
      const target = normalizeModulePath(spec[3], path);
      if (!index.has(target)) {
        // A root-relative import that is not part of the graph still has to be
        // an absolute https URL inside a blob module, never a bare path.
        if (spec[3].startsWith("/")) {
          out += src.slice(last, spec.index) + spec[1] + spec[2] + REMOTE_BASE + spec[3] + spec[2];
          last = spec.index + spec[0].length;
        }
        continue;
      }
      out += src.slice(last, spec.index) + spec[1] + spec[2] +
        "__ABYSS_DEP_" + index.get(target) + "__" + spec[2];
      last = spec.index + spec[0].length;
    }
    return out + src.slice(last);
  });

  const data = JSON.stringify({ paths: order, entries, code: sources }).replace(/</g, "\\u003c");
  const loader = '<script id="abyss-module-graph" type="application/json">' + data + '</script>\n' +
    String.raw`<script>
(function () {
  var el = document.getElementById("abyss-module-graph");
  if (!el) return;
  var data = JSON.parse(el.textContent);
  var urls = [];
  for (var i = 0; i < data.code.length; i++) {
    var body = data.code[i];
    for (var d = 0; d < urls.length; d++) body = body.split("__ABYSS_DEP_" + d + "__").join(urls[d]);
    urls[i] = URL.createObjectURL(new Blob([body], { type: "text/javascript" }));
  }
  window.__ABYSS_BLOB_URLS__ = {};
  for (var j = 0; j < data.paths.length; j++) {
    window.__ABYSS_BLOB_URLS__["/" + data.paths[j]] = urls[j];
  }
    window.__ABYSS_IMPORT_MODULES__ = function () {
    return data.entries.reduce(function (chain, path) {
      return chain.then(function () {
        var index = data.paths.indexOf(path);
        if (index < 0) return;
        return import(urls[index]).catch(function (error) {
          console.warn("Abyss module unavailable:", path, error);
        });
      });
    }, Promise.resolve());
  };
})();
</script>`;

  for (const tag of tags) html = html.split(tag).join("");
  // Publish the blob map before classic scripts run (some resolve dynamic
  // imports at startup), but import the entries after the document is parsed.
  const head = html.search(/<head\b[^>]*>/i);
  const headEnd = head >= 0 ? html.indexOf(">", head) + 1 : -1;
  html = headEnd > 0 ? html.slice(0, headEnd) + loader + html.slice(headEnd) : loader + html;
  const boot = '<script>if (window.__ABYSS_IMPORT_MODULES__) window.__ABYSS_IMPORT_MODULES__();</script>';
  const at = html.lastIndexOf("</body>");
  html = at >= 0 ? html.slice(0, at) + boot + html.slice(at) : html + boot;
  return { html, files: order.length };
}

/* Relative images, icons and CSS backgrounds point at the user's disk in a
 * downloaded edition. Resolve failures against the public site instead; images
 * need no CORS and the deployed tree still carries the 7 GB picture folders. */
async function injectAssetBase(html) {
  const script = String.raw`<script>
(function () {
  if (location.protocol !== "file:") return;
  var BASE = "https://abyss-cc.wasmer.app/";
  var DOC_BASE = (function () {
    try { return new URL(".", document.baseURI).href; } catch (e) { return ""; }
  })();
  function absolute(value) {
    if (!value || /^(?:data:|blob:|https?:|\/\/|#)/i.test(value)) return null;
    var ref = String(value);
    // Wallpapers and other JS-set paths arrive as file:// URLs; strip the
    // folder the downloaded edition lives in so the path stays site-relative.
    if (/^file:/i.test(ref)) {
      if (!DOC_BASE || ref.indexOf(DOC_BASE) !== 0) return null;
      ref = ref.slice(DOC_BASE.length);
    }
    return BASE + ref.replace(/^\.?\//, "");
  }
  function fixImage(img) {
    var next = absolute(img.getAttribute("src"));
    if (next) img.src = next;
    var set = img.getAttribute("srcset");
    if (set && !/^(?:data:|https?:)/i.test(set)) {
      img.srcset = set.split(",").map(function (part) {
        var bits = part.trim().split(/\s+/);
        var url = absolute(bits.shift());
        return url ? [url].concat(bits).join(" ") : part.trim();
      }).join(", ");
    }
  }
  function fixElement(el) {
    if (!el || el.nodeType !== 1) return;
    if (el.tagName === "IMG") fixImage(el);
    if (el.style && el.style.backgroundImage) {
      el.style.backgroundImage = el.style.backgroundImage.replace(/url\((['"]?)([^)'"]+)\1\)/g, function (match, quote, url) {
        var next = absolute(url);
        return next ? 'url("' + next + '")' : match;
      });
    }
    // Wallpapers are applied through a custom property (--custom-bg-image), so
    // every declared property needs the same treatment as background-image.
    if (el.style && el.style.length) {
      var names = [];
      for (var i = 0; i < el.style.length; i++) names.push(el.style[i]);
      names.forEach(function (name) {
        var value = el.style.getPropertyValue(name);
        if (!value || value.indexOf("url(") === -1) return;
        var replaced = value.replace(/url\((['"]?)([^)'"]+)\1\)/g, function (match, quote, url) {
          var next = absolute(url);
          return next ? 'url("' + next + '")' : match;
        });
        if (replaced !== value) el.style.setProperty(name, replaced);
      });
    }
    if (el.querySelectorAll) el.querySelectorAll("img").forEach(fixImage);
  }
  document.addEventListener("error", function (event) {
    var el = event.target;
    if (!el || el.tagName !== "IMG" || el.dataset.abyssAssetRetry) return;
    var next = absolute(el.getAttribute("src"));
    if (next) { el.dataset.abyssAssetRetry = "1"; el.src = next; }
  }, true);
  function start() {
    document.querySelectorAll("style").forEach(function (sheet) {
      sheet.textContent = sheet.textContent.replace(/url\((['"]?)([^)'"]+)\1\)/g, function (match, quote, url) {
        var next = absolute(url);
        return next ? 'url("' + next + '")' : match;
      });
    });
    fixElement(document.body);
    new MutationObserver(function (records) {
      records.forEach(function (record) {
        if (record.type === "attributes") fixElement(record.target);
        else record.addedNodes.forEach(fixElement);
      });
    }).observe(document.documentElement, {
      childList: true, subtree: true, attributes: true,
      attributeFilter: ["src", "srcset", "style"]
    });
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", start);
  else start();
})();
</script>`;
  const at = html.lastIndexOf("</body>");
  return at >= 0 ? html.slice(0, at) + script + html.slice(at) : html + script;
}

/* The OS store reads its catalog over the network. Bake it into standalone so
 * the store opens without a server, just like the games catalog. */
async function inlineStoreCatalog(html) {
  const path = join(DIST, "store/catalog.json");
  if (!(await exists(path))) return html;
  const json = await readFile(path, "utf8");
  JSON.parse(json);
  const tag = `<script>window.__ABYSS_STORE_CATALOG__=${json.replace(/<\//g, "<\\/")};</script>`;
  return html.replace(/<head\b[^>]*>/i, (match) => match + tag);
}

/* Inline <script type="module"> blocks cannot import from a blob URL statically:
 * the loader publishes the blob map synchronously in <head>, so rewrite their
 * import statements into awaited dynamic imports that read that map. This is
 * what makes the VM dashboard and hub load from a downloaded file instead of
 * hitting CORS against the remote backend. */
function blobUrlExpression(spec) {
  const path = spec
    .replace(REMOTE_BASE, "")
    .replace(/^\/+/, "")
    .replace(/^(?:\.\/)+/, "");
  return `((self.__ABYSS_BLOB_URLS__ && self.__ABYSS_BLOB_URLS__["/${path}"]) || ${JSON.stringify(spec)})`;
}

function rewriteInlineModuleImports(html) {
  let count = 0;
  const modRe = /<script\b([^>]*)>([\s\S]*?)<\/script>/gi;
  const replacements = [];
  let m;
  while ((m = modRe.exec(html))) {
    const [full, attrs, body] = m;
    if (!/\btype=["']module["']/i.test(attrs)) continue;
    if (/\bsrc=/.test(attrs)) continue;
    if (!/\bfrom\s*["'][^"']*abyss-cc\.wasmer\.app/.test(body)) continue;
    const rewritten = body
      .replace(
        /^[ \t]*import\s+([\w$*{}\s,]+?)\s+from\s+(["'])([^"']+)\2\s*;?/gm,
        (stmt, clause, quote, spec) => {
          const url = blobUrlExpression(spec);
          const trimmed = clause.trim();
          const named = trimmed.match(/^\{([\s\S]*)\}$/);
          const namespace = trimmed.match(/^\*\s+as\s+([\w$]+)$/);
          const def = trimmed.match(/^([\w$]+)\s*,\s*\{([\s\S]*)\}$/);
          if (named) {
            const props = named[1].split(",").map((p) => p.trim()).filter(Boolean)
              .map((p) => p.replace(/\s+as\s+/, ": "));
            return `const { ${props.join(", ")} } = await import(${url});`;
          }
          if (namespace) return `const ${namespace[1]} = await import(${url});`;
          if (def) {
            const props = def[2].split(",").map((p) => p.trim()).filter(Boolean)
              .map((p) => p.replace(/\s+as\s+/, ": "));
            return `const { default: ${def[1]}${props.length ? ", " + props.join(", ") : ""} } = await import(${url});`;
          }
          return `const ${trimmed} = await import(${url});`;
        })
      .replace(
        /^[ \t]*import\s+(["'])([^"']+)\1\s*;?/gm,
        (stmt, quote, spec) =>
          /abyss-cc\.wasmer\.app/.test(spec) ? `await import(${blobUrlExpression(spec)});` : stmt,
      );
    if (rewritten === body) continue;
    count++;
    replacements.push([full, full.replace(body, rewritten)]);
  }
  for (const [full, out] of replacements) html = html.split(full).join(out);
  return { html, count };
}

/* The browser machine (v86) reads /vm/libv86.js, the BIOS files and the Linux
 * image over same-origin HTTP, which a downloaded file cannot do. Ship them
 * inside the document as lazily-decoded blob URLs instead. */
async function inlineVmAssets(html) {
  const files = {
    "/vm/libv86.js": "text/javascript",
    "/vm/v86.wasm": "application/wasm",
    "/vm/seabios.bin": "application/octet-stream",
    "/vm/vgabios.bin": "application/octet-stream",
    "/vm/linux.iso": "application/octet-stream",
  };
  const data = {};
  for (const path of Object.keys(files)) {
    const full = join(DIST, path.replace(/^\//, ""));
    if (!(await exists(full))) continue;
    data[path] = (await readFile(full)).toString("base64");
  }
  if (!Object.keys(data).length) return html;
  const payload = JSON.stringify(data).replace(/</g, "\\u003c");
  const types = JSON.stringify(files).replace(/</g, "\\u003c");
  const loader = '<script id="abyss-vm-assets" type="application/json">' + payload + "</script>\n" +
    String.raw`<script>
(function () {
  var el = document.getElementById("abyss-vm-assets");
  if (!el) return;
  var data = JSON.parse(el.textContent);
  var types = ${types};
  var cache = {};
  function url(path) {
    if (cache[path]) return cache[path];
    var b64 = data[path];
    if (!b64) return "";
    var binary = atob(b64);
    var bytes = new Uint8Array(binary.length);
    for (var i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
    cache[path] = URL.createObjectURL(new Blob([bytes], { type: types[path] || "application/octet-stream" }));
    return cache[path];
  }
  var assets = {};
  Object.keys(data).forEach(function (path) {
    Object.defineProperty(assets, path, { enumerable: true, get: function () { return url(path); } });
  });
  window.__ABYSS_VM_ASSETS__ = assets;
})();
</script>`;
  return html.replace(/<head\b[^>]*>/i, (match) => match + loader);
}

/* The arcade grid fetches games/arcade-games.json at runtime. Bake it in too,
 * so the arcade is populated instead of showing "no arcade games". */
async function inlineArcadeCatalog(html) {
  const path = join(DIST, "games/arcade-games.json");
  if (!(await exists(path))) return html;
  const json = await readFile(path, "utf8");
  JSON.parse(json);
  const tag = `<script>window.__ABYSS_ARCADE_GAMES__=${json.replace(/<\//g, "<\\/")};</script>`;
  return html.replace(/<head\b[^>]*>/i, (match) => match + tag);
}

/* Also emit the downloadable "Abyss.svg" wrapper: the whole standalone page is
 * deflated and base64-encoded into <metadata>, and a tiny SVG script inflates it
 * into an iframe so opening the file (or a CDN copy of it) boots the app.
 *
 * It is compressed because the plain page is ~24 MB, which is over the 20 MB
 * per-file limit CDNs such as jsDelivr enforce; deflating it brings the wrapper
 * to roughly 13 MB while keeping the whole app inside one file. Browsers that
 * cannot inflate it fall back to a note pointing at standalone.html. */
async function writeSvgEdition(html) {
  const payload = deflateRawSync(Buffer.from(html, "utf8"), { level: 9 }).toString("base64");
  const wrapped = payload.replace(/(.{120})/g, "$1\n");
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="100%" height="100%" role="document">
  <title>Abyss</title>
  <desc>Standalone edition. Open this SVG file in a browser to use Abyss.</desc>
  <rect width="100%" height="100%" fill="#101010"/>
  <text x="50%" y="48%" text-anchor="middle" fill="#fff" font-family="system-ui,sans-serif" font-weight="700" font-size="40">Abyss</text>
  <text id="abyss-note" x="50%" y="55%" text-anchor="middle" fill="#ddd" font-family="system-ui,sans-serif" font-size="15">Unpacking Abyss…</text>
  <metadata id="application"><![CDATA[${wrapped}]]></metadata>
  <foreignObject id="screen" width="100%" height="100%"/>
  <script><![CDATA[
    (async () => {
      const note = document.getElementById('abyss-note');
      const frame = document.createElementNS('http://www.w3.org/1999/xhtml', 'iframe');
      frame.title = 'Abyss';
      frame.style.cssText = 'display:block;width:100%;height:100%;border:0;background:#101010';
      frame.setAttribute('allowfullscreen', '');
      document.getElementById('screen').append(frame);
      const application = document.getElementById('application');
      let markup = '';
      try {
        if (!window.DecompressionStream) throw new Error('DecompressionStream unavailable');
        const bytes = Uint8Array.from(atob(application.textContent.replace(/\\s+/g, '')), (char) => char.charCodeAt(0));
        const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('deflate-raw'));
        markup = await new Response(stream).text();
      } catch (error) {
        if (note) note.textContent = 'This browser cannot unpack the bundled app - open standalone.html instead.';
        return;
      }
      const doc = frame.contentDocument;
      doc.open();
      doc.write(markup);
      doc.close();
      application.remove();
      if (note) note.remove();
    })();
  ]]></script>
</svg>
`;
  const target = join(ROOT, "Abyss.svg");
  await writeFile(target, svg, "utf8");
  return target;
}

async function main() {
  if (!(await exists(ENTRY))) {
    console.error("dist/index.html not found. Run the main build first (node tools/build.mjs).");
    process.exit(1);
  }
  let html = await readFile(ENTRY, "utf8");

  // Inline same-origin CSS url() references first (inside <style> we add).
  // Order: media -> link assets -> styles -> css urls -> scripts (scripts last
  // so that any runtime references still resolve, and so <style> url() works).
  const media = await inlineMedia(html);
  html = media.html;
  const links = await inlineLinkAssets(html);
  html = links.html;
  const styles = await inlineStyles(html);
  html = styles.html;
  const cssUrls = await inlineCssUrls(html);
  html = cssUrls.html;
  const scripts = await inlineScripts(html);
  html = scripts.html;
  // Rewrite relative import specifiers in inline module scripts.
  const inlineMods = await rewriteInlineModules(html);
  html = inlineMods.html;
  html = await inlineProviderCatalog(html);
  html = await inlineStoreCatalog(html);
  html = await inlineArcadeCatalog(html);
  html = await inlineVmAssets(html);
  const graphs = await inlineModuleGraphs(html);
  html = graphs.html;
  const inlineGraphImports = rewriteInlineModuleImports(html);
  html = inlineGraphImports.html;
  html = await injectAssetBase(html);

  const allMissing = [...new Set([...media.missing, ...links.missing, ...styles.missing, ...cssUrls.missing, ...scripts.missing])];

  // Drop the <base> element if present (it breaks data: navigation).
  html = html.replace(/<base\b[^>]*>/gi, "");

  const outFile = join(DIST, "standalone.html");
  await writeFile(outFile, html, "utf8");
  await writeSvgEdition(html);

  const kb = (n) => (n / 1024).toFixed(1);

  console.log(
    `standalone build: ${kb(html.length)} html, ` +
    `${scripts.count} scripts, ${graphs.files} module files inlined, ${inlineGraphImports.count} inline-module graphs rewired, ` +
    `${inlineMods.converted} inline-modules->classic, ${inlineMods.externalized} inline-modules kept, ${styles.count} styles, ` +
    `${media.count} media, ${links.count} link-assets, ${cssUrls.count} css-urls inlined.`,
  );
  console.log(`  -> dist/standalone.html`);
  console.log(`  -> Abyss.svg`);
  if (allMissing.length) {
    console.warn(
      `standalone build: ${allMissing.length} referenced asset(s) were not found ` +
      `in dist/ and remain as-is (they will 404 from a null origin):\n  ` +
      allMissing.join("\n  "),
    );
  }
}

main().catch((err) => {
  console.error("standalone build failed:", err);
  process.exit(1);
});