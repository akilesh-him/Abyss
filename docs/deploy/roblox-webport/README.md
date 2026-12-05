# Always-on Roblox webport

The in-browser game does not run inside the portal's web process. It runs in a
long-lived **webport** process that holds the engine, a Python/aioquic
WebTransport front, and UDP sockets to Roblox. It therefore needs a host that:

- runs a persistent Node process (not a static host or edge function),
- accepts **inbound TCP and UDP on the same port** (9989 by default),
- has ~1 GB free disk for the engine package.

Wasmer Edge, Surge, Vercel and static hosts cannot provide the UDP socket, so
the webport lives on a small VPS and the portal points at it with
`ROBLOX_WEBPORT_URL`.

## Usage

On a fresh Ubuntu 22.04/24.04 VPS with a public IPv4, from this repository:

```bash
sudo PORTAL_URL=https://your-site.example \
     WEBPORT_SECRET=<the site's WEBPORT_INTERNAL_SECRET> \
     WEBPORT_DOMAIN=rbx.example.com \
     LE_EMAIL=you@example.com \
     bash deploy/roblox-webport/install.sh
```

- `WEBPORT_DOMAIN` must already point (A record) at the VPS. With it, certbot
  issues a real certificate so visitors never see a TLS warning.
- Omit `WEBPORT_DOMAIN` to use the webport's self-signed localhost certificate.
  The page still works, but each visitor must accept the warning once.
- Omit `LE_EMAIL` to register the certificate without an email.

The script installs Node 22 and aioquic, checks out the pinned webport commit,
applies `webport.patch` (the portal ticket handoff and Host dispatch), downloads
the live engine, installs `roblox-webport.service`, and opens the ports in ufw.
Re-running it is safe: it re-checks out, re-applies the patch only if needed,
skips the engine files that already exist, and restarts the service.

Then set these on the portal deployment and redeploy it:

```
ROBLOX_WEBPORT_URL=https://rbx.example.com:9989
WEBPORT_INTERNAL_SECRET=<the same secret>
```

The portal must serve Node routes, because the cookie vault, ticket minting and
ticket redemption are `/api/roblox/*` handlers. `npm start` (Render web service,
Docker, or the same VPS) serves them directly. The single-file
`src/server-bundle.mjs` used by Wasmer Edge does too, as long as it is built
with `npm run build:server`; a purely static deploy (Surge, a bare Pages
upload) serves no API and the section reports that it is not set up. Deploy a
portal that runs the server before pointing `ROBLOX_WEBPORT_URL` at this host.

## Checks

```bash
systemctl status roblox-webport --no-pager
journalctl -u roblox-webport -n 100 --no-pager
curl -kI https://rbx.example.com:9989/        # 200
```

Open `https://rbx.example.com:9989/play?id=1818` directly to confirm the engine
page loads. The signed-in launch path is the portal's "Play in browser" button,
which mints a one-use ticket and redirects to
`https://rbx.example.com:9989/play?id=…&ticket=…`.

If the engine page loads but the game does not start, check that the provider
firewall allows **UDP** 9989 as well; TCP alone serves the page but not the
QUIC game transport.
