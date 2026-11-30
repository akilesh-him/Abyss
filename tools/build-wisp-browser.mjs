/* Build the single-file Wisp browser.
 *
 * Output: index.html at the repository root.
 *
 * The Epoxy transport (including its libcurl WASM, already Base64-inlined
 * upstream) is Base64-embedded here as well, so the shipped file never fetches
 * a .wasm/.mjs sibling. That is what makes it work from file:// where sibling
 * fetches are blocked.
 *
 * The app module, the in-frame shim and the inspection guard are compacted
 * (comments and layout removed, via the acorn/astring already in devDeps) and
 * the shim is Base64-encoded at rest. That is obfuscation for a file people can
 * still read, not encryption: see tools/wisp-browser/guard.js for the actual
 * limit of what "inspecting not allowed" can promise.
 */

import { readFile, writeFile, stat } from "node:fs/promises";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import * as acorn from "acorn";
import { generate } from "astring";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const SOURCE = join(ROOT, "tools", "wisp-browser");
const EPOXY = join(ROOT, "static", "epoxy", "index.mjs");
const OUTPUT = join(ROOT, "index.html");

/* Parse and re-print without comments or indentation. Falls back to the
 * original source if the printer cannot handle a construct, so the build never
 * ships broken code because of compaction. */
function compact(source, label, sourceType) {
  try {
    const ast = acorn.parse(source, { ecmaVersion: "latest", sourceType });
    const printed = generate(ast, { comments: false, indent: "", lineEnd: "\n" });
    /* Re-parse to be sure the printed program is still valid. */
    acorn.parse(printed, { ecmaVersion: "latest", sourceType });
    return printed;
  } catch (error) {
    console.warn(`  ! ${label}: compaction skipped (${error.message})`);
    return source;
  }
}

function replacePlaceholder(source, name, value) {
  const pattern = new RegExp('(["\'])(' + name + ')\\1');
  if (!pattern.test(source)) throw new Error(`build placeholder ${name} is missing`);
  return source.replace(pattern, () => JSON.stringify(value));
}

function inline(source) {
  /* A literal closing script tag would end the inline element early. Escaping
   * the slash is valid wherever one can appear here (string literals). */
  return source.replace(/<\/script/gi, "<\\/script");
}

async function main() {
  const [shell, app, bootstrap, guard, epoxy] = await Promise.all([
    readFile(join(SOURCE, "shell.html"), "utf8"),
    readFile(join(SOURCE, "app.js"), "utf8"),
    readFile(join(SOURCE, "bootstrap.js"), "utf8"),
    readFile(join(SOURCE, "guard.js"), "utf8"),
    readFile(EPOXY)
  ]);

  if (!shell.includes("<!--APP-->")) {
    throw new Error("shell.html is missing the <!--APP--> insertion point");
  }
  if (!shell.includes("<!--GUARD-->")) {
    throw new Error("shell.html is missing the <!--GUARD--> insertion point");
  }

  const epoxyBase64 = epoxy.toString("base64");
  const bootstrapBase64 = Buffer.from(bootstrap, "utf8").toString("base64");

  let module = compact(app, "app.js", "module");
  const moduleSourceSize = module.length;
  module = replacePlaceholder(module, "__EPOXY_SOURCE_B64__", epoxyBase64);
  module = replacePlaceholder(module, "__BOOTSTRAP_SOURCE_B64__", bootstrapBase64);
  module = inline(module);

  const guardSource = inline(compact(guard, "guard.js", "script"));

  const html = shell
    .replace("<!--GUARD-->", () => `<script>\n${guardSource}\n</script>`)
    .replace("<!--APP-->", () => `<script type="module">\n${module}\n</script>`);

  await writeFile(OUTPUT, html, "utf8");
  const info = await stat(OUTPUT);
  console.log(
    `wisp browser: ${(info.size / 1048576).toFixed(2)} MB · ` +
    `epoxy ${(epoxy.length / 1048576).toFixed(2)} MB inline · ` +
    `shim ${(bootstrap.length / 1024).toFixed(1)} KB -> ` +
    `${(bootstrapBase64.length / 1024).toFixed(1)} KB b64 · ` +
    `app ${(app.length / 1024).toFixed(1)} KB -> ${(moduleSourceSize / 1024).toFixed(1)} KB · ` +
    `guard ${(guard.length / 1024).toFixed(1)} KB -> ${(guardSource.length / 1024).toFixed(1)} KB`
  );
  console.log("  -> index.html");
}

main().catch((error) => {
  console.error("wisp browser build failed:", error);
  process.exit(1);
});
