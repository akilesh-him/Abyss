import { defineConfig } from "playwright/test";

/* The e2e specs request http://localhost:5187 directly, so the run has to own
   that port. Without a webServer entry the suite silently reused whatever was
   already listening there (a stale dev server, or nothing at all). */
export default defineConfig({
  testDir: "tests/e2e",
  timeout: 60_000,
  reporter: "list",
  use: { headless: true },
  webServer: {
    command: "node src/server.mjs",
    url: "http://localhost:5187/index.html",
    env: { PORT: "5187" },
    reuseExistingServer: true,
    timeout: 60_000,
  },
});
