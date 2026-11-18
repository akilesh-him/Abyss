# TelemetrySync Portal & Encrypted Transport Gateway

An ultra-stealthy, browser-based web proxy application designed for deployment on Cloudflare Pages and Workers, paired with an encrypted WebSocket/Wisp transport backend and multi-upstream failover pool.

---

## 📁 Directory Structure

```text
stealth-proxy/
├── package.json
├── vite.config.js
├── README.md
├── public/
│   └── sw-cache.js          # Service Worker traffic interceptor & rewriter
├── src/
│   ├── index.html           # Benign documentation portal facade
│   ├── app-core.js          # Frontend bootstrap & panic cloak (Escape x2)
│   ├── url-codec.js         # XOR + URL-safe Base64 reversible path codec
│   ├── upstreams.js         # Modular upstream backup pool configuration
│   ├── transport-manager.js # Health checking, latency ranking & failover router
│   └── assets/
│       └── res-core.css     # Clean dashboard styling
└── worker/
    └── index.js             # Cloudflare Worker Wisp/WebSocket & API relay
```

---

## 🚀 Step-by-Step Deployment Instructions

### Step 1: Install Dependencies & Build Frontend
```bash
cd stealth-proxy
npm install
npm run build
```
This generates the optimized static build in the `dist/` directory with hashed asset filenames, minified identifiers, and stripped comments.

### Step 2: Configure Backup Upstreams
Open [upstreams.js](file:///C:/Users/haris/StudioProjects/Tardigrade-FR3/stealth-proxy/src/upstreams.js) and paste your existing backup proxy URLs (`wisp`, `bare`, or Cloudflare Worker relay URLs) into the `UPSTREAMS` array.

### Step 3: Deploy Frontend to Cloudflare Pages
1. Push your repository to GitHub or GitLab.
2. In the [Cloudflare Dashboard](https://dash.cloudflare.com/), navigate to **Workers & Pages** -> **Create application** -> **Pages** -> **Connect to Git**.
3. Select your repository and configure build settings:
   - **Framework preset:** `Vite`
   - **Build command:** `npm run build`
   - **Build output directory:** `dist`
4. Click **Save and Deploy**.

### Step 4: Deploy Worker Backend to Cloudflare Workers
1. Install Wrangler CLI (if not already installed):
   ```bash
   npm install -g wrangler
   ```
2. Authenticate with Cloudflare:
   ```bash
   wrangler login
   ```
3. Deploy the backend worker script:
   ```bash
   wrangler deploy worker/index.js --name telemetry-sync-backend
   ```
4. Map your custom domain or worker route to handle `/ws/sync` and `/api/v1/stream`.

---

## 🛡️ Key Security & Stealth Features
- **Zero-Signature Assets:** Benign nomenclature (`telemetry-sync`, `res-core.css`, `sw-cache.js`) prevents DPI or keyword filtering.
- **Service Worker Interception:** Transparently rewrites subresources (`href`, `src`) using XOR-obfuscated path segments (`/assets/v2/data/...`).
- **Failover Pool & WAF Retry:** Automatically detects slow nodes or anti-bot block codes (`403`, `429`, `503`) and silently routes traffic to backup upstreams.
- **Instant Panic Cloak:** Pressing **Escape** twice immediately transforms the UI into a Google Docs interface and wipes session storage/IndexedDB.
