/* Static error pages.
 *
 * Both files are read once at boot, so a missing template fails immediately and
 * requests never touch the filesystem. The 404 page is deliberately generic: a
 * visitor without a session must not be able to tell a private route from a
 * genuinely missing one.
 */

import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));

const PAGES = new Map([
  [404, readFileSync(join(here, "..", "views", "404.html"), "utf8")],
  [500, readFileSync(join(here, "..", "views", "500.html"), "utf8")]
]);

export function sendErrorPage(res, status) {
  const body = PAGES.get(status) ?? PAGES.get(500);
  if (res.headersSent) {
    res.end();
    return;
  }
  res.status(status);
  res.setHeader("Content-Type", "text/html; charset=utf-8");
  res.setHeader("Content-Length", Buffer.byteLength(body));
  res.setHeader("Cache-Control", "no-store");
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.end(body);
}
