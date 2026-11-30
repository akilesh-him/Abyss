/* Session token helpers.
 *
 * The cookie never contains ACCESS_KEY. It contains an HMAC of the key, so a
 * leaked cookie does not hand over the login secret, and rotating either the
 * key or COOKIE_SECRET invalidates every existing session.
 */

import { createHash, createHmac, timingSafeEqual } from "node:crypto";
import { config } from "../config.js";

/* The value written into the cookie. */
export function sessionToken() {
  return createHmac("sha256", config.cookieSecret)
    .update(config.accessKey)
    .digest("base64url");
}

/* Constant-time string comparison.
 *
 * Both sides are hashed first so the comparison always runs over 32 bytes: a
 * plain length check would leak the secret's length through timing.
 */
function safeEqual(a, b) {
  const left = createHash("sha256").update(String(a)).digest();
  const right = createHash("sha256").update(String(b)).digest();
  return timingSafeEqual(left, right);
}

/* Is this cookie value a session we issued? */
export function isValidSession(value) {
  if (typeof value !== "string" || value.length === 0) return false;
  return safeEqual(value, sessionToken());
}

/* Did the visitor present the right ACCESS_KEY? */
export function isValidAccessKey(candidate) {
  if (typeof candidate !== "string" || candidate.length === 0) return false;
  return safeEqual(candidate, config.accessKey);
}
