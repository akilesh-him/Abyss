/*
 * Direct WebRTC viewer.
 *
 * The proxied path in this shell cannot carry a game's video: RTCPeerConnection
 * media bypasses the service worker and Wisp. Here the browser builds its own
 * offer, the server signs it to a provider and hands back an answer, and media
 * flows straight to this page.
 *
 * Receive-only against GameLift: its input path lives in AWS's Web SDK, so no
 * data-channel protocol is guessed at here. A self-hosted host on the `generic`
 * provider can define one, and `./direct-input.js` is attached for generic only.
 */
import { attachGenericInput } from "./direct-input.js";

const el = (id) => document.getElementById(id);

const ui = {
  status: el("status"),
  padStatus: el("pad-status"),
  provider: el("provider"),
  accessCode: el("access-code"),
  accessCodeField: el("access-code-field"),
  start: el("start"),
  stop: el("stop"),
  video: el("video"),
  stageEmpty: el("stage-empty"),
  setupHint: el("setup-hint"),
  log: el("log"),
  stats: {
    peer: el("s-peer"),
    ice: el("s-ice"),
    res: el("s-res"),
    fps: el("s-fps"),
    bitrate: el("s-bitrate"),
    rtt: el("s-rtt"),
    jitter: el("s-jitter"),
    lost: el("s-lost"),
  },
};

const OFFER_TIMEOUT_MS = 30_000;
const ICE_GATHER_TIMEOUT_MS = 3_000;
const STATS_INTERVAL_MS = 1_000;

/*
 * The access code is a shared secret the broker compares server-side (see
 * STREAM_ACCESS_CODE). It is never baked into this bundle: the page asks for it,
 * keeps it in sessionStorage for the tab, and sends it as a request header.
 */
const ACCESS_CODE_KEY = "stream-access-code";

let providers = [];
let iceServers = [];
let accessCodeRequired = false;
let peer = null;
let genericInput = null;
let statsTimer = null;
let lastSample = null;

function log(message, level = "info") {
  const stamp = new Date().toLocaleTimeString([], { hour12: false });
  const line = document.createElement("div");
  line.innerHTML = `<b>${stamp}</b> ${level === "error" ? "✕ " : ""}`;
  line.append(document.createTextNode(message));
  ui.log.append(line);
  ui.log.scrollTop = ui.log.scrollHeight;
}

function setStatus(text, state = "idle") {
  ui.status.textContent = text;
  ui.status.dataset.state = state;
}

function setBusy(busy) {
  ui.start.disabled = busy;
  ui.stop.disabled = !busy;
  ui.provider.disabled = busy;
}

/* Browsers hide a pad until it sends a button press, so this also explains an
   empty "No gamepad" instead of leaving it looking broken. */
function updatePadStatus() {
  const pad = Array.from(navigator.getGamepads?.() ?? []).find(Boolean) || null;
  if (!pad) {
    ui.padStatus.textContent = "No gamepad";
    ui.padStatus.dataset.state = "idle";
    ui.padStatus.title = "Connect a controller and press a button so the browser exposes it";
    return;
  }
  ui.padStatus.textContent = `Controller: ${pad.id.slice(0, 24)}`;
  ui.padStatus.dataset.state = "live";
  ui.padStatus.title = `${pad.id} (${pad.mapping || "non-standard"}) — sent to the host as gamepad state`;
}

function resetStats() {
  for (const node of Object.values(ui.stats)) node.textContent = "—";
}

function formatBitrate(bitsPerSecond) {
  if (!Number.isFinite(bitsPerSecond) || bitsPerSecond <= 0) return "—";
  if (bitsPerSecond >= 1_000_000) return `${(bitsPerSecond / 1_000_000).toFixed(2)} Mb/s`;
  return `${Math.round(bitsPerSecond / 1000)} kb/s`;
}

function readAccessCode() {
  try {
    return sessionStorage.getItem(ACCESS_CODE_KEY) || "";
  } catch {
    // Storage can be blocked; the field still works for this attempt.
    return "";
  }
}

function rememberAccessCode(value) {
  try {
    if (value) sessionStorage.setItem(ACCESS_CODE_KEY, value);
    else sessionStorage.removeItem(ACCESS_CODE_KEY);
  } catch {
    /* not persisted, nothing else to do */
  }
}

function revealAccessCode() {
  ui.accessCodeField.hidden = false;
  ui.accessCode.focus();
}

async function loadProviders() {
  let data;
  try {
    const response = await fetch("/api/stream/providers", { headers: { accept: "application/json" } });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    data = await response.json();
  } catch (error) {
    setStatus("Broker unreachable", "error");
    log(`Could not read /api/stream/providers: ${error.message}`, "error");
    return;
  }

  providers = Array.isArray(data.providers) ? data.providers : [];
  iceServers = Array.isArray(data.iceServers) ? data.iceServers : [];
  accessCodeRequired = Boolean(data.accessCodeRequired);
  if (accessCodeRequired) {
    ui.accessCodeField.hidden = false;
    ui.accessCode.value = readAccessCode();
  }

  ui.provider.replaceChildren();
  if (!providers.length) {
    setStatus("No providers", "error");
    return;
  }

  for (const provider of providers) {
    const option = document.createElement("option");
    option.value = provider.id;
    option.textContent = provider.configured ? provider.name : `${provider.name} (not configured)`;
    option.disabled = !provider.configured;
    ui.provider.append(option);
  }

  const ready = providers.find((provider) => provider.configured);
  if (ready) {
    ui.provider.value = ready.id;
    setStatus("Ready", "idle");
    ui.setupHint.textContent =
      `${ready.name} is configured. Start a session and the answer is applied locally. ` +
      "Credentials stay on the server and are never returned to this page.";
  } else {
    setStatus("Not configured", "error");
    const missing = [...new Set(providers.flatMap((provider) => provider.missingEnv || []))];
    ui.setupHint.textContent =
      `No provider is configured yet. Missing environment variables: ${missing.join(", ") || "none reported"}. ` +
      "See cloud-gaming/docs/STREAMING.md.";
  }

  log(
    `Providers: ${providers.map((provider) => `${provider.id}${provider.configured ? "" : " (off)"}`).join(", ")}`
  );
  if (iceServers.length) log(`ICE servers: ${iceServers.length} from server config`);

  for (const warning of Array.isArray(data.warnings) ? data.warnings : []) log(warning, "error");

  const relay = providers.find((provider) => provider.id === "host");
  if (relay?.configured) {
    log(data.host?.online ? "The relay host is polling this server" : "The relay host is not polling yet — start it on the capture PC");
  }
}

/** Non-trickle: the provider needs the complete offer before it answers. */
function waitForIce(pc, timeoutMs = ICE_GATHER_TIMEOUT_MS) {
  if (pc.iceGatheringState === "complete") return Promise.resolve(true);

  return new Promise((resolve) => {
    let settled = false;
    const finish = (gathered) => {
      if (settled) return;
      settled = true;
      pc.removeEventListener("icegatheringstatechange", onChange);
      clearTimeout(timer);
      resolve(gathered);
    };
    const onChange = () => {
      if (pc.iceGatheringState === "complete") finish(true);
    };
    const timer = setTimeout(() => finish(pc.iceGatheringState === "complete"), timeoutMs);
    pc.addEventListener("icegatheringstatechange", onChange);
  });
}

function bindTrack(event) {
  if (!event.streams?.length) return;
  if (ui.video.srcObject !== event.streams[0]) {
    ui.video.srcObject = event.streams[0];
    ui.stageEmpty.hidden = true;
    ui.video.play().catch(() => log("Playback needs a click on the stage", "info"));
    log(`Receiving ${event.track.kind}`);
  }
}

async function pollStats(pc) {
  let report;
  try {
    report = await pc.getStats();
  } catch {
    return;
  }

  let video = null;
  let audio = null;
  let pair = null;
  report.forEach((entry) => {
    if (entry.type === "inbound-rtp" && entry.kind === "video") video = entry;
    if (entry.type === "inbound-rtp" && entry.kind === "audio") audio = entry;
    if (entry.type === "candidate-pair" && (entry.nominated || entry.state === "succeeded")) pair = entry;
  });

  const track = video || audio;
  if (!track) return;

  const at = performance.now();
  const bytes = track.bytesReceived || 0;
  let bitrate = NaN;
  if (lastSample) {
    const elapsed = (at - lastSample.at) / 1000;
    if (elapsed > 0) bitrate = ((bytes - lastSample.bytes) * 8) / elapsed;
  }
  lastSample = { at, bytes };

  if (video) {
    ui.stats.res.textContent =
      video.frameWidth && video.frameHeight ? `${video.frameWidth}×${video.frameHeight}` : "—";
    ui.stats.fps.textContent =
      typeof video.framesPerSecond === "number" ? String(Math.round(video.framesPerSecond)) : "—";
    ui.stats.lost.textContent = typeof video.packetsLost === "number" ? String(video.packetsLost) : "—";
    ui.stats.jitter.textContent =
      typeof video.jitter === "number" ? `${(video.jitter * 1000).toFixed(1)} ms` : "—";
  }

  ui.stats.bitrate.textContent = formatBitrate(bitrate);
  if (pair && typeof pair.currentRoundTripTime === "number") {
    ui.stats.rtt.textContent = `${(pair.currentRoundTripTime * 1000).toFixed(0)} ms`;
  }
}

function startStats(pc) {
  stopStats();
  lastSample = null;
  statsTimer = setInterval(() => pollStats(pc), STATS_INTERVAL_MS);
}

function stopStats() {
  if (statsTimer) clearInterval(statsTimer);
  statsTimer = null;
  lastSample = null;
}

function teardown() {
  stopStats();
  if (genericInput) {
    genericInput.detach();
    genericInput = null;
  }
  if (peer) {
    peer.ontrack = null;
    peer.onconnectionstatechange = null;
    peer.close();
    peer = null;
  }
  ui.video.srcObject = null;
  ui.stageEmpty.hidden = false;
  resetStats();
  setBusy(false);
}

async function startStream() {
  const providerId = ui.provider.value;
  const provider = providers.find((entry) => entry.id === providerId);
  if (!provider) return;
  if (!provider.configured) {
    setStatus("Not configured", "error");
    log(`${provider.id} is missing: ${(provider.missingEnv || []).join(", ")}`, "error");
    return;
  }

  const accessCode = accessCodeRequired ? readAccessCode().trim() : "";
  if (accessCodeRequired && !accessCode) {
    setStatus("Access code needed", "error");
    revealAccessCode();
    log("This server needs an access code before it will relay an offer", "error");
    return;
  }

  teardown();
  setBusy(true);
  setStatus("Negotiating", "busy");
  log(`Starting a ${provider.id} session`);

  const pc = new RTCPeerConnection({ iceServers });
  peer = pc;
  if (provider.input === "generic") genericInput = attachGenericInput(pc, { log, element: ui.video });

  pc.ontrack = bindTrack;
  pc.onicecandidateerror = (event) => {
    if (event.errorCode) log(`ICE candidate error ${event.errorCode}: ${event.errorText}`, "error");
  };
  pc.onconnectionstatechange = () => {
    const state = pc.connectionState;
    ui.stats.peer.textContent = state;
    if (state === "connected") setStatus("Live", "live");
    if (state === "failed") {
      setStatus("Connection failed", "error");
      log("Peer connection failed. A restrictive network may block UDP/STUN/TURN.", "error");
    }
    if (state === "disconnected") {
      setStatus("Reconnecting", "busy");
      log("Peer connection dropped; waiting for it to recover");
    }
  };

  try {
    pc.addTransceiver("video", { direction: "recvonly" });
    pc.addTransceiver("audio", { direction: "recvonly" });

    const offer = await pc.createOffer();
    await pc.setLocalDescription(offer);
    const gathered = await waitForIce(pc);
    if (!gathered) log("ICE gathering timed out; sending the offer with what was gathered", "info");

    ui.stats.ice.textContent = pc.iceGatheringState;

    const response = await fetch("/api/stream/session", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        accept: "application/json",
        ...(accessCode ? { "x-stream-access-code": accessCode } : {}),
      },
      body: JSON.stringify({
        provider: provider.id,
        type: "offer",
        sdp: pc.localDescription?.sdp || "",
      }),
      signal: AbortSignal.timeout(OFFER_TIMEOUT_MS),
    });

    const payload = await response.json().catch(() => null);
    if (response.status === 401 && payload?.accessCodeRequired) {
      rememberAccessCode("");
      revealAccessCode();
      throw new Error("The access code was not accepted");
    }
    if (!response.ok || !payload?.answer?.sdp) {
      const detail = payload?.detail ? ` (${payload.detail})` : "";
      const missing = payload?.missingEnv ? ` — missing: ${payload.missingEnv.join(", ")}` : "";
      throw new Error(`${payload?.error || `HTTP ${response.status}`}${missing}${detail}`);
    }

    if (Array.isArray(payload.iceServers) && payload.iceServers.length && !iceServers.length) {
      // The broker may only know its ICE servers at session time.
      log("The broker returned ICE servers after the connection was created; restart if TURN is required", "info");
    }

    await pc.setRemoteDescription({ type: "answer", sdp: payload.answer.sdp });
    ui.stats.ice.textContent = pc.iceGatheringState;
    if (accessCode) rememberAccessCode(accessCode);
    if (payload.sessionId) log(`Session ${payload.sessionId}`);
    if (payload.location) log(`Streaming location ${payload.location}`);

    startStats(pc);
    setStatus("Connecting", "busy");
    ui.setupHint.textContent =
      "The answer is applied. Media goes directly to the stream host; the Wisp relay is not involved.";
  } catch (error) {
    teardown();
    setStatus("Failed", "error");
    log(error.message, "error");
    ui.setupHint.textContent = error.message;
  }
}

function stopStream() {
  log("Stopping the stream");
  teardown();
  setStatus("Idle", "idle");
}

ui.start.addEventListener("click", startStream);
ui.stop.addEventListener("click", stopStream);
ui.accessCode.addEventListener("change", () => rememberAccessCode(ui.accessCode.value.trim()));
window.addEventListener("pagehide", teardown);
ui.video.addEventListener("click", () => {
  ui.video.play().catch(() => {});
});

resetStats();
updatePadStatus();
window.addEventListener("gamepadconnected", updatePadStatus);
window.addEventListener("gamepaddisconnected", updatePadStatus);
loadProviders();
