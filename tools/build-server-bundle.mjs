/* Builds src/server-bundle.mjs: the single-file Node server the Wasmer Edge
   deploy (and anything else that cannot upload node_modules) runs.

   The committed bundle used to be produced by hand, which left it un-runnable:
   it was emitted as ESM without a `require`, so the first CommonJS dependency
   (ws -> events) threw "Dynamic require of \"events\" is not supported" at
   import time. Wasmer then fell back to serving the package as static files,
   and every /api/* route answered its own 404.

   Run `npm run build:server` after changing anything under src/. */

import { build } from "esbuild";
import { readFile, writeFile } from "node:fs/promises";
import { spawnSync } from "node:child_process";

const outfile = "src/server-bundle.mjs";

const result = await build({
  entryPoints: ["src/server.mjs"],
  outfile,
  bundle: true,
  platform: "node",
  format: "esm",
  target: ["node20"],
  legalComments: "none",
  logLevel: "warning",
  /* CJS dependencies (ws and friends) call require() for Node built-ins. An
     ESM entrypoint has no require, so give the bundle one. */
  banner: {
    js: [
      'import { createRequire as __abyssCreateRequire } from "node:module";',
      "const require = __abyssCreateRequire(import.meta.url);",
    ].join("\n"),
  },
  /* Optional native add-ons are required inside try/catch; bundling their
     .node binaries would break the deploy, so leave them to runtime lookup. */
  external: ["bufferutil", "utf-8-validate", "re2"],
});

if (result.errors.length) {
  console.error(result.errors);
  process.exit(1);
}

/* Fail the build here rather than on the deploy: the bundle must at least
   parse and import. */
const check = spawnSync(process.execPath, ["--check", outfile], { encoding: "utf8" });
if (check.status !== 0) {
  console.error(check.stderr);
  process.exit(1);
}

const source = await readFile(outfile, "utf8");
await writeFile(outfile, source);

console.log(`Built ${outfile} (${(source.length / 1048576).toFixed(2)} MiB).`);
