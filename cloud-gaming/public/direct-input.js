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
 *
 * The channel is created here, on the offer side, because only the offerer can
 * add an `m=application` section to the SDP; a channel an answerer invents while
 * answering is discarded. The host picks it up with `ondatachannel`.
 */
const CHANNEL_LABEL = "generic-input";
const MOUSE_INTERVAL_MS = 33;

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

  function onKeyDown(event) {
    // Keep the browser from scrolling the page while testing input.
    if (SCROLL_KEYS.has(event.key)) event.preventDefault();
    send({ t: "key", action: "down", key: event.key, code: event.code, repeat: Boolean(event.repeat) });
  }

  function onKeyUp(event) {
    if (SCROLL_KEYS.has(event.key)) event.preventDefault();
    send({ t: "key", action: "up", key: event.key, code: event.code, repeat: false });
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
    target.addEventListener("keydown", onKeyDown);
    target.addEventListener("keyup", onKeyUp);
    target.addEventListener("pointermove", onPointerMove);
    target.addEventListener("pointerdown", onPointerDown);
    target.addEventListener("pointerup", onPointerUp);
    target.addEventListener("wheel", onWheel, { passive: false });
  }

  function unlisten() {
    if (!attached) return;
    attached = false;
    target.removeEventListener("keydown", onKeyDown);
    target.removeEventListener("keyup", onKeyUp);
    target.removeEventListener("pointermove", onPointerMove);
    target.removeEventListener("pointerdown", onPointerDown);
    target.removeEventListener("pointerup", onPointerUp);
    target.removeEventListener("wheel", onWheel);
  }

  function onOpen() {
    log("Input channel open — click the stage, then use the keyboard and mouse");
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
