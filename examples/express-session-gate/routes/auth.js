/* Login and logout.
 *
 * These two routes sit above the session gate; every other route sits below it.
 */

import { Router } from "express";
import { config } from "../config.js";
import { isValidAccessKey, sessionToken } from "../lib/session-token.js";
import { sendErrorPage } from "../middleware/error-page.js";

export const authRouter = Router();

/* Cookie attributes shared by issuing, refreshing and clearing the session.
 *
 * httpOnly   -> JavaScript cannot read it, so an XSS bug cannot steal it.
 * sameSite   -> "strict" keeps the cookie off cross-site navigations, which
 *               removes CSRF against these routes.
 * secure     -> HTTPS only in production.
 * path "/"   -> sent to the whole app.
 * signed     -> cookie-parser HMACs the value with COOKIE_SECRET; the gate
 *               reads req.signedCookies, so this MUST be set when writing the
 *               cookie or the browser sends something the gate cannot verify.
 */
function cookiePolicy() {
  return {
    httpOnly: true,
    sameSite: "strict",
    secure: config.production,
    signed: true,
    path: "/"
  };
}

/* In-memory throttle: 10 wrong keys per IP per 15 minutes.
 *
 * Without this a short ACCESS_KEY could be brute-forced over HTTP. It is per
 * process on purpose - a single instance needs no shared store, and a blocked
 * caller still only ever sees the generic 404 below.
 */
const ATTEMPT_WINDOW_MS = 15 * 60 * 1000;
const MAX_ATTEMPTS = 10;
const attempts = new Map();

function isBlocked(ip) {
  const record = attempts.get(ip);
  if (!record) return false;
  if (Date.now() - record.first > ATTEMPT_WINDOW_MS) {
    attempts.delete(ip);
    return false;
  }
  return record.count >= MAX_ATTEMPTS;
}

function noteFailure(ip) {
  const record = attempts.get(ip);
  if (!record || Date.now() - record.first > ATTEMPT_WINDOW_MS) {
    attempts.set(ip, { first: Date.now(), count: 1 });
    return;
  }
  record.count += 1;
}

function login(req, res) {
  res.setHeader("Cache-Control", "no-store");
  const ip = req.ip || "unknown";

  /* A throttled caller gets the same 404 as an unauthenticated one, so the
   * existence of this route is not confirmed either way. */
  if (isBlocked(ip)) {
    return sendErrorPage(res, 404);
  }

  const fromQuery = typeof req.query.key === "string" ? req.query.key : "";
  const fromBody = req.body && typeof req.body.key === "string" ? req.body.key : "";
  const candidate = fromQuery || fromBody;

  if (!isValidAccessKey(candidate)) {
    noteFailure(ip);
    return sendErrorPage(res, 404);
  }

  attempts.delete(ip);
  res.cookie(config.cookieName, sessionToken(), {
    ...cookiePolicy(),
    maxAge: config.sessionTtlMs
  });

  /* Redirect so the key never stays in the address bar, history or referrer. */
  return res.redirect(302, "/");
}

/* GET supports /login?key=... ; POST keeps the key out of history entirely. */
authRouter.get("/login", login);
authRouter.post("/login", login);

/* Clearing must repeat the same attributes, otherwise the browser keeps the
 * original cookie. maxAge/expires are intentionally omitted here. */
authRouter.all("/logout", (req, res) => {
  res.clearCookie(config.cookieName, cookiePolicy());
  res.setHeader("Cache-Control", "no-store");
  /* Back to the unauthenticated state: /login without a valid key is a 404. */
  res.redirect(302, "/login");
});
