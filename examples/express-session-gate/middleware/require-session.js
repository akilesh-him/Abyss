/* The gate.
 *
 * Mounted before express.static (and before every other private route), so an
 * unauthenticated request never reaches the file handler or a route module. It
 * answers 404 with the same generic page a missing file gets: status, body and
 * headers all match, which is what keeps private routes and assets unexposed.
 */

import { config } from "../config.js";
import { isValidSession } from "../lib/session-token.js";
import { sendErrorPage } from "./error-page.js";

export function requireSession(req, res, next) {
  /* The response depends on the cookie, so shared caches must not reuse it. */
  res.setHeader("Cache-Control", "no-store");
  res.setHeader("Vary", "Cookie");

  /* cookie-parser puts signed cookies here; a tampered signature arrives as
   * `false`, which isValidSession rejects along with a missing cookie. */
  const value = req.signedCookies ? req.signedCookies[config.cookieName] : undefined;

  if (isValidSession(value)) {
    return next();
  }

  return sendErrorPage(res, 404);
}
