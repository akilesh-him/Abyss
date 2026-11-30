/* Express session gate.
 *
 * What this app does, in order for every request:
 *   1. parses cookies (signed) so the session can be read;
 *   2. lets /login and /logout through, because they cannot require a session;
 *   3. runs the authorization gate - no valid session means a 404;
 *   4. only then serves static files and any other private route.
 *
 * Install:  npm install express cookie-parser dotenv
 * Run:      cp .env.example .env  (fill it in)  then  node server.js
 *
 * Note: this hides private routes from casual request; it is not a substitute
 * for real authentication. The key is shared, not per-user, and anyone who has
 * it has the same access as you.
 */

import express from "express";
import cookieParser from "cookie-parser";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { config } from "./config.js";
import { authRouter } from "./routes/auth.js";
import { requireSession } from "./middleware/require-session.js";
import { sendErrorPage } from "./middleware/error-page.js";

const here = dirname(fileURLToPath(import.meta.url));

/**
 * Build the Express app without listening, so it can be mounted in a test
 * harness or behind another server.
 */
export function createApp() {
  const app = express();

  /* Do not advertise the framework. */
  app.disable("x-powered-by");

  /* Behind nginx/Cloudflare set TRUST_PROXY so req.ip and req.secure are real. */
  if (config.trustProxy) {
    app.set("trust proxy", config.trustProxy);
  }

  /* 1. Cookie parsing. The secret signs the session cookie with HMAC, so a
   *    hand-written cookie cannot impersonate a session. */
  app.use(cookieParser(config.cookieSecret));

  /* 2. form-urlencoded bodies for POST /login. Capped: nothing here needs more
   *    than a few bytes, and this runs before the gate. */
  app.use(express.urlencoded({ extended: false, limit: "8kb" }));

  /* 3. Authentication routes. Above the gate on purpose: /login has to be
   *    reachable without a session, and /logout must work even after the
   *    cookie expired. */
  app.use(authRouter);

  /* 4. THE GATE. Everything below this line requires a valid session. Placed
   *    before express.static, so no file is read for an unauthenticated
   *    request, and the reply is a plain 404 for routes and assets alike. */
  app.use(requireSession);

  /* 5. Protected static files. Now only reachable with a session. Dotfiles are
   *    refused outright, and directory listing is not enabled. */
  app.use(
    express.static(join(here, "public"), {
      index: "index.html",
      dotfiles: "ignore",
      redirect: false
    })
  );

  /* 6. Authenticated but unknown path: same generic 404 as everything else. */
  app.use((req, res) => sendErrorPage(res, 404));

  /* 7. Final safety net. Express needs all four arguments to treat this as an
   *    error handler. The stack trace goes to the server log, never the client. */
  // eslint-disable-next-line no-unused-vars
  app.use((error, req, res, next) => {
    console.error("[session-gate] unhandled error:", error);
    sendErrorPage(res, 500);
  });

  return app;
}

/* Start only when run directly (node server.js), not when imported. */
if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const app = createApp();
  app.listen(config.port, () => {
    console.log(`session gate listening on http://localhost:${config.port}`);
    console.log(
      config.production
        ? "NODE_ENV=production: the session cookie is Secure and needs HTTPS."
        : "NODE_ENV is not production: the session cookie is not marked Secure."
    );
  });
}
