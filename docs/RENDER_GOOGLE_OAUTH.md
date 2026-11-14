# Google sign-in reverse proxy (Render)

This deploys Caddy + oauth2-proxy + the existing Tardigrade Node server in **one Render web service**. The Node app and oauth2-proxy bind only to loopback; Caddy is the sole public listener. This avoids exposing an unauthenticated upstream or depending on Render private-network routing.

All app pages, APIs, proxy assets, and Wisp WebSocket upgrades are behind Google sign-in. Only `/oauth2/*` and the minimal `/healthz` check bypass the login gate.

## 1. Google Cloud Console

Create an OAuth client with application type **Web application**.

For the domain currently configured in `render.yaml`, add:

- **Authorized JavaScript origin:** `https://slipstream-fr.duckdns.org`
- **Authorized redirect URI:** `https://slipstream-fr.duckdns.org/oauth2/callback`

The redirect URI must match exactly, including scheme and path. If you change `PUBLIC_DOMAIN`, update both Google entries and `PUBLIC_ORIGINS` to match the new hostname. Configure the OAuth consent screen and add test users if the app remains in Testing.

## 2. Render environment variables

The Blueprint declares the secret variables as unsynchronized values. In the Render dashboard, set:

- `CLIENT_ID`: Google OAuth client ID
- `CLIENT_SECRET`: Google OAuth client secret
- `COOKIE_SECRET`: output of `openssl rand -base64 32`

Keep the cookie secret stable between deploys. Do not put real credentials in GitHub, source files, or build arguments.

The current hostname is carried forward from the repository's existing `PUBLIC_ORIGINS` configuration: `slipstream-fr.duckdns.org`. Confirm that this hostname is attached to the Render service and resolves to it before enabling Google OAuth. If it is not, set `PUBLIC_DOMAIN` and `PUBLIC_ORIGINS` to the actual Render custom domain and use that exact host in Google Cloud Console.

## 3. Deploy

1. Merge this change into the branch Render deploys, or point the Render service at this branch for testing.
2. Confirm the service uses the repository-root `Dockerfile` (the Blueprint does this).
3. Add the three secrets above in Render.
4. Confirm the custom domain is attached to the `slipstream` web service and DNS is verified.
5. Deploy and wait for `/healthz` to pass.

Render terminates HTTPS at its edge and forwards HTTP to the container. Caddy therefore listens on Render's `PORT`; the proxy explicitly supplies the external `https` scheme to oauth2-proxy. Render provides managed TLS for attached custom domains.

## 4. Verification

Unauthenticated browser request should redirect to the Google sign-in flow:

```sh
curl -sSI https://slipstream-fr.duckdns.org/ | head
```

Expected: `302` with a `Location: /oauth2/sign_in...` (or an equivalent redirect to the Google flow).

OAuth callback route is served by oauth2-proxy:

```sh
curl -sSI https://slipstream-fr.duckdns.org/oauth2/callback | head
```

Expected: not a Node app 404. A direct callback without a valid OAuth state may return an OAuth error; that is normal.

The health endpoint is intentionally unauthenticated for Render's health checker:

```sh
curl -fsS https://slipstream-fr.duckdns.org/healthz
```

Expected: JSON with `{"status":"ok","service":"slipstream"}`.

Check that a forged identity header does not bypass sign-in:

```sh
curl -sSI -H 'X-Forwarded-User: attacker@example.com' \
  -H 'X-Forwarded-Email: attacker@example.com' \
  https://slipstream-fr.duckdns.org/
```

Expected: the same unauthenticated sign-in redirect, never app content.

After completing Google sign-in in a browser, inspect an authenticated app/API request in server-side logs if you add diagnostics. The backend receives identity only through Caddy's trusted `X-Forwarded-User` and `X-Forwarded-Email` headers. Do not trust those headers if the Node service is ever exposed directly; keep it loopback-only.

## Security notes

- This configuration allows any Google account (`--email-domain=*`). Restrict access by replacing the wildcard with your intended email domain(s), or by adding an explicit email allowlist before production use.
- Cookies are Secure, HttpOnly, SameSite=Lax, host-only, and use the `__Host-` prefix.
- The public client cannot choose the identity headers: Caddy removes inbound copies and writes values returned by oauth2-proxy only after successful authentication.
- `/healthz` reveals only service health and is public by design.
- Google sign-in protects access to this site; it does not turn third-party Google OAuth popups inside arbitrary proxied apps into supported first-party OAuth flows.
