#!/usr/bin/env bash
# Installs the Tardigrade per-user sandbox agent on an XCloud Linux VM.
#
#   curl -fsSL <base>/vm-agent/bootstrap.sh | bash -s -- <token> <base-url>
#
# Docker is deliberately NOT used: these VMs are unprivileged containers whose
# cgroup v2 hierarchy cannot be delegated, so the Docker daemon starts but no
# container can ever be created. The agent uses bubblewrap instead, which is
# already installed and works with user namespaces.
set -euo pipefail

TOKEN="${1:-}"
BASE="${2:-}"
AGENT_DIR=/opt/tardigrade-agent
AGENT_PORT=8085

# The agent manages Unix accounts and the nginx configuration, so it needs
# root. When this script is run as a file, re-run it through sudo.
if [ "$(id -u)" != "0" ]; then
  if [ -f "${BASH_SOURCE[0]:-$0}" ] && command -v sudo >/dev/null 2>&1; then
    exec sudo -E bash "${BASH_SOURCE[0]:-$0}" "$@"
  fi
  echo "bootstrap: this script must run as root (sudo)" >&2
  exit 1
fi

if [ -z "$TOKEN" ]; then
  echo "usage: bootstrap.sh <agent-token> [base-url]" >&2
  exit 1
fi
if [ -z "$BASE" ]; then
  echo "bootstrap: a base url is required to fetch the agent files" >&2
  exit 1
fi

log() { echo "[bootstrap] $*"; }

log "checking prerequisites"
command -v python3 >/dev/null || { echo "python3 is required" >&2; exit 1; }
command -v bwrap   >/dev/null || { echo "bubblewrap (bwrap) is required" >&2; exit 1; }
command -v nginx  >/dev/null || { echo "nginx is required" >&2; exit 1; }

log "installing the agent into $AGENT_DIR"
mkdir -p "$AGENT_DIR"
curl -fsSL "$BASE/vm-agent/tardigrade-agent.py" -o "$AGENT_DIR/tardigrade-agent.py"
chmod 0755 "$AGENT_DIR/tardigrade-agent.py"

printf '%s' "$TOKEN" > "$AGENT_DIR/token"
chmod 0600 "$AGENT_DIR/token"

log "installing the per-user storage root"
mkdir -p /data/users
chmod 0711 /data/users

log "installing the nginx locations"
cp /etc/nginx/nginx.conf /etc/nginx/nginx.conf.tardigrade-backup 2>/dev/null || true
cat > /etc/nginx/conf.d/tardigrade-agent-map.conf <<'MAPEOF'
map $http_upgrade $tardigrade_connection_upgrade {
    default upgrade;
    ''      close;
}
MAPEOF

# The location block has to live inside the server block that the platform
# relays to, so it is inserted with a brace aware patch.
python3 - <<'PYEOF'
import re, sys

CONF = "/etc/nginx/nginx.conf"
LOCATION = "/etc/nginx/tardigrade-agent-location.conf"

with open(CONF, "r", encoding="utf-8") as handle:
    text = handle.read()

if "tardigrade-agent-location.conf" in text:
    print("[bootstrap] nginx location already installed")
    sys.exit(0)

# Locate the server block that listens on the port the platform relays to.
match = re.search(r"server\s*\{", text)
if not match:
    sys.exit("could not find a server block in " + CONF)

depth = 0
end = None
for index in range(match.start(), len(text)):
    char = text[index]
    if char == "{":
        depth += 1
    elif char == "}":
        depth -= 1
        if depth == 0:
            end = index
            break
if end is None:
    sys.exit("could not find the end of the server block")

text = text[:end] + "    include /etc/nginx/tardigrade-agent-location.conf;\n" + text[end:]
with open(CONF, "w", encoding="utf-8") as handle:
    handle.write(text)
print("[bootstrap] nginx location inserted")
PYEOF

cat > /etc/nginx/tardigrade-agent-location.conf <<'LOCEOF'
location /agent/ {
    proxy_pass http://127.0.0.1:8085/;
    proxy_http_version 1.1;
    proxy_set_header Upgrade $http_upgrade;
    proxy_set_header Connection $tardigrade_connection_upgrade;
    proxy_set_header Host $host;
    proxy_set_header X-Real-IP $remote_addr;
    proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
    proxy_set_header X-Forwarded-Proto $scheme;
    proxy_set_header X-Tardigrade-Token $http_x_tardigrade_token;
    proxy_read_timeout 3600s;
    proxy_send_timeout 3600s;
    proxy_buffering off;
    proxy_request_buffering off;
    client_max_body_size 8m;
}
LOCEOF

log "registering the s6 service so the agent starts with the VM"
mkdir -p /etc/s6-overlay/s6-rc.d/svc-tardigrade
cp "$AGENT_DIR/../tardigrade-agent/svc-tardigrade-run" /etc/s6-overlay/s6-rc.d/svc-tardigrade/run 2>/dev/null \
  || cat > /etc/s6-overlay/s6-rc.d/svc-tardigrade/run <<'RUNEOF'
#!/usr/bin/with-contenv bash
export AGENT_HOST=127.0.0.1
export AGENT_PORT=8085
export AGENT_USERS_ROOT=/data/users
export AGENT_TOKEN="${TARDIGRADE_AGENT_TOKEN:-}"
exec /usr/bin/python3 /opt/tardigrade-agent/tardigrade-agent.py
RUNEOF
chmod 0755 /etc/s6-overlay/s6-rc.d/svc-tardigrade/run
printf 'longrun\n' > /etc/s6-overlay/s6-rc.d/svc-tardigrade/type
mkdir -p /etc/s6-overlay/s6-rc.d/user/contents.d
touch /etc/s6-overlay/s6-rc.d/user/contents.d/svc-tardigrade

log "starting the agent now (it will also auto-start with the VM)"
mkdir -p /etc/tardigrade-agent
printf '%s' "$TOKEN" > /etc/tardigrade-agent/token
chmod 0600 /etc/tardigrade-agent/token

if [ -x /etc/s6-overlay/s6-rc.d/svc-tardigrade/run ]; then
  TARDIGRADE_AGENT_TOKEN="$TOKEN" setsid /etc/s6-overlay/s6-rc.d/svc-tardigrade/run >/var/log/tardigrade-agent.log 2>&1 &
fi

sleep 2

log "reloading nginx"
nginx -t
nginx -s reload 2>/dev/null || pkill -HUP nginx

sleep 2
log "health check"
curl -fsS -m 10 -H "X-Tardigrade-Token: $TOKEN" http://127.0.0.1:8085/health && echo
log "done"
