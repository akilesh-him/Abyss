# Tardigrade Full-Screen Cloud Desktop — Deployment Summary

## 1. Server-resource audit (xCloud VM)

I inspected your xCloud VM through the xCloud API (`XCLOUD_API_BASE=https://xcloud.inknetworks.site`).

| Item | Value |
|------|-------|
| VM name | `vm-free-53cbea54` |
| VM ID | `3fe03c1ca901d0abc96ccf05012b23d6971c4eaa408d00ceea4726e882577a49` |
| Connect code | `dJ8j3El6zdY` |
| Status | Running (started via API) |
| Console URL | `https://xcloud.inknetworks.site/vm/dJ8j3El6zdY/` |
| Tier | Free (`developer_id: free`) |
| GPU | Enabled |
| IPv6 | `2001:19f0:5c00:3d52:d0c:894:32e0:d4d5` |
| Session limit | 60 minutes |
| Auto-stop | 5 minutes of inactivity |
| VM limit (your dev account) | 2 max |

**Host load (shared xCloud host):** CPU 98%, Memory 75.2%, 7 VMs running — the host is critically loaded.

`lscpu`, `free -h`, `df -h`, and `docker -v` could NOT be run directly on the VM because shell access is blocked (see section 4).

## 2. Architecture decision

**Chosen: LOW-RESOURCE path** — a single, lightweight, sandboxed non-root desktop using **noVNC + websockify + XFCE**, bound to `127.0.0.1` only.

**Why not per-user Docker containers (`lscr.io/linuxserver/webtop`):**
- The xCloud host is at **98% CPU / 75.2% RAM** with 7 VMs already running. Spinning disposable desktop containers per visitor would collapse the host.
- Docker could not be confirmed as installed (no shell access), and Docker-in-container is not viable here anyway.
- Free tier gives you 1 VM with 60-min sessions — there is no capacity to host many concurrent desktop containers.

**Chosen stack:**
- **XFCE** (lightweight desktop) running as a restricted `vmguest` user (no `sudo`, no access to xCloud system files).
- **Xvnc** (`:1`, `127.0.0.1` only, `-nolisten tcp`) — serves the RFB/VNC stream.
- **websockify** on `127.0.0.1:6901` — bridges WebSockets (browser) → VNC. It never binds a public port.
- **Nginx** on `:443` HTTPS — terminates TLS and reverse-proxies `/desktop/` to `127.0.0.1:6901` with full WebSocket support. Visitors never touch the VNC port directly.

## 3. Files prepared (ready to deploy on the VM)

| File | Purpose |
|------|---------|
| `nginx-vm-desktop.conf` | Nginx reverse proxy: HTTP→HTTPS, WebSocket Upgrade headers, 86400s timeouts, proxy to `127.0.0.1:6901` only. |
| `vm-desktop.service` | systemd unit: runs XFCE + Xvnc + websockify as `vmguest`, `Restart=always`, CPU/RAM limits, auto-restart on reboot. |
| `vm-desktop.html` | Full-screen (`100vw` × `100vh`, `overflow: hidden`) noVNC client. Auto-connects (`autoconnect=true&resize=remote`) and resizes to the visitor's exact browser resolution. |
| `DEPLOY_VM_DESKTOP.md` | This document. |

### Key Nginx settings (keeps the stream from dropping / going black)
```
proxy_http_version 1.1;
proxy_set_header Upgrade $http_upgrade;
proxy_set_header Connection "upgrade";
proxy_read_timeout  86400s;
proxy_send_timeout  86400s;
proxy_buffering off;
```

### Lockdown
- VNC port `5901` and websockify `6901` are bound to `127.0.0.1` only — never exposed to the public internet.
- All external traffic goes through Nginx over HTTPS (port 443).
- The service runs as non-root `vmguest` with `NoNewPrivileges=true`, `ProtectSystem=full`, `RestrictSUIDSGID=true`.

## 4. ⛔ BLOCKER: VM shell access (must be resolved before deployment)

I could **not** obtain a shell on the VM, so I could not install nginx, Docker, XFCE, or websockify directly.

- SSH port 22 **is reachable** on the VM's IPv6, but it accepts **publickey authentication only**.
- The xCloud API has **no endpoint to inject an SSH key** (I audited every path in `openapi.json`: none for SSH keys, user-data, cloud-init, password, or remote exec).
- The VM **auto-stops after 5 minutes of inactivity** (`inactivity_minutes: 5`) and caps sessions at 60 minutes.

### What you need to do (one-time)
1. **Get shell access to the VM** — either:
   - Ask xCloud support to authorize your SSH public key on `vm-free-53cbea54` (the key I generated locally is at `C:\Users\haris\.ssh\xcloud_vm.pub`), or
   - Use the Selkies web console at `https://xcloud.inknetworks.site/vm/dJ8j3El6zdY/` to open a terminal in the VM and add your key to `~/.ssh/authorized_keys`.
2. **SSH in** (once your key is authorized):
   ```
   ssh -i ~/.ssh/xcloud_vm root@[2001:19f0:5c00:3d52:d0c:894:32e0:d4d5]
   # (IPv6 must be in brackets)
   ```
3. **Install the desktop stack** (example for Debian/Ubuntu):
   ```
   apt-get update
   apt-get install -y nginx xfce4 xfce4-goodies tigervnc-standalone-server websockify novnc
   adduser --disabled-password --gecos "" vmguest
   ```
4. **Deploy the configs**:
   - Copy `nginx-vm-desktop.conf` → `/etc/nginx/sites-available/vm-desktop`, symlink into `sites-enabled`, remove the default site, `nginx -t && systemctl reload nginx`.
   - Obtain a TLS cert (certbot) and update `ssl_certificate` / `ssl_certificate_key` in the nginx config.
   - Copy `vm-desktop.service` → `/etc/systemd/system/vm-desktop.service`, `systemctl daemon-reload`, `systemctl enable --now vm-desktop.service`.
   - Copy `vm-desktop.html` → `/var/www/vm-desktop/vm-desktop.html` (set `root` in nginx accordingly).
5. **Restart on reboot** is handled by `systemd` (`Restart=always` + `enable`).

## 5. How to manage / restart

```
systemctl status vm-desktop.service        # check desktop service
systemctl restart vm-desktop.service       # restart desktop (XFCE + VNC + websockify)
systemctl reload nginx                     # reload nginx config
systemctl enable vm-desktop.service nginx  # ensure both start on boot (enabled by default)
journalctl -u vm-desktop.service -f        # watch desktop logs
```

## 6. Visitor experience

Once deployed, visitors go to your site over HTTPS. Nginx serves `vm-desktop.html` (full-screen, no chrome). The noVNC client auto-connects via WebSocket to `wss://<your-domain>/desktop/websockets`, which Nginx proxies to `127.0.0.1:6901` → Xvnc `:1` → the XFCE desktop. The desktop resizes dynamically to the visitor's exact browser resolution (`resize=remote`).
