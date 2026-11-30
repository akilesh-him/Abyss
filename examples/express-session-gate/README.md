# Express session gate

Shared-key session protection for an Express app. Every request needs a signed,
`HttpOnly`, `SameSite=Strict` cookie; anything else gets a plain **404** page,
whether it asked for a private route or a static asset.

```bash
npm install            # express, cookie-parser, dotenv
cp .env.example .env   # set ACCESS_KEY and COOKIE_SECRET
npm start
```

Open `http://localhost:3000/login?key=<ACCESS_KEY>` — you are redirected to `/`.
`/logout` clears the cookie and returns you to the unauthenticated state.

## Files

| File | Role |
| --- | --- |
| `server.js` | app wiring; the gate is the middleware mounted right before `express.static` |
| `config.js` | loads `.env` via `dotenv`, validates and freezes the secrets (fails at boot) |
| `lib/session-token.js` | HMAC session token, constant-time comparisons |
| `middleware/require-session.js` | the authorization gate: invalid/missing cookie → 404 |
| `middleware/error-page.js` | reads `views/404.html` + `views/500.html` once and sends them with that status |
| `routes/auth.js` | `GET/POST /login`, `ALL /logout`, per-IP attempt throttle |
| `views/` | the static error pages |
| `public/` | the protected static root |

## Dependencies

```
express          ^4.22.3
cookie-parser    ^1.4.7
dotenv           ^17.4.2
```

No session store is required because the cookie is self-contained (an HMAC of
`ACCESS_KEY`, not the key itself). Add `express-rate-limit` if you want the login
throttle shared across instances.

## Order matters

`cookieParser` → `/login` `/logout` → **requireSession** → `express.static` →
404 handler → error handler. Moving the gate after `express.static` exposes every
file in `public/`, which is exactly what this is meant to prevent.

## Limits

- A shared key is not per-user authentication: everyone with the key is you, and
  there is no way to revoke one person's access short of changing the key.
- 404 hiding reduces casual discovery, not determined enumeration. It does not
  protect secrets by itself.
- Sessions are stateless; rotating `COOKIE_SECRET` (or `ACCESS_KEY`) signs
  everyone out.
- `secure` is only set when `NODE_ENV=production`; terminate TLS in front of the
  app and set `TRUST_PROXY` so `req.ip` is the real client.
