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
 * origin. The result is written to dist/standalone.html and also emitted as a
 * dist/standalone.datauri.txt containing a data:text/html;base64,... URI.
 *
 * Usage: node tools/build-standalone.mjs  (after the main build copied dist/)
 */
import { readFile, writeFile, mkdir, access } from "node:fs/promises";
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
    // No imports: convert to a classic script so it runs without module/CORS.
    converted++;
    const safe = body.replace(/<\/script/gi, "<\\/script");
    replacements.push([full, `<script>\n${safe}\n</script>`]);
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

  const allMissing = [...new Set([...media.missing, ...links.missing, ...styles.missing, ...cssUrls.missing, ...scripts.missing])];

  // Drop the <base> element if present (it breaks data: navigation).
  html = html.replace(/<base\b[^>]*>/gi, "");

  const outFile = join(DIST, "standalone.html");
  await writeFile(outFile, html, "utf8");

  // Emit a ready-to-use data:text/html URI. Keep it in a separate file rather
  // than printing the (potentially multi-megabyte) string to the console.
  const dataUri = "data:text/html;charset=utf-8;base64," + Buffer.from(html, "utf8").toString("base64");
  await writeFile(join(DIST, "standalone.datauri.txt"), dataUri, "utf8");

  const kb = (n) => (n / 1024).toFixed(1);
  console.log(
    `standalone build: ${kb(html.length)} html, ` +
    `${scripts.count} scripts, ${scripts.externalized} module-graphs externalized, ` +
    `${inlineMods.converted} inline-modules->classic, ${inlineMods.externalized} inline-modules kept, ${styles.count} styles, ` +
    `${media.count} media, ${links.count} link-assets, ${cssUrls.count} css-urls inlined.`,
  );
  console.log(`  -> dist/standalone.html`);
  console.log(`  -> dist/standalone.datauri.txt (${kb(dataUri.length)})`);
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