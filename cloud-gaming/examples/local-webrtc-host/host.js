/*
 * Local WebRTC media host — the browser half.
 *
 * Two jobs:
 *   1. Produce a real MediaStream (synthetic test pattern with a tone, or a real
 *      screen/window via getDisplayMedia).
 *   2. Answer SDP offers that `examples/local-webrtc-host/server.mjs` pushes over
 *      Server-Sent Events, and open the `generic-input` data channel so events
 *      sent by the viewer can be logged here.
 *
 * The channel is a local test affordance. It is NOT a model of GameLift's input
 * protocol: GameLift input lives in AWS's Web SDK, and the `gamelift` provider in
 * src/stream-broker.js is untouched by any of this.
 */
const el = (id) => document.getElementById(id);

const ui = {
  status: el("status"),
  source: el("source"),
  start: el("start"),
  stop: el("stop"),
  preview: el("preview"),
  hint: el("hint"),
  log: el("log"),
  inputLog: el("input-log"),
  inputCount: el("input-count"),
  offerUrl: el("s-offer-url"),
  sourceLabel: el("s-source"),
  peer: el("s-peer"),
  channel: el("s-channel"),
};

const INPUT_CHANNEL = "generic-input";
const SYNTHETIC_FPS = 30;

/** Everything the verify script and a human need to see, on one object. */
const state = {
  stream: null,
  pc: null,
  channel: null,
  inputs: [],
  timer: null,
  audioContext: null,
  oscillators: [],
};

window.__host = state;

function log(message) {
  const line = document.createElement("div");
  const stamp = new Date().toLocaleTimeString([], { hour12: false });
  line.textContent = `${stamp}  ${message}`;
  ui.log.append(line);
  ui.log.scrollTop = ui.log.scrollHeight;
  console.log(`[host] ${message}`);
}

function setStatus(text, kind = "idle") {
  ui.status.textContent = text;
  ui.status.dataset.state = kind;
}

function setBusy(busy) {
  ui.start.disabled = busy;
  ui.stop.disabled = !busy;
  ui.source.disabled = busy;
}

/* ------------------------------------------------------------------ capture */

/** A quiet tone so the viewer's audio track carries something real. */
function createTone() {
  try {
    state.audioContext ??= new AudioContext();
    state.audioContext.resume?.().catch(() => {});
    const destination = state.audioContext.createMediaStreamDestination();
    const oscillator = state.audioContext.createOscillator();
    const gain = state.audioContext.createGain();
    oscillator.type = "sine";
    oscillator.frequency.value = 440;
    gain.gain.value = 0.06;
    oscillator.connect(gain).connect(destination);
    oscillator.start();
    state.oscillators.push(oscillator);
    return destination.stream.getAudioTracks()[0] || null;
  } catch (error) {
    log(`No audio track: ${error.message}`);
    return null;
  }
}

/**
 * Synthetic source: a canvas that changes every tick (a static canvas emits no
 * frames), driven by a timer rather than requestAnimationFrame so a background
 * tab keeps producing.
 */
function startSynthetic() {
  const canvas = document.createElement("canvas");
  canvas.width = 640;
  canvas.height = 360;
  const ctx = canvas.getContext("2d");
  const began = performance.now();
  let frame = 0;

  const draw = () => {
    const elapsed = (performance.now() - began) / 1000;
    const width = canvas.width;
    const height = canvas.height;

    const sky = ctx.createLinearGradient(0, 0, 0, height);
    sky.addColorStop(0, "#101a2c");
    sky.addColorStop(1, "#04070d");
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, width, height);

    // A sweeping bar and a bouncing block prove the picture is live, not a still.
    const barX = (elapsed * 140) % (width + 80);
    ctx.fillStyle = "rgba(87, 227, 178, 0.22)";
    ctx.fillRect(barX - 80, 0, 80, height);

    const blockX = 40 + Math.abs((elapsed * 90) % (width - 120));
    const blockY = height - 70 - Math.abs(Math.sin(elapsed * 2) * 90);
    ctx.fillStyle = "#57e3b2";
    ctx.fillRect(Math.min(blockX, width - 80), blockY, 40, 40);

    ctx.fillStyle = "#e9eef7";
    ctx.font = "600 22px ui-monospace, Menlo, monospace";
    ctx.fillText("local-webrtc-host", 24, 40);
    ctx.font = "16px ui-monospace, Menlo, monospace";
    ctx.fillStyle = "#8b9bb4";
    ctx.fillText(`synthetic 640x360 @ ${SYNTHETIC_FPS}fps`, 24, 68);
    ctx.fillText(`t = ${elapsed.toFixed(2)}s`, 24, 92);
    ctx.fillText(`frame ${frame}`, 24, 116);
    ctx.fillText(new Date().toISOString().slice(11, 23), 24, 140);

    frame += 1;
  };

  draw();
  state.timer = setInterval(draw, Math.round(1000 / SYNTHETIC_FPS));

  const videoTrack = canvas.captureStream(SYNTHETIC_FPS).getVideoTracks()[0];
  const audioTrack = createTone();
  return new MediaStream([videoTrack, audioTrack].filter(Boolean));
}

async function startDisplay() {
  const stream = await navigator.mediaDevices.getDisplayMedia({
    video: { frameRate: 30 },
    audio: true,
  });
  // Sharing can be stopped from the browser's own bar; reflect that here.
  for (const track of stream.getVideoTracks()) {
    track.addEventListener("ended", () => {
      log("The screen share was stopped by the browser");
      stopCapture();
    });
  }
  return stream;
}

async function startCapture() {
  stopCapture();
  setBusy(true);
  setStatus("Starting capture", "busy");

  try {
    const mode = ui.source.value;
    state.stream = mode === "display" ? await startDisplay() : startSynthetic();

    const tracks = state.stream.getTracks();
    if (!tracks.length) throw new Error("The capture produced no tracks");

    ui.preview.srcObject = state.stream;
    ui.preview.play().catch(() => {});
    ui.sourceLabel.textContent = mode === "display" ? "screen/window" : "synthetic test pattern";
    ui.hint.textContent = `${tracks.length} track(s) live (${tracks
      .map((track) => track.kind)
      .join(", ")}). Open direct.html, pick the generic provider, and press Start stream.`;
    log(`Capture started: ${tracks.map((track) => track.kind).join(", ")}`);
    setStatus("Waiting for an offer", "idle");
  } catch (error) {
    stopCapture();
    setStatus("Capture failed", "error");
    log(`Capture failed: ${error.message}`);
    ui.hint.textContent = error.message;
  }
}

function stopCapture() {
  if (state.timer) clearInterval(state.timer);
  state.timer = null;

  for (const oscillator of state.oscillators) {
    try {
      oscillator.stop();
    } catch {
      /* already stopped */
    }
  }
  state.oscillators = [];

  if (state.stream) {
    for (const track of state.stream.getTracks()) track.stop();
    state.stream = null;
  }
  state.audioContext?.close?.().catch(() => {});
  state.audioContext = null;

  ui.preview.srcObject = null;
  ui.sourceLabel.textContent = "none";
  setBusy(false);
}

/* ------------------------------------------------------------------- inputs */

function addInput(payload) {
  state.inputs.push(payload);
  ui.inputCount.textContent = String(state.inputs.length);

  if (state.inputs.length === 1) ui.inputLog.textContent = "";
  const line = document.createElement("div");
  line.textContent = JSON.stringify(payload);
  ui.inputLog.append(line);
  ui.inputLog.scrollTop = ui.inputLog.scrollHeight;

  // Also send it to the terminal, so a test can be watched without this tab.
  fetch("/input-log", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ event: payload }),
  }).catch(() => {});
}

function wireInput(channel) {
  state.channel = channel;
  ui.channel.textContent = channel.readyState;

  if (channel.readyState === "open") {
    log(`Data channel "${channel.label}" open`);
    setStatus("Streaming · input live", "live");
  }

  channel.addEventListener("open", () => {
    ui.channel.textContent = "open";
    log(`Data channel "${channel.label}" open`);
    setStatus("Streaming · input live", "live");
  });
  channel.addEventListener("close", () => {
    ui.channel.textContent = "closed";
    log(`Data channel "${channel.label}" closed`);
  });
  channel.addEventListener("error", () => {
    ui.channel.textContent = "error";
    log("Data channel error");
  });
  channel.addEventListener("message", (event) => {
    let payload;
    try {
      payload = JSON.parse(event.data);
    } catch {
      payload = { t: "raw", data: String(event.data) };
    }
    addInput(payload);
  });
}

/* ---------------------------------------------------------------- answering */

function waitForIce(pc, timeoutMs = 3000) {
  if (pc.iceGatheringState === "complete") return Promise.resolve(true);
  return new Promise((resolve) => {
    let settled = false;
    const finish = () => {
      if (settled) return;
      settled = true;
      pc.removeEventListener("icegatheringstatechange", onChange);
      clearTimeout(timer);
      resolve(pc.iceGatheringState === "complete");
    };
    const onChange = () => {
      if (pc.iceGatheringState === "complete") finish();
    };
    const timer = setTimeout(finish, timeoutMs);
    pc.addEventListener("icegatheringstatechange", onChange);
  });
}

async function answerOffer({ id, offer, iceServers }) {
  if (!state.stream) {
    return { error: "no capture is running — press Start capture on the host page first" };
  }

  /*
   * The bridge forwards the ICE servers the broker handed it, because this side
   * is the answering peer: without STUN it only advertises loopback/LAN
   * candidates and a viewer on another network never finds it.
   */
  const servers = Array.isArray(iceServers) ? iceServers : [];

  // A fresh peer connection per offer keeps sessions independent.
  state.pc?.close();
  const pc = new RTCPeerConnection({ iceServers: servers });
  state.pc = pc;

  pc.addEventListener("connectionstatechange", () => {
    ui.peer.textContent = pc.connectionState;
    if (pc.connectionState === "connected") setStatus("Streaming", "live");
    if (pc.connectionState === "failed") setStatus("Peer failed", "error");
    if (pc.connectionState === "disconnected") setStatus("Peer dropped", "busy");
  });

  // The viewer's offer carries the `generic-input` channel; bind it when it lands.
  pc.addEventListener("datachannel", (event) => {
    if (event.channel.label !== INPUT_CHANNEL) return log(`Ignoring data channel "${event.channel.label}"`);
    wireInput(event.channel);
  });

  for (const track of state.stream.getTracks()) pc.addTrack(track, state.stream);

  await pc.setRemoteDescription({ type: "offer", sdp: offer });
  const answer = await pc.createAnswer();
  await pc.setLocalDescription(answer);
  await waitForIce(pc);

  log(
    `Answered offer ${id.slice(0, 8)} (${(pc.localDescription?.sdp || "").length} bytes, ${servers.length} ICE server(s))`
  );
  return { sdp: pc.localDescription?.sdp || "" };
}

async function handleOfferEvent(event) {
  let offer;
  try {
    offer = JSON.parse(event.data);
  } catch {
    return log("Received an offer event that is not JSON");
  }
  if (!offer?.id || typeof offer.offer !== "string") {
    return log("Received an offer event without an id or SDP");
  }

  setStatus("Answering offer", "busy");
  let result;
  try {
    result = await answerOffer(offer);
  } catch (error) {
    result = { error: error.message || String(error) };
  }

  try {
    await fetch("/answer", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ id: offer.id, ...result }),
    });
  } catch (error) {
    log(`Could not return the answer: ${error.message}`);
    setStatus("Answer lost", "error");
  }
}

/* ------------------------------------------------------------------- wiring */

function connect() {
  ui.offerUrl.textContent = `${location.origin}/offer`;
  const events = new EventSource("/events");

  events.addEventListener("open", () => {
    setStatus("Connected", "idle");
    log("Connected to the signaling bridge");
  });
  events.addEventListener("hello", () => log("Bridge ready"));
  events.addEventListener("offer", (event) => {
    handleOfferEvent(event);
  });
  events.addEventListener("error", () => {
    setStatus("Bridge disconnected", "error");
  });
}

ui.start.addEventListener("click", startCapture);
ui.stop.addEventListener("click", () => {
  state.pc?.close();
  state.pc = null;
  ui.peer.textContent = "—";
  ui.channel.textContent = "—";
  stopCapture();
  setStatus("Idle", "idle");
});
window.addEventListener("pagehide", () => {
  state.pc?.close();
  stopCapture();
});

connect();
