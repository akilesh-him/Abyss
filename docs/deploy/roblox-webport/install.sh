#!/usr/bin/env bash
# install.sh — install the Roblox webport as an always-on systemd service.
#
# Run on a fresh Ubuntu 22.04/24.04 server with a public IPv4:
#
#   sudo PORTAL_URL=https://your-site.example \
#        WEBPORT_SECRET=<same value as WEBPORT_INTERNAL_SECRET on the site> \
#        WEBPORT_DOMAIN=rbx.example.com LE_EMAIL=you@example.com \
#        bash deploy/roblox-webport/install.sh
#
# WEBPORT_DOMAIN + LE_EMAIL are optional. With them the page gets a real
# Let's Encrypt certificate (no browser warning); without them it falls back to
# the webport's self-signed localhost certificate, which every visitor has to
# click through once.
#
# The server must allow inbound TCP 9989 (page + API) and UDP 9989 (the game's
# WebTransport/QUIC socket), plus TCP 80 once if a certificate is requested.
set -euo pipefail

PORTAL_URL="${PORTAL_URL:?set PORTAL_URL to your site origin, e.g. https://example.com}"
WEBPORT_SECRET="${WEBPORT_SECRET:?set WEBPORT_SECRET to the portal WEBPORT_INTERNAL_SECRET}"
WEBPORT_DOMAIN="${WEBPORT_DOMAIN:-}"
LE_EMAIL="${LE_EMAIL:-}"
DIR="${WEBPORT_DIR:-/opt/roblox-webport}"
PORT=9989
REPO="https://github.com/Rubiks-Head/robloxWebport.git"
SHA="5006034f65a1162f60693345ec11e46d6e64b395"
HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"

if [ "$(id -u)" -ne 0 ]; then
  echo "run as root (sudo)" >&2
  exit 1
fi
if [ ! -f "$HERE/webport.patch" ]; then
  echo "webport.patch not found next to install.sh — run from the repo checkout" >&2
  exit 1
fi

export DEBIAN_FRONTEND=noninteractive
echo "[1/8] packages"
apt-get update -qq
apt-get install -y -qq git curl ca-certificates openssl python3 python3-venv ufw >/dev/null

if ! command -v node >/dev/null 2>&1 || [ "$(node -p 'process.versions.node.split(".")[0]')" -lt 20 ]; then
  echo "[1/8] installing Node.js 22"
  curl -fsSL https://deb.nodesource.com/setup_22.x | bash - >/dev/null
  apt-get install -y -qq nodejs >/dev/null
fi

echo "[2/8] checkout @ ${SHA:0:12}"
if [ ! -d "$DIR/.git" ]; then
  git clone -q "$REPO" "$DIR"
fi
git -C "$DIR" fetch -q --all
git -C "$DIR" checkout -q -f "$SHA"
if git -C "$DIR" apply --check "$HERE/webport.patch" 2>/dev/null; then
  git -C "$DIR" apply "$HERE/webport.patch"
elif git -C "$DIR" apply --reverse --check "$HERE/webport.patch" 2>/dev/null; then
  echo "      patch already applied"
else
  echo "patch does not apply to $SHA — upstream changed" >&2
  exit 1
fi

echo "[3/8] config"
if [ ! -f "$DIR/server/cnfg.json" ]; then
  cat > "$DIR/server/cnfg.json" <<'JSON'
{
  "port": 9989,
  "autoInjectServerSideAuth": true,
  "robloxAuthToken": "<.ROBLOSECURITY cookie value>",
  "joinMethod": "auto",
  "webUserAgent": "Roblox/Web Windows",
  "upstream": {
    "domain": "roblox.com",
    "cdn": "rbxcdn.com",
    "infra": "rbxinfra.com",
    "labs": "robloxlabs.com",
    "extra": ["rbxcdn.net"]
  },
  "warpProxies": [],
  "database": ""
}
JSON
fi

echo "[4/8] python/aioquic"
[ -d "$DIR/.venv" ] || python3 -m venv "$DIR/.venv"
"$DIR/.venv/bin/pip" install -q --upgrade pip aioquic

echo "[5/8] engine (this downloads ~200 MB and takes a few minutes)"
cd "$DIR"
RH_PORT=$PORT WT_PORT=$PORT \
PYTHON="$DIR/.venv/bin/python" \
PORTAL_URL="$PORTAL_URL" WEBPORT_INTERNAL_SECRET="$WEBPORT_SECRET" \
setsid node index.mjs >"/tmp/roblox-webport-install.log" 2>&1 &
BOOT_PID=$!
cleanup() { kill -- "-$BOOT_PID" 2>/dev/null || true; }
trap cleanup EXIT
for _ in $(seq 1 60); do
  curl -sk -o /dev/null "https://127.0.0.1:$PORT/" && break
  sleep 1
done
curl -sk -o /dev/null "https://127.0.0.1:$PORT/" || {
  echo "webport did not start — see /tmp/roblox-webport-install.log" >&2
  exit 1
}
node core/sync-staging.mjs
( cd core && node build.mjs )
cp "$HERE/fetch-live-glue.mjs" "$DIR/scripts/fetch-live-glue.mjs"
node scripts/fetch-live-glue.mjs
cleanup
trap - EXIT
sleep 1

echo "[6/8] tls"
if [ -n "$WEBPORT_DOMAIN" ]; then
  apt-get install -y -qq certbot >/dev/null
  if [ ! -d "/etc/letsencrypt/live/$WEBPORT_DOMAIN" ]; then
    CERTBOT=(certonly --standalone --non-interactive --agree-tos -d "$WEBPORT_DOMAIN")
    if [ -n "$LE_EMAIL" ]; then CERTBOT+=(--email "$LE_EMAIL"); else CERTBOT+=(--register-unsafely-without-email); fi
    if ! certbot "${CERTBOT[@]}"; then
      echo "      certificate request failed (is TCP 80 open?) — continuing with self-signed" >&2
    fi
  fi
  if [ -d "/etc/letsencrypt/live/$WEBPORT_DOMAIN" ]; then
    install -m 644 "/etc/letsencrypt/live/$WEBPORT_DOMAIN/fullchain.pem" "$DIR/server/cert.pem"
    install -m 640 "/etc/letsencrypt/live/$WEBPORT_DOMAIN/privkey.pem" "$DIR/server/key.pem"
    mkdir -p /etc/letsencrypt/renewal-hooks/deploy
    cat > /etc/letsencrypt/renewal-hooks/deploy/roblox-webport.sh <<HOOK
#!/bin/sh
install -m 644 /etc/letsencrypt/live/$WEBPORT_DOMAIN/fullchain.pem $DIR/server/cert.pem
install -m 640 /etc/letsencrypt/live/$WEBPORT_DOMAIN/privkey.pem $DIR/server/key.pem
chown rbxweb:rbxweb $DIR/server/cert.pem $DIR/server/key.pem
systemctl restart roblox-webport
HOOK
    chmod 755 /etc/letsencrypt/renewal-hooks/deploy/roblox-webport.sh
  fi
fi

echo "[7/8] service"
id -u rbxweb >/dev/null 2>&1 || useradd --system --home "$DIR" --shell /usr/sbin/nologin rbxweb
chown -R rbxweb:rbxweb "$DIR"
chmod 750 "$DIR"
cat > /etc/roblox-webport.env <<ENV
PORTAL_URL=$PORTAL_URL
WEBPORT_INTERNAL_SECRET=$WEBPORT_SECRET
RH_PORT=$PORT
WT_PORT=$PORT
PYTHON=$DIR/.venv/bin/python
ENV
chmod 600 /etc/roblox-webport.env
cat > /etc/systemd/system/roblox-webport.service <<UNIT
[Unit]
Description=Roblox webport (in-browser engine)
After=network-online.target
Wants=network-online.target

[Service]
Type=simple
User=rbxweb
Group=rbxweb
WorkingDirectory=$DIR
EnvironmentFile=/etc/roblox-webport.env
ExecStart=/usr/bin/node index.mjs
Restart=always
RestartSec=5
NoNewPrivileges=true
PrivateTmp=true
ProtectSystem=full
ReadWritePaths=$DIR

[Install]
WantedBy=multi-user.target
UNIT
systemctl daemon-reload
systemctl enable --now roblox-webport.service

echo "[8/8] firewall"
ufw allow 22/tcp >/dev/null 2>&1 || true
ufw allow 80/tcp >/dev/null 2>&1 || true
ufw allow $PORT/tcp >/dev/null 2>&1 || true
ufw allow $PORT/udp >/dev/null 2>&1 || true

IP="$(curl -4 -fsS --max-time 10 https://api.ipify.org || echo "<server-ip>")"
HOSTNAME_SHOWN="${WEBPORT_DOMAIN:-$IP}"
echo
echo "webport is running: https://$HOSTNAME_SHOWN:$PORT"
echo "check:             systemctl status roblox-webport --no-pager"
echo "logs:              journalctl -u roblox-webport -f"
echo
echo "Set these on the portal deployment, then redeploy it:"
echo "  ROBLOX_WEBPORT_URL=https://$HOSTNAME_SHOWN:$PORT"
echo "  WEBPORT_INTERNAL_SECRET=$WEBPORT_SECRET"
echo
echo "Make sure the provider firewall also allows TCP+UDP $PORT."
