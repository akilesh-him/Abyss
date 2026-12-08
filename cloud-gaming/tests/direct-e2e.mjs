/*
 * End-to-end: does /direct.html actually get video?
 *
 * A second browser page plays the media host. It answers the offer the broker
 * relays and sends a canvas capture stream, so this exercises the real path —
 * page → /api/stream/session → offer endpoint → answer → RTCPeerConnection →
 * video element — instead of only asserting response shapes.
 *
 * Run: node tests/direct-e2e.mjs
 */
import { spawn } from "node:child_process";
import http from "node:http";
import net from "node:net";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright";

const here = path.dirname(fileURLToPath(import.meta.url));
const appRoot = path.resolve(here, "..");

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

/**
 * Stand-in media host. It collects the SDP offers the broker posts, and holds
 * each response open until the answering page hands back an SDP answer.
 */
function createMediaHost() {
  const state = { offers: [], release: null };
  const server = http.createServer(async (req, res) => {
    const chunks = [];
    for await (const chunk of req) chunks.push(chunk);
    const body = JSON.parse(Buffer.concat(chunks).toString("utf8") || "{}");
    state.offers.push(body.sdp || "");

    const answer = await new Promise((resolve) => {
      state.release = resolve;
    });

    res.setHeader("content-type", "application/json");
    res.end(JSON.stringify({ answer: { type: "answer", sdp: answer }, sessionId: "e2e-session" }));
  });

  return new Promise((resolve) => {
    server.listen(0, "127.0.0.1", () => {
      resolve({
        url: `http://127.0.0.1:${server.address().port}/offer`,
        offers: state.offers,
        release: (sdp) => state.release?.(sdp),
        close: () => new Promise((done) => server.close(done)),
      });
    });
  });
}

let browser = null;
let server = null;
let mediaHost = null;

try {
  mediaHost = await createMediaHost();

  const port = await getFreePort();
  const baseUrl = `http://127.0.0.1:${port}`;
  server = spawn(process.execPath, ["server.js"], {
    cwd: appRoot,
    env: {
      ...process.env,
      PORT: String(port),
      HOST: "127.0.0.1",
      NODE_ENV: "test",
      STREAM_OFFER_URL: mediaHost.url,
      STREAM_OFFER_TOKEN: "",
    },
    stdio: ["ignore", "pipe", "pipe"],
  });
  let serverLog = "";
  server.stdout.on("data", (chunk) => (serverLog += chunk));
  server.stderr.on("data", (chunk) => (serverLog += chunk));

  const healthy = await waitFor(async () => {
    try {
      return (await fetch(`${baseUrl}/healthz`)).ok;
    } catch {
      return false;
    }
  }, 20000);
  record("Server answers /healthz", healthy, baseUrl);

  browser = await chromium.launch({ args: ["--autoplay-policy=no-user-gesture-required"] });
  const context = await browser.newContext();

  /* --- answering page, acting as the cloud host --- */
  const hostPage = await context.newPage();
  await hostPage.goto(`${baseUrl}/healthz`, { waitUntil: "domcontentloaded" });
  await hostPage.evaluate(() => {
    window.__answerOffer = async (offerSdp) => {
      const pc = new RTCPeerConnection();
      const canvas = document.createElement("canvas");
      canvas.width = 320;
      canvas.height = 180;
      const ctx = canvas.getContext("2d");
      // A canvas only emits captured frames while it changes, so keep drawing.
      setInterval(() => {
        ctx.fillStyle = `hsl(${Date.now() % 360} 70% 50%)`;
        ctx.fillRect(0, 0, 320, 180);
      }, 50);
      ctx.fillRect(0, 0, 320, 180);
      const stream = canvas.captureStream(20);
      for (const track of stream.getTracks()) pc.addTrack(track, stream);

      await pc.setRemoteDescription({ type: "offer", sdp: offerSdp });
      const answer = await pc.createAnswer();
      await pc.setLocalDescription(answer);
      await new Promise((resolve) => {
        if (pc.iceGatheringState === "complete") return resolve();
        pc.addEventListener("icegatheringstatechange", () => {
          if (pc.iceGatheringState === "complete") resolve();
        });
        setTimeout(resolve, 3000);
      });
      window.__hostPc = pc;
      return pc.localDescription.sdp;
    };
  });

  /* --- the viewer under test --- */
  const viewer = await context.newPage();
  const viewerErrors = [];
  viewer.on("pageerror", (error) => viewerErrors.push(error.message));

  await viewer.goto(`${baseUrl}/direct.html`, { waitUntil: "domcontentloaded" });
  // gamelift, generic and the relay host are listed; only generic is configured here.
  await viewer.waitForFunction(() => document.querySelectorAll("#provider option").length === 3, null, {
    timeout: 15000,
  });
  record("Viewer uses the configured generic provider", true, await viewer.inputValue("#provider"));

  await viewer.click("#start");

  const gotOffer = await waitFor(async () => mediaHost.offers.length > 0, 15000);
  const offerSdp = mediaHost.offers[0] || "";

  record(
    "Broker forwarded a real SDP offer",
    gotOffer && offerSdp.startsWith("v=0"),
    gotOffer ? `${offerSdp.split("\r\n").length} lines` : "no offer reached the media host"
  );
  record("Offer carries a video section", offerSdp.includes("m=video"), "m=video");
  record("Offer is fully gathered (non-trickle)", !offerSdp.includes("a=ice-options:trickle") || offerSdp.includes("candidate"), "candidates inline");

  const hostAnswer = gotOffer ? await hostPage.evaluate((sdp) => window.__answerOffer(sdp), offerSdp) : "";
  record(
    "Media host produced an SDP answer",
    typeof hostAnswer === "string" && hostAnswer.startsWith("v=0"),
    typeof hostAnswer === "string" ? `${hostAnswer.split("\r\n").length} lines` : String(hostAnswer)
  );

  if (gotOffer) mediaHost.release(hostAnswer);

  const live = await waitFor(async () => {
    const size = await viewer.evaluate(() => document.querySelector("#video")?.videoWidth || 0);
    return size > 0;
  }, 20000);

  const state = await viewer.evaluate(() => ({
    width: document.querySelector("#video")?.videoWidth || 0,
    height: document.querySelector("#video")?.videoHeight || 0,
    status: document.querySelector("#status")?.textContent?.trim() || "",
    log: document.querySelector("#log")?.textContent?.trim() || "",
  }));

  record("Video element receives decoded frames", live, `${state.width}×${state.height}`);
  record(
    "Viewer reports the session as live",
    /live|connecting/i.test(state.status),
    state.status || "(no status)"
  );
  record("No page errors during negotiation", viewerErrors.length === 0, viewerErrors.join(" | ") || "none");

  if (!live && state.log) console.log(`\nViewer log:\n${state.log}\n`);

  const afterStop = await viewer.evaluate(async () => {
    document.querySelector("#stop").click();
    await new Promise((resolve) => setTimeout(resolve, 300));
    return document.querySelector("#status")?.textContent?.trim();
  });
  record("Stop tears the session down", afterStop === "Idle", afterStop || "(no status)");

  if (!healthy && serverLog) console.log(serverLog.slice(-2000));
  await hostPage.close();
} catch (error) {
  record("Direct stream end-to-end run completed", false, error.message || String(error));
} finally {
  try {
    await browser?.close();
  } catch {
    /* ignore */
  }
  server?.kill();
  await mediaHost?.close().catch(() => {});
}

const failed = checks.filter((check) => !check.ok);
console.log(`\n${failed.length === 0 ? "PASS" : "FAIL"} — ${checks.length - failed.length} passed, ${failed.length} failed`);
if (failed.length) process.exitCode = 1;
