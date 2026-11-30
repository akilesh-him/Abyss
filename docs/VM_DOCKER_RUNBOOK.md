# Remote Docker Engines on the 3 XCloud Linux VMs — Runbook

The app runs on your Windows workstation (or a central Linux host) and creates
every user container on the 3 remote XCloud Linux VMs over the Docker Engine
API. **No Docker daemon is needed locally.**

---

## 0. What the code speaks

`vm-docker.mjs` supports these endpoint schemes in `VM_DOCKER_HOSTS`:

| Scheme | Transport | Use |
|--------|-----------|-----|
| `https://host:2376` | **Mutual TLS** | **Recommended.** Works from Windows and Linux. |
| `tcp://host:2375` | Plaintext TCP | LAN / SSH-tunnelled only. Never expose publicly. |
| `ssh://user@host` | SSH tunnel | The app opens `ssh -N -L` itself (needs OpenSSH). |
| `unix:///var/run/docker.sock` | Local socket | Single-host development. |
| `npipe:////./pipe/docker_engine` | Windows named pipe | Local development on Windows. |

TLS material is read from `VM_DOCKER_TLS_DIR`: `ca.pem`, `cert.pem`, `key.pem`.

---

## 1. On EACH XCloud VM (repeat on all 3)

Run as root or with `sudo`. Replace `vm1` with `vm2` / `vm3`.

```bash
# --- 1. Install Docker Engine ------------------------------------------------
curl -fsSL https://docker.com | sudo sh
sudo systemctl enable --now docker
sudo systemctl status docker --no-pager
docker --version
```

```bash
# --- 2. Create the CA that signs the server and client certificates ----------
sudo mkdir -p /etc/docker/certs
cd /etc/docker/certs

sudo openssl genrsa -out ca.key 4096
sudo openssl req -x509 -new -nodes -key ca.key -sha256 -days 3650 \
  -subj "/CN=tardigrade-docker-ca" -out ca.crt

# --- 3. Server certificate for THIS VM ---------------------------------------
# Include every address the app may use. XCloud VMs are commonly IPv6-only,
# so the literal IPv6 must be a SAN.
sudo openssl genrsa -out server.key 4096
sudo openssl req -new -key server.key \
  -subj "/CN=vm1" -out server.csr

cat > server.ext <<'EOF'
basicConstraints=CA:FALSE
keyUsage=digitalSignature,keyEncipherment
extendedKeyUsage=serverAuth
subjectAltName=DNS:vm1,DNS:vm1.example.net,IP:127.0.0.1
EOF

sudo openssl x509 -req -in server.csr -CA ca.crt -CAkey ca.key \
  -CAcreateserial -out server.crt -days 825 -sha256 -extfile server.ext
sudo rm -f server.csr server.ext
```

```bash
# --- 4. Client certificate for the APP HOST (keep this off the VM) -----------
# Run this once, on the machine that runs the app, not on the VM.
sudo mkdir -p ~/tardigrade-docker-tls && cd ~/tardigrade-docker-tls

# Copy ca.crt from the VM first, then:
openssl genrsa -out client.key 4096
openssl req -new -key client.key -subj "/CN=tardigrade-app" -out client.csr
openssl x509 -req -in client.csr -CA ca.crt -CAkey ca.key \
  -CAcreateserial -out client.crt -days 825 -sha256
rm -f client.csr

# Put the three files the app needs in one folder:
cp ca.crt client.crt client.key ~/tardigrade-docker-tls/
chmod 600 client.key
```

```bash
# --- 5. Configure dockerd for mutual TLS on 2376 ----------------------------
sudo mkdir -p /etc/systemd/system/docker.service.d
sudo tee /etc/systemd/system/docker.service.d/tls.conf >/dev/null <<'EOF'
[Service]
ExecStart=
ExecStart=/usr/bin/dockerd -H fd:// -H tcp://0.0.0.0:2376 -H tcp://[::]:2376 \
  --tlsverify \
  --tlscacert=/etc/docker/certs/ca.crt \
  --tlscert=/etc/docker/certs/server.crt \
  --tlskey=/etc/docker/certs/server.key
EOF

sudo systemctl daemon-reload
sudo systemctl restart docker
sudo ss -lntp | grep -E '2375|2376' || echo "2375 is NOT listening (good)"
```

> **Port 2375 is never opened.** Only `2376` (mutual TLS) is bound. Docker's
> plain HTTP API is not exposed at all.

```bash
# --- 6. Firewall: only the app host may reach 2376 --------------------------
APP_IP="203.0.113.10"        # <-- the public IP of your Windows/central host
APP_IPV6="2001:db8::10"       # <-- its IPv6, if it has one

sudo ufw default deny incoming
sudo ufw default allow outgoing
sudo ufw allow from "$APP_IP" to any port 2376 proto tcp
sudo ufw allow from "$APP_IPV6" to any port 2376 proto tcp
sudo ufw deny 2375            # belt and braces
sudo ufw reload
sudo ufw status numbered

# Belt and braces at the raw filter level too (UFW is IPv4-only by default):
sudo ip6tables -A INPUT -p tcp --dport 2375 -j DROP
sudo ip6tables -A INPUT -p tcp --dport 2376 -s "$APP_IPV6" -j ACCEPT
sudo ip6tables -A INPUT -p tcp --dport 2376 -j DROP
```

```bash
# --- 7. Confirm the engine answers over TLS from the app host ----------------
# Run from the APP HOST, with the three client files present:
curl --cacert ca.crt --cert client.crt --key client.key https://vm1:2376/_ping
# expected: OK
```

```bash
# --- 8. Daemon hardening (optional but recommended) --------------------------
sudo tee /etc/docker/daemon.json >/dev/null <<'EOF'
{
  "log-driver": "json-file",
  "log-opts": { "max-size": "10m", "max-file": "3" },
  "live-restore": true,
  "no-new-privileges": true,
  "userland-proxy": false
}
EOF
sudo systemctl restart docker
```

---

## 2. On the APP HOST (your Windows machine)

```powershell
# --- 1. Fetch the CA certificate from each VM ------------------------------
scp user@vm1:/etc/docker/certs/ca.crt .\data\docker-tls\ca.crt
# (the CA is the same on all three VMs - one copy is enough)

# --- 2. Put the client certificate in place ---------------------------------
scp user@vm1:/tmp/client.crt .\data\docker-tls\cert.pem
scp user@vm1:/tmp/client.key .\data\docker-tls\key.pem

# --- 3. Configure the endpoints ---------------------------------------------
$env:VM_DOCKER_HOSTS = "https://vm1.example.net:2376,https://vm2.example.net:2376,https://vm3.example.net:2376"
$env:VM_DOCKER_TLS_DIR = "$PWD\data\docker-tls"
$env:VM_DOCKER_CAPACITY = "14"
$env:VM_DOCKER_MEMORY = "768m"
$env:VM_DOCKER_NANO_CPUS = "1000000000"
$env:VM_DOCKER_PIDS_LIMIT = "256"
$env:VM_DOCKER_IMAGE = "debian:bookworm-slim"
# Leave empty for one dedicated Docker volume per user.
$env:VM_DOCKER_USER_ROOT = ""
```

Persist these in `.env` (it is gitignored) so `node src/server.mjs` picks them up.

---

## 3. Start and verify locally (PowerShell)

```powershell
# --- 1. Verify the three engines before starting the app --------------------
node --env-file=.env tools\verify-docker-hosts.mjs
# expected:
#   Per-VM capacity: 14 containers
#   ✔ docker-1 (tls)  0/14 containers (0%) in 42ms
#   ✔ docker-2 (tls)  0/14 containers (0%) in 39ms
#   ✔ docker-3 (tls)  0/14 containers (0%) in 41ms
#   3/3 engine(s) reachable.

# --- 2. Raw API check for one engine ---------------------------------------
curl.exe --cacert data\docker-tls\ca.pem `
         --cert   data\docker-tls\cert.pem `
         --key    data\docker-tls\key.pem `
         https://vm1.example.net:2376/_ping
# expected: OK

# --- 3. Confirm 2375 is NOT exposed ---------------------------------------
curl.exe --max-time 5 http://vm1.example.net:2375/_ping
# expected: connection refused / timeout  (this must fail)

# --- 4. Start the app ------------------------------------------------------
node --env-file=.env src/server.mjs
# expected: Tardigrade preview: http://localhost:5186
```

### Verify a user container was created with the right limits

```powershell
# After signing in on the site and opening the cloud desktop:
curl.exe --cacert data\docker-tls\ca.pem `
         --cert   data\docker-tls\cert.pem `
         --key    data\docker-tls\key.pem `
         "https://vm1.example.net:2376/v1.43/containers/json?all=1&filters=%7B%22label%22%3A%5B%22tardigrade.managed%3Dtrue%22%5D%7D"
```

The JSON for each container must show:

```json
{
  "HostConfig": {
    "Privileged": false,
    "CapDrop": ["ALL"],
    "SecurityOpt": ["no-new-privileges:true"],
    "ReadonlyRootfs": true,
    "Memory": 805306368,
    "MemorySwap": 805306368,
    "NanoCpus": 1000000000,
    "PidsLimit": 256,
    "Binds": [],
    "Mounts": [{ "Type": "volume", "Name": "tardigrade-user-<user>-<id>", "Destination": "/home/tardigrade" }]
  },
  "Labels": { "tardigrade.managed": "true", "tardigrade.owner": "<user>" }
}
```

---

## 4. Capacity maths for 40 users

| Setting | Value | Why |
|---------|-------|-----|
| `VM_DOCKER_CAPACITY` | `14` | 14 users × 3 VMs = 42 slots for 40 users. |
| `VM_DOCKER_MEMORY` | `768m` | 14 × 768 MiB ≈ 10.5 GiB worst case on one VM. |
| `VM_DOCKER_NANO_CPUS` | `1000000000` | 14 × 1 CPU = 14 vCPU worst case on one VM. |
| `VM_DOCKER_PIDS_LIMIT` | `256` | Stops fork bombs from eating the host PID table. |
| `VM_DOCKER_MEMORY_SWAP` | `= memory` | Swap cannot be used to exceed the cap. |

**Rule:** the sum of the caps must stay under the XCloud VM's own memory and
CPU. If a VM has 8 GB RAM, use `VM_DOCKER_MEMORY=512m` so 14 × 512 MiB ≈ 7 GiB
leaves headroom for the host.

The scheduler places each new container on the engine with the **fewest**
managed containers, ties break randomly, and an engine that is at capacity or
unreachable is skipped — so one dead VM degrades the service instead of
breaking it.

---

## 5. SSH transport (alternative to TLS)

If you cannot open 2376, tunnel it instead — port 2375 then only listens on
loopback on the VM:

```bash
# ON THE VM - bind Docker to loopback only
sudo tee /etc/systemd/system/docker.service.d/tls.conf >/dev/null <<'EOF'
[Service]
ExecStart=
ExecStart=/usr/bin/dockerd -H fd:// -H tcp://127.0.0.1:2375
EOF
sudo systemctl daemon-reload && sudo systemctl restart docker
```

```powershell
# ON THE APP HOST - point the app at the tunnel
$env:VM_DOCKER_HOSTS = "ssh://tardigrade@vm1.example.net:22,ssh://tardigrade@vm2.example.net:22,ssh://tardigrade@vm3.example.net:22"
$env:VM_DOCKER_SSH_KEY = "$PWD\data\docker-tls\id_ed25519"
```

The app then runs `ssh -N -L 127.0.0.1:<port>:127.0.0.1:2375` per VM. Nothing
is exposed to the internet at all.

---

## 6. Troubleshooting

| Symptom | Cause | Fix |
|---------|-------|-----|
| `Invalid API Key. Please re-log.` | The XCloud **platform** key was revoked | Update `XCLOUD_API_KEYS` in `.env` and in the Render dashboard |
| `No Docker engine is available` | `VM_DOCKER_HOSTS` unset, or all engines unreachable | Run `tools/verify-docker-hosts.mjs` |
| `Docker GET /v1.43/_ping 401` | Mutual TLS rejected the client cert | Check `cert.pem`/`key.pem` match `ca.crt` |
| `connect ECONNREFUSED` on 2376 | dockerd not restarted with the TLS drop-in | `systemctl daemon-reload && systemctl restart docker` |
| Users land in `local-fs` workspaces | No engine was reachable, so the app fell back | Expected fallback — fix the engines |
| Containers pile up on a VM | Orphaned by a crashed session | The reaper removes them every 5 minutes automatically |
