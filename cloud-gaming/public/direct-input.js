/*
 * Input forwarding for the `generic` provider only.
 *
 * The direct viewer is receive-only against GameLift on purpose: GameLift's input
 * path is inside AWS's Web SDK (generateSignalRequest / sendApplicationMessage),
 * so guessing a data-channel protocol there would be fabricating a contract.
 *
 * A self-hosted media host can define its own channel, and the example in
 * `examples/local-webrtc-host/` defines `generic-input` for exactly that reason.
 * This module is attached only when the selected provider is `generic`, and it
 * does nothing at all if the host never opens the channel.
 *
 * Payloads are small JSON objects:
 *   { t: "key",   action: "down"|"up", key, code, repeat }
 *   { t: "mouse", action: "move"|"down"|"up", x, y, button, buttons }   // x/y in 0..1
 *   { t: "wheel", dy, x, y }
 *   { t: "gamepad", action: "state", id, mapping, axes, buttons }      // standard mapping
 *   { t: "gamepad", action: "disconnect" }
 *
 * The channel is created here, on the offer side, because only the offerer can
 * add an `m=application` section to the SDP; a channel an answerer invents while
 * answering is discarded. The host picks it up with `ondatachannel`.
 */
const CHANNEL_LABEL = "generic-input";
const MOUSE_INTERVAL_MS = 33;
const PAD_INTERVAL_MS = 33;
const PAD_DEADZONE = 0.08;
const TYPING_TAG = /^(INPUT|TEXTAREA|SELECT)$/;

const SCROLL_KEYS = new Set([
  " ",
  "ArrowUp",
  "ArrowDown",
  "ArrowLeft",
  "ArrowRight",
  "PageUp",
  "PageDown",
  "Home",
  "End",
]);

/**
 * @param {RTCPeerConnection} pc
 * @param {{ log?: (message: string) => void, element?: HTMLElement }} options
 * @returns {{ detach: () => void, channel: () => RTCDataChannel | null }}
 */
export function attachGenericInput(pc, { log = () => {}, element } = {}) {
  const target = element || document.body;
  let channel = null;
  let lastMouseAt = 0;
  let attached = false;
  let padTimer = null;
  let lastPadState = "";

  function send(payload) {
    if (!channel || channel.readyState !== "open") return false;
    try {
      channel.send(JSON.stringify(payload));
      return true;
    } catch {
      return false;
    }
  }

  /** Pointer position as a fraction of the stage, so the host is resolution free. */
  function point(event) {
    const rect = target.getBoundingClientRect();
    if (!rect.width || !rect.height) return { x: 0, y: 0 };
    const clamp = (value) => Math.min(1, Math.max(0, value));
    return {
      x: Number(clamp((event.clientX - rect.left) / rect.width).toFixed(4)),
      y: Number(clamp((event.clientY - rect.top) / rect.height).toFixed(4)),
    };
  }

  /* The access-code box and any other field must keep receiving real text, so
     WASD is only forwarded when the game (not a form control) has focus. */
  function typing(event) {
    const node = event.target;
    return node instanceof HTMLElement && (node.isContentEditable || TYPING_TAG.test(node.tagName));
  }

  function onKeyDown(event) {
    if (typing(event)) return;
    // Keep the browser from scrolling the page while testing input.
    if (SCROLL_KEYS.has(event.key)) event.preventDefault();
    send({ t: "key", action: "down", key: event.key, code: event.code, repeat: Boolean(event.repeat) });
  }

  function onKeyUp(event) {
    if (typing(event)) return;
    if (SCROLL_KEYS.has(event.key)) event.preventDefault();
    send({ t: "key", action: "up", key: event.key, code: event.code, repeat: false });
  }

  function padDeadzone(x, y) {
    const magnitude = Math.hypot(x, y);
    if (magnitude <= PAD_DEADZONE) return [0, 0];
    const scaled = Math.min(1, (magnitude - PAD_DEADZONE) / (1 - PAD_DEADZONE));
    return [
      Number(((x / magnitude) * scaled).toFixed(3)),
      Number(((y / magnitude) * scaled).toFixed(3)),
    ];
  }

  /* One frame per changed state: a standard-mapping pad plus its four axes and
     every button, so the host can drive whatever game it is capturing. */
  function pumpGamepad() {
    const pads = Array.from(navigator.getGamepads?.() ?? []).filter(Boolean);
    const pad = pads[0] || null;
    if (!pad) {
      if (lastPadState) {
        lastPadState = "";
        send({ t: "gamepad", action: "disconnect" });
      }
      return;
    }

    const payload = {
      t: "gamepad",
      action: "state",
      id: pad.id,
      mapping: pad.mapping || "",
      axes: [
        ...padDeadzone(pad.axes?.[0] ?? 0, pad.axes?.[1] ?? 0),
        ...padDeadzone(pad.axes?.[2] ?? 0, pad.axes?.[3] ?? 0),
      ],
      buttons: Array.from(pad.buttons, (button) => [
        button.pressed ? 1 : 0,
        Number((button.value ?? 0).toFixed(2)),
      ]),
    };
    const state = JSON.stringify(payload);
    if (state === lastPadState) return;
    lastPadState = state;
    send(payload);
  }

  function startGamepad() {
    if (padTimer || typeof navigator.getGamepads !== "function") return;
    pumpGamepad();
    padTimer = setInterval(pumpGamepad, PAD_INTERVAL_MS);
    window.addEventListener("gamepadconnected", pumpGamepad);
    window.addEventListener("gamepaddisconnected", pumpGamepad);
  }

  function stopGamepad() {
    if (padTimer) clearInterval(padTimer);
    padTimer = null;
    lastPadState = "";
    window.removeEventListener("gamepadconnected", pumpGamepad);
    window.removeEventListener("gamepaddisconnected", pumpGamepad);
  }

  function onPointerMove(event) {
    const now = performance.now();
    if (now - lastMouseAt < MOUSE_INTERVAL_MS) return;
    lastMouseAt = now;
    send({ t: "mouse", action: "move", ...point(event) });
  }

  function onPointerDown(event) {
    target.focus?.();
    send({ t: "mouse", action: "down", ...point(event), button: event.button, buttons: event.buttons });
  }

  function onPointerUp(event) {
    send({ t: "mouse", action: "up", ...point(event), button: event.button, buttons: event.buttons });
  }

  function onWheel(event) {
    event.preventDefault();
    send({ t: "wheel", dy: Math.round(event.deltaY), ...point(event) });
  }

  function listen() {
    if (attached) return;
    attached = true;
    // Keys go to the window: the Start button keeps focus for a while after a
    // click, and WASD used to do nothing until the video itself was clicked.
    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("keyup", onKeyUp);
    target.addEventListener("pointermove", onPointerMove);
    target.addEventListener("pointerdown", onPointerDown);
    target.addEventListener("pointerup", onPointerUp);
    target.addEventListener("wheel", onWheel, { passive: false });
    startGamepad();
  }

  function unlisten() {
    if (!attached) return;
    attached = false;
    window.removeEventListener("keydown", onKeyDown);
    window.removeEventListener("keyup", onKeyUp);
    target.removeEventListener("pointermove", onPointerMove);
    target.removeEventListener("pointerdown", onPointerDown);
    target.removeEventListener("pointerup", onPointerUp);
    target.removeEventListener("wheel", onWheel);
    stopGamepad();
  }

  function onOpen() {
    const pads = Array.from(navigator.getGamepads?.() ?? []).filter(Boolean);
    log(
      pads.length
        ? `Input channel open — keyboard, mouse and "${pads[0].id}" are live`
        : "Input channel open — keyboard and mouse are live; press a button on a controller to add it"
    );
    listen();
  }

  function onClose() {
    log("Input channel closed");
    unlisten();
  }

  function onError() {
    log("Input channel error");
  }

  function onMessage() {
    /* The host does not send on this channel today; ignore anything it does. */
  }

  // Must happen before createOffer: the offer has to carry m=application.
  channel = pc.createDataChannel(CHANNEL_LABEL, { ordered: true });
  channel.addEventListener("open", onOpen);
  channel.addEventListener("close", onClose);
  channel.addEventListener("error", onError);
  channel.addEventListener("message", onMessage);

  return {
    detach() {
      unlisten();
      channel?.removeEventListener("open", onOpen);
      channel?.removeEventListener("close", onClose);
      channel?.removeEventListener("error", onError);
      channel?.removeEventListener("message", onMessage);
      try {
        channel?.close();
      } catch {
        /* already closed */
      }
      channel = null;
    },
    channel: () => channel,
  };
}
