/* Environment configuration.
 *
 * Everything secret comes from the environment; nothing is hardcoded and there
 * are no fallbacks, so a misconfigured deploy fails at boot instead of quietly
 * running with a guessable key.
 */

import dotenv from "dotenv";

dotenv.config({ quiet: true });

function required(name, value, minLength) {
  const text = typeof value === "string" ? value.trim() : "";
  if (!text) {
    throw new Error(
      `Missing ${name}. Copy .env.example to .env and set it, or export it in the environment.`
    );
  }
  if (text.length < minLength) {
    throw new Error(`${name} must be at least ${minLength} characters long.`);
  }
  return text;
}

const accessKey = required("ACCESS_KEY", process.env.ACCESS_KEY, 24);
const cookieSecret = required("COOKIE_SECRET", process.env.COOKIE_SECRET, 32);

if (accessKey === cookieSecret) {
  throw new Error("ACCESS_KEY and COOKIE_SECRET must be different values.");
}

const port = Number.parseInt(process.env.PORT ?? "3000", 10);
const trustProxy = Number.parseInt(process.env.TRUST_PROXY ?? "0", 10);

export const config = Object.freeze({
  /* Shared secret a visitor presents once, at /login. */
  accessKey,
  /* Signs the session cookie; rotating it invalidates every session. */
  cookieSecret,
  /* Session cookie name. */
  cookieName: "abyss_session",
  /* How long a session cookie stays valid: 8 hours. */
  sessionTtlMs: 8 * 60 * 60 * 1000,
  port: Number.isFinite(port) && port > 0 ? port : 3000,
  /* Set TRUST_PROXY=1 behind nginx/Cloudflare so req.ip is the client IP. */
  trustProxy: Number.isFinite(trustProxy) && trustProxy > 0 ? trustProxy : 0,
  production: process.env.NODE_ENV === "production"
});
