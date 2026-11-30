#!/usr/bin/env bash
set -Eeuo pipefail

: "${CLIENT_ID:?Set CLIENT_ID in the Render environment}"
: "${CLIENT_SECRET:?Set CLIENT_SECRET in the Render environment}"
: "${COOKIE_SECRET:?Set COOKIE_SECRET in the Render environment}"
: "${PUBLIC_DOMAIN:?Set PUBLIC_DOMAIN without https://, for example slipstream-fr.duckdns.org}"

if [[ "$PUBLIC_DOMAIN" == *"/"* || "$PUBLIC_DOMAIN" == *"://"* || "$PUBLIC_DOMAIN" == *" "* ]]; then
  echo "PUBLIC_DOMAIN must be a hostname only, without a scheme, path, or spaces." >&2
  exit 1
fi

export OAUTH2_PROXY_CLIENT_ID="$CLIENT_ID"
export OAUTH2_PROXY_CLIENT_SECRET="$CLIENT_SECRET"
export OAUTH2_PROXY_COOKIE_SECRET="$COOKIE_SECRET"
export OAUTH2_PROXY_REDIRECT_URL="https://${PUBLIC_DOMAIN}/oauth2/callback"

# The app is deliberately loopback-only. Caddy is the only public listener.
PORT="${NODE_PORT:-8080}" HOST=127.0.0.1 node /app/src/server.mjs &
APP_PID=$!

oauth2-proxy \
  --provider=google \
  --http-address=127.0.0.1:4180 \
  --upstream=static://202 \
  --email-domain="*" \
  --redirect-url="$OAUTH2_PROXY_REDIRECT_URL" \
  --reverse-proxy=true \
  --trusted-proxy-ip=127.0.0.1/32 \
  --scope="openid email profile" \
  --code-challenge-method=S256 \
  --skip-provider-button=true \
  --set-xauthrequest=true \
  --cookie-name=__Host-tardigrade-auth \
  --cookie-path=/ \
  --cookie-secure=true \
  --cookie-httponly=true \
  --cookie-samesite=lax \
  --cookie-expire=8h &
OAUTH_PID=$!

caddy run --config /etc/caddy/Caddyfile --adapter caddyfile &
CADDY_PID=$!

shutdown() {
  kill "$APP_PID" "$OAUTH_PID" "$CADDY_PID" 2>/dev/null || true
}
trap shutdown EXIT INT TERM

set +e
wait -n "$APP_PID" "$OAUTH_PID" "$CADDY_PID"
STATUS=$?
set -e
exit "$STATUS"
