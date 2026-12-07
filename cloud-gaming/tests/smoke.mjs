import { spawn } from "node:child_process";
import fs from "node:fs/promises";
import net from "node:net";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright";
import * as phase2 from "./phases/phase2.mjs";
import * as phase3 from "./phases/phase3.mjs";
import * as phase4 from "./phases/phase4.mjs";
import * as phase5 from "./phases/phase5.mjs";
import * as phase6 from "./phases/phase6.mjs";
import * as phase7 from "./phases/phase7.mjs";

const here = path.dirname(fileURLToPath(import.meta.url));
const appRoot = path.resolve(here, "..");
const reportPath = path.join(appRoot, "TEST_REPORT.md");
const SAMPLE_URL = "https://example.com/";

const results = [];
let currentPhase = "Phase 1";
let failure = null;
let serverLog = "";
let server = null;
let browser = null;
let baseUrl = "";
let page = null;

function record(name, ok, detail = "") {
  results.push({ name, ok, detail: String(detail), phase: currentPhase });
  const icon = ok ? "PASS" : "FAIL";
  console.log(`${icon}  ${name}${detail ? ` — ${detail}` : ""}`);
}

function delay(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function getFreePort() {
  return new Promise((resolve, reject) => {
    const probe = net.createServer();
    probe.unref();
    probe.on("error", reject);
    probe.listen(0, "127.0.0.1", () => {
      const { port } = probe.address();
      probe.close(() => resolve(port));
    });
  });
}

async function waitForHealth(url, timeoutMs = 20000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    try {
      const response = await fetch(`${url}/healthz`);
      if (response.ok) {
        const body = await response.json();
        return body;
      }
    } catch {
      /* server not listening yet */
    }
    await delay(150);
  }
  throw new Error("The server did not answer /healthz in time.");
}

async function waitForExit(child, timeoutMs = 5000) {
  if (child.exitCode !== null) return true;
  return new Promise((resolve) => {
    const timer = setTimeout(() => resolve(false), timeoutMs);
    child.once("exit", () => {
      clearTimeout(timer);
      resolve(true);
    });
  });
}

async function writeReport() {
  const passed = results.filter((item) => item.ok).length;
  const failed = results.filter((item) => !item.ok).length;
  const ok = !failure && failed === 0;
  const phases = [...new Set(results.map((item) => item.phase))];
  const phaseRows = phases.map((phase) => {
    const items = results.filter((item) => item.phase === phase);
    const phaseFailed = items.filter((item) => !item.ok).length;
    return `| ${phase} | ${items.length} | ${items.length - phaseFailed} | ${phaseFailed} | ${phaseFailed === 0 ? "PASS" : "FAIL"} |`;
  });
  const sections = phases
    .map((phase) => {
      const details = results
        .filter((item) => item.phase === phase)
        .map(
          (item) =>
            `| ${item.name} | ${item.ok ? "PASS" : "FAIL"} | ${item.detail.replace(/\|/g, "\\|")} |`
        )
        .join("\n");
      return `### ${phase}\n\n| Check | Result | Detail |\n| --- | --- | --- |\n${details || "| (none) | FAIL | No checks ran. |"}`;
    })
    .join("\n\n");

  const report = `# Cloud Gaming Shell — Headless Verification

**Result: ${ok ? "PASS" : "FAIL"}**

- Date: ${new Date().toISOString()}
- Command: \`npm test\`
- Browser: headless Chromium (no GUI, no Firefox)
- Server: ${baseUrl || "not started"} (isolated port)
- Sample target: ${SAMPLE_URL}
- Checks: ${passed} passed, ${failed} failed

## Phase matrix

| Phase | Checks | Passed | Failed | Result |
| --- | --- | --- | --- | --- |
${phaseRows.join("\n")}

## Checks

${sections}

## Failure

${failure ? "```\n" + String(failure.stack || failure.message || failure) + "\n```" : "None."}

## Notes

- The suite is split into \`tests/phases/phase2.mjs\` … \`phase6.mjs\`; each gets a
  fresh browser context so storage and gamepad fakes cannot leak between
  phases. All phases share one isolated server.
- Gamepad UI and the controller tester are exercised by overriding
  \`navigator.getGamepads()\` with a fake standard pad in headless Chromium.
- **BareMux is not in this path.** Scramjet v2's \`Controller\` accepts an
  \`EpoxyTransport\` (a \`ProxyTransport\`) directly. \`bare-mux\` is the v1
  transport API; installing it here would be dead code. The test verifies the
  actual transport (Epoxy) and the Wisp v2 handshake instead.
- Wisp v2 is negotiated (\`wisp_v2: true\`). Wisp's UDP extension is advertised by
  the server, but browser WebRTC media never travels over Wisp.
- Cross-origin isolation is active on the shell; proxied documents do not
  inherit a COEP policy, so third-party embeds keep working.
- The sample page verifies the proxy pipeline only. It does not verify GeForce
  NOW playback, DRM, or Widevine.

## Start the shell

\`\`\`sh
cd cloud-gaming
npm install
npm start
# open http://localhost:3000
\`\`\`

For the headless suite (first run only, to install the browser):

\`\`\`sh
cd cloud-gaming
npm install
npx playwright install chromium
npm run test:smoke
\`\`\`

## Server log (tail)

\`\`\`
${serverLog.slice(-6000) || "(no server output)"}
\`\`\`
`;

  await fs.writeFile(reportPath, report, "utf8");
}

async function run() {
  const port = await getFreePort();
  baseUrl = `http://127.0.0.1:${port}`;

  server = spawn(process.execPath, ["server.js"], {
    cwd: appRoot,
    env: { ...process.env, PORT: String(port), HOST: "127.0.0.1", NODE_ENV: "test" },
    stdio: ["ignore", "pipe", "pipe"],
  });
  server.stdout.on("data", (chunk) => (serverLog += chunk.toString()));
  server.stderr.on("data", (chunk) => (serverLog += chunk.toString()));

  const health = await waitForHealth(baseUrl);
  record("Server starts on an isolated port and answers /healthz", health.ok === true, baseUrl);

  const shellResponseHead = await fetch(`${baseUrl}/`);
  const isolationOk =
    shellResponseHead.headers.get("cross-origin-opener-policy") === "same-origin" &&
    shellResponseHead.headers.get("cross-origin-embedder-policy") === "credentialless";
  record(
    "COOP/COEP credentialless headers are served",
    isolationOk,
    `${shellResponseHead.headers.get("cross-origin-opener-policy")} / ${shellResponseHead.headers.get("cross-origin-embedder-policy")}`
  );

  const swHead = await fetch(`${baseUrl}/sw.js`, { method: "HEAD" });
  record(
    "Service-Worker-Allowed is served for /sw.js",
    swHead.headers.get("service-worker-allowed") === "/",
    swHead.headers.get("service-worker-allowed") || "missing"
  );

  browser = await chromium.launch({ headless: true });
  const context = await browser.newContext();
  page = await context.newPage();

  const pageErrors = [];
  const consoleErrors = [];
  const badShellResponses = [];
  const failedShellRequests = [];

  const isShellAsset = (url) => {
    try {
      const pathname = new URL(url).pathname;
      return (
        pathname === "/" ||
        pathname === "/index.html" ||
        pathname === "/app.js" ||
        pathname === "/sw.js" ||
        pathname.startsWith("/vendor/")
      );
    } catch {
      return false;
    }
  };

  page.on("pageerror", (error) => pageErrors.push(error.message));
  page.on("console", (message) => {
    if (message.type() === "error") consoleErrors.push(message.text());
  });
  page.on("response", (response) => {
    if (response.status() >= 400 && isShellAsset(response.url())) {
      badShellResponses.push(`${response.status()} ${response.url()}`);
    }
  });
  page.on("requestfailed", (request) => {
    if (isShellAsset(request.url())) {
      failedShellRequests.push(`${request.url()} :: ${request.failure()?.errorText}`);
    }
  });

  const shellResponse = await page.goto(`${baseUrl}/`, { waitUntil: "domcontentloaded" });
  record("Shell document loads", shellResponse?.status() === 200, `HTTP ${shellResponse?.status()}`);
  record("Shell title is set", (await page.title()) === "Cloud Gaming Browser", await page.title());

  await page.waitForFunction(() => navigator.serviceWorker.controller !== null, null, {
    timeout: 30000,
  });

  const swInfo = await page.evaluate(async () => {
    const registration = await navigator.serviceWorker.getRegistration("/");
    return {
      controller: navigator.serviceWorker.controller?.scriptURL ?? null,
      active: registration?.active?.scriptURL ?? null,
      state: registration?.active?.state ?? null,
    };
  });
  record(
    "Service worker is registered at /sw.js and controls the page",
    swInfo.controller?.endsWith("/sw.js") && swInfo.active?.endsWith("/sw.js"),
    JSON.stringify(swInfo)
  );

  await page.waitForFunction(
    () => document.querySelector("#conn-pill")?.dataset.state === "ready",
    null,
    { timeout: 45000 }
  );
  record(
    "Connection pill reaches Ready",
    true,
    (await page.textContent("#conn-pill"))?.replace(/\s+/g, " ").trim()
  );

  const engineState = await page.evaluate(() => ({
    scramjet: Boolean(window.$scramjet),
    controller: Boolean(window.$scramjetController?.Controller),
    transport: document.body.dataset.transport,
    proxy: document.body.dataset.proxy,
  }));
  record(
    "Scramjet v2 bundle and controller loaded with the Epoxy transport",
    engineState.scramjet && engineState.controller && engineState.transport === "epoxy",
    JSON.stringify(engineState)
  );

  await page.waitForFunction(
    () => /\d+\s*ms/.test(document.querySelector("#wisp-ping")?.textContent ?? ""),
    null,
    { timeout: 20000 }
  );
  record("Live Wisp handshake latency is shown", true, await page.textContent("#wisp-ping"));

  const gamepadIndicator = await page.textContent("#gamepad-indicator");
  record("Gamepad indicator is present", typeof gamepadIndicator === "string", gamepadIndicator?.trim());

  await page.click("#settings-open");
  const dialogOpen = await page.evaluate(() => document.querySelector("#settings-dialog")?.open);
  await page.click("#settings-save");
  record("Settings dialog opens and saves", dialogOpen === true, "Wisp + panic settings persisted");

  const storage = await page.evaluate(() => ({
    settings: localStorage.getItem("cloud-gaming-shell:settings"),
    recent: localStorage.getItem("cloud-gaming-shell:recent"),
    keys: Object.keys(localStorage),
  }));
  record(
    "Shell storage keys are prefixed and the settings payload is written",
    typeof storage.settings === "string" && storage.keys.every((key) => key.startsWith("cloud-gaming-shell:")),
    JSON.stringify({ keys: storage.keys })
  );

  const nav = await page.evaluate(() => ({
    back: Boolean(document.querySelector("#back")),
    forward: Boolean(document.querySelector("#forward")),
    reload: Boolean(document.querySelector("#reload")),
    wisp: Boolean(document.querySelector("#wisp-select")),
  }));
  record(
    "Back, forward, reload and Wisp switcher controls exist",
    nav.back && nav.forward && nav.reload && nav.wisp,
    JSON.stringify(nav)
  );

  const frameNavigated = page.waitForEvent("framenavigated", {
    predicate: (candidate) => candidate.url().includes("/scramjet/"),
    timeout: 60000,
  });
  await page.fill("#url-input", SAMPLE_URL);
  await page.click("#launch");
  const proxiedFrame = await frameNavigated;
  await proxiedFrame.waitForLoadState("domcontentloaded", { timeout: 60000 });

  const bodyText = await proxiedFrame.locator("body").innerText({ timeout: 60000 });
  record(
    "Sample URL renders inside the proxied frame",
    /example domain|documentation examples/i.test(bodyText),
    proxiedFrame.url()
  );

  const recent = await page.evaluate(() =>
    localStorage.getItem("cloud-gaming-shell:recent")
  );
  record(
    "Recent session is stored under the shell prefix",
    typeof recent === "string" && recent.includes("example.com"),
    recent
  );

  // Give the proxied document focus, then exercise the injected panic bridge.
  await proxiedFrame.locator("body").click({ position: { x: 40, y: 400 } });
  await page.keyboard.press("Backquote");
  await page.waitForFunction(() => document.querySelector("#decoy")?.hidden === false, null, {
    timeout: 5000,
  });
  const panickedTitle = await page.title();
  record(
    "Panic hotkey works while the proxied frame has focus",
    panickedTitle === "New Tab",
    panickedTitle
  );

  await page.keyboard.press("Escape");
  await page.waitForFunction(() => document.querySelector("#decoy")?.hidden === true, null, {
    timeout: 5000,
  });
  record("Escape restores the shell from panic mode", (await page.title()) === "Cloud Gaming Browser", await page.title());

  await page.keyboard.press("Escape");
  await page.keyboard.press("Escape");
  await page.waitForFunction(() => document.querySelector("#decoy")?.hidden === false, null, {
    timeout: 5000,
  });
  record("Double-tap Escape triggers panic mode", (await page.title()) === "New Tab", await page.title());
  await page.keyboard.press("Escape");
  await page.waitForFunction(() => document.querySelector("#decoy")?.hidden === true, null, {
    timeout: 5000,
  });

  const deadPort = await getFreePort();
  const deadWisp = `ws://127.0.0.1:${deadPort}/wisp/`;
  const liveWisp = `${baseUrl.replace(/^http/, "ws")}/wisp/`;
  const failoverContext = await browser.newContext();
  await failoverContext.addInitScript((settingsJson) => {
    if (location.pathname === "/" || location.pathname.endsWith("/index.html")) {
      localStorage.setItem("cloud-gaming-shell:settings", settingsJson);
    }
  }, JSON.stringify({ primaryWisp: deadWisp, fallbackWisps: [liveWisp], panicHotkey: "escape-tilde" }));

  const failoverPage = await failoverContext.newPage();
  await failoverPage.goto(`${baseUrl}/`, { waitUntil: "domcontentloaded" });
  await failoverPage.waitForFunction(
    () => document.querySelector("#conn-pill")?.dataset.state === "ready",
    null,
    { timeout: 45000 }
  );
  const selectedWisp = await failoverPage.$eval("#wisp-select", (element) => element.value);
  record(
    "Startup fails over from an unreachable primary to a fallback Wisp",
    selectedWisp === liveWisp,
    selectedWisp
  );
  await failoverContext.close();

  const modules = [
    ["Phase 2", phase2],
    ["Phase 3", phase3],
    ["Phase 4", phase4],
    ["Phase 5", phase5],
    ["Phase 6", phase6],
    ["Phase 7", phase7],
  ];

  for (const [phaseName, module] of modules) {
    currentPhase = phaseName;
    const phaseContext = await browser.newContext({ acceptDownloads: true });
    const openPhasePage = async () => {
      const phasePage = await phaseContext.newPage();
      phasePage.on("pageerror", (error) => pageErrors.push(`${phaseName}: ${error.message}`));
      phasePage.on("console", (message) => {
        if (message.type() === "error") consoleErrors.push(`${phaseName}: ${message.text()}`);
      });
      await phasePage.goto(`${baseUrl}/`, { waitUntil: "domcontentloaded" });
      await phasePage.waitForFunction(
        () => document.querySelector("#conn-pill")?.dataset.state === "ready",
        null,
        { timeout: 45000 }
      );
      return phasePage;
    };

    try {
      await module.run({
        browser,
        context: phaseContext,
        baseUrl,
        openPage: openPhasePage,
        record,
        delay,
        getFreePort,
      });
    } catch (error) {
      record(`${phaseName} module completed`, false, error.message || String(error));
    } finally {
      await phaseContext.close();
    }
  }

  currentPhase = "Integration";

  record(
    "No uncaught page errors",
    pageErrors.length === 0,
    pageErrors.join(" | ") || "none"
  );
  record(
    "No console errors",
    consoleErrors.length === 0,
    consoleErrors.join(" | ") || "none"
  );
  record(
    "No missing shell assets",
    badShellResponses.length === 0 && failedShellRequests.length === 0,
    [...badShellResponses, ...failedShellRequests].join(" | ") || "none"
  );
  record(
    "Wisp v2 handshake observed by the relay",
    serverLog.includes("wisp v2 connection"),
    "server log"
  );
}

try {
  await run();
} catch (error) {
  failure = error;
  console.error("SMOKE FAILURE:", error);
} finally {
  try {
    await browser?.close();
  } catch (error) {
    console.error("Browser close failed:", error.message);
  }

  if (server) {
    server.kill();
    const stopped = await waitForExit(server);
    record("Server shuts down cleanly", stopped, stopped ? "exit ok" : "forced timeout");
  }

  await writeReport();
  const failed = results.filter((item) => !item.ok).length;
  const passed = results.filter((item) => item.ok).length;
  console.log(`\n${!failure && failed === 0 ? "PASS" : "FAIL"} — ${passed} passed, ${failed} failed`);
  console.log(`Report: ${reportPath}`);
  if (failure || failed > 0) process.exitCode = 1;
}
