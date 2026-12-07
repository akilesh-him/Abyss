/*
 * Does examples/local-webrtc-host/ actually work end to end?
 *
 * Starts the local host, starts the shell pointed at it via STREAM_OFFER_URL,
 * drives a synthetic capture in the host tab, then negotiates from a second tab
 * as the viewer. It asserts decoded frames arrive, that `generic-input` opens,
 * and that a keypress and a pointer move reach the host.
 *
 * Run: node examples/local-webrtc-host/verify.mjs
 */
import { spawn } from "node:child_process";
import net from "node:net";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright";

const here = path.dirname(fileURLToPath(import.meta.url));
const appRoot = path.resolve(here, "..", "..");

const checks = [];
function record(name, ok, detail = "") {
  checks.push({ name, ok });
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}${detail ? ` — ${detail}` : ""}`);
}

const getFreePort = () =>
  new Promise((resolve, reject) => {
    const probe = net.createServer();
    probe.on("error", reject);
    probe.listen(0, "127.0.0.1", () => {
      const { port } = probe.address();
      probe.close(() => resolve(port));
    });
  });

const waitFor = async (fn, timeoutMs, stepMs = 150) => {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    if (await fn()) return true;
    await new Promise((resolve) => setTimeout(resolve, stepMs));
  }
  return false;
};

function startProcess(command, args, options) {
  const child = spawn(command, args, { ...options, stdio: ["ignore", "pipe", "pipe"] });
  const log = { text: "" };
  child.stdout.on("data", (chunk) => (log.text += chunk));
  child.stderr.on("data", (chunk) => (log.text += chunk));
  return { child, log };
}

let browser = null;
let hostProc = null;
let shellProc = null;

try {
  const hostPort = await getFreePort();
  const hostOrigin = `http://127.0.0.1:${hostPort}`;
  const shellPort = await getFreePort();
  const shellOrigin = `http://127.0.0.1:${shellPort}`;

  hostProc = startProcess(process.execPath, ["server.mjs"], {
    cwd: here,
    env: { ...process.env, HOST_PORT: String(hostPort), HOST_BIND: "127.0.0.1" },
  });

  const hostUp = await waitFor(async () => {
    try {
      const response = await fetch(`${hostOrigin}/healthz`);
      return response.ok;
    } catch {
      return false;
    }
  }, 15000);
  record("Local host answers /healthz", hostUp, hostOrigin);
  if (!hostUp) throw new Error(`host did not start:\n${hostProc.log.text}`);

  /* --- the bridge's own contract, before any browser is involved --- */
  const noSdp = await fetch(`${hostOrigin}/offer`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ type: "offer" }),
  });
  record("POST /offer without an SDP is refused with 400", noSdp.status === 400, `HTTP ${noSdp.status}`);

  const wrongType = await fetch(`${hostOrigin}/offer`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ type: "answer", sdp: "v=0\r\n" }),
  });
  record("POST /offer rejects a non-offer type", wrongType.status === 400, `HTTP ${wrongType.status}`);

  const noHost = await fetch(`${hostOrigin}/offer`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ type: "offer", sdp: "v=0\r\n" }),
  });
  const noHostBody = await noHost.json().catch(() => ({}));
  record(
    "POST /offer with no host page connected answers 503 and explains why",
    noHost.status === 503 && /host page is connected|Open the host page/i.test(noHostBody.error || ""),
    `HTTP ${noHost.status}: ${(noHostBody.error || "").slice(0, 80)}`
  );

  shellProc = startProcess(process.execPath, ["server.js"], {
    cwd: appRoot,
    env: {
      ...process.env,
      PORT: String(shellPort),
      HOST: "127.0.0.1",
      NODE_ENV: "test",
      STREAM_OFFER_URL: `${hostOrigin}/offer`,
      STREAM_OFFER_TOKEN: "",
    },
  });

  const shellUp = await waitFor(async () => {
    try {
      return (await fetch(`${shellOrigin}/healthz`)).ok;
    } catch {
      return false;
    }
  }, 20000);
  record("Shell answers /healthz with the host as STREAM_OFFER_URL", shellUp, shellOrigin);
  if (!shellUp) throw new Error(`shell did not start:\n${shellProc.log.text}`);

  browser = await chromium.launch({ args: ["--autoplay-policy=no-user-gesture-required"] });
  const context = await browser.newContext();

  /* --- host tab: synthetic capture --- */
  const hostPage = await context.newPage();
  const hostErrors = [];
  hostPage.on("pageerror", (error) => hostErrors.push(error.message));
  await hostPage.goto(`${hostOrigin}/`, { waitUntil: "domcontentloaded" });
  await hostPage.waitForFunction(() => document.querySelector("#status")?.dataset.state !== "error", null, {
    timeout: 15000,
  });

  await hostPage.selectOption("#source", "synthetic");
  await hostPage.click("#start");
  const capturing = await waitFor(
    () => hostPage.evaluate(() => Boolean(window.__host?.stream?.getTracks().length)),
    10000
  );
  const trackKinds = await hostPage.evaluate(() =>
    (window.__host?.stream?.getTracks() || []).map((track) => track.kind).join("+")
  );
  record("Host page captures a live stream", capturing, trackKinds || "no tracks");

  /* --- viewer tab --- */
  const viewer = await context.newPage();
  const viewerErrors = [];
  viewer.on("pageerror", (error) => viewerErrors.push(error.message));
  await viewer.goto(`${shellOrigin}/direct.html`, { waitUntil: "domcontentloaded" });
  await viewer.waitForFunction(() => document.querySelectorAll("#provider option").length === 2, null, {
    timeout: 15000,
  });
  record("Viewer selects the generic provider", (await viewer.inputValue("#provider")) === "generic", "generic");

  await viewer.click("#start");

  const live = await waitFor(
    () => viewer.evaluate(() => document.querySelector("#video")?.videoWidth || 0),
    25000
  );
  const video = await viewer.evaluate(() => ({
    width: document.querySelector("#video")?.videoWidth || 0,
    height: document.querySelector("#video")?.videoHeight || 0,
    status: document.querySelector("#status")?.textContent?.trim() || "",
    log: document.querySelector("#log")?.textContent?.trim() || "",
  }));
  record("Viewer decodes real frames from the local host", live, `${video.width}×${video.height}`);
  record("Viewer reports the session as live", /live/i.test(video.status), video.status || "(none)");

  const channelOpen = await waitFor(
    () => hostPage.evaluate(() => window.__host?.channel?.readyState === "open"),
    15000
  );
  record("generic-input data channel is open", channelOpen, await hostPage.evaluate(() => window.__host?.channel?.label || "none"));

  const viewerSawChannel = await waitFor(
    () => viewer.evaluate(() => /Input channel open/i.test(document.querySelector("#log")?.textContent || "")),
    5000
  );
  record("Viewer attached input forwarding for the generic provider", viewerSawChannel, "viewer log mentions the channel");

  /* --- input: keyboard, pointer move, click --- */
  await viewer.focus("#video");
  await viewer.keyboard.press("KeyA");
  await viewer.keyboard.down("ArrowRight");
  await viewer.keyboard.up("ArrowRight");

  const box = await viewer.locator("#video").boundingBox();
  if (box) {
    await viewer.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    await viewer.mouse.down();
    await viewer.mouse.up();
    await viewer.mouse.wheel(0, 120);
  }

  const gotInput = await waitFor(() => hostPage.evaluate(() => (window.__host?.inputs?.length || 0) > 0), 8000);
  const inputs = await hostPage.evaluate(() => (window.__host?.inputs || []).slice(0, 40));
  const kinds = new Set(inputs.map((entry) => entry.t));
  record("Host receives forwarded input events", gotInput, `${inputs.length} event(s): ${[...kinds].join(", ") || "none"}`);
  record("Keyboard events arrive", kinds.has("key"), JSON.stringify(inputs.find((entry) => entry.t === "key") || {}));
  record("Pointer events arrive", kinds.has("mouse"), JSON.stringify(inputs.find((entry) => entry.t === "mouse") || {}));
  record("Wheel events arrive", kinds.has("wheel"), JSON.stringify(inputs.find((entry) => entry.t === "wheel") || {}));

  const echoed = await waitFor(async () => hostProc.log.text.includes("[input]"), 5000);
  record("Host terminal echoes the input log", echoed, "server.mjs printed [input]");

  record("No page errors in either tab", hostErrors.length === 0 && viewerErrors.length === 0, [...hostErrors, ...viewerErrors].join(" | ") || "none");

  const afterStop = await viewer.evaluate(async () => {
    document.querySelector("#stop").click();
    await new Promise((resolve) => setTimeout(resolve, 400));
    return document.querySelector("#status")?.textContent?.trim();
  });
  record("Stop tears the session down", afterStop === "Idle", afterStop || "(none)");

  const stopped = await waitFor(
    () => hostPage.evaluate(() => (window.__host?.pc?.connectionState || "none") !== "connected"),
    8000
  );
  const hostAfterStop = await hostPage.evaluate(() => window.__host?.pc?.connectionState || "none");
  record("Host peer leaves the connected state after Stop", stopped, hostAfterStop);
} catch (error) {
  record("Local host end-to-end run completed", false, error.message || String(error));
} finally {
  try {
    await browser?.close();
  } catch {
    /* ignore */
  }
  hostProc?.child.kill();
  shellProc?.child.kill();
}

const failed = checks.filter((check) => !check.ok);
console.log(`\n${failed.length === 0 ? "PASS" : "FAIL"} — ${checks.length - failed.length} passed, ${failed.length} failed`);
if (failed.length) process.exitCode = 1;
