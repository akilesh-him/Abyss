/*
 * Relay for the `host` provider: signaling for a media host that has no public
 * address.
 *
 * `src/stream-broker.js` POSTs an offer to STREAM_OFFER_URL, which is fine when
 * the media host is a server with a public HTTPS endpoint. A host that runs on a
 * home PC is not that: it sits behind NAT, and the broker refuses a plain-http
 * offer URL off loopback on purpose. So this module flips the direction of the
 * request. The host process keeps a long-poll parked on the broker (an ordinary
 * outbound HTTPS request, like any web page), the broker hands it the viewer's
 * offer, and the host posts the SDP answer back. No inbound port, no tunnel, and
 * no third-party account are involved.
 *
 *   viewer  POST /api/stream/session          { type, sdp }
 *   broker  GET  /api/stream/host/offers   -> { id, sdp, iceServers }   (held open)
 *   host    POST /api/stream/host/answer      { id, sdp | error }
 *
 * Both host routes are gated on STREAM_HOST_TOKEN; the viewer side is gated on
 * STREAM_ACCESS_CODE in the broker. Media never passes through here: only SDP.
 *
 * State lives in this process. That is deliberate: it keeps the deployment free
 * of a database. Run one broker instance, or a viewer's offer can be parked on
 * an instance where the host is not polling.
 */
import { randomUUID } from "node:crypto";

/** Offers can only be one at a time: a single capture host answers serially. */
const MAX_INFLIGHT = 1;
/** How long a parked poll counts as "the host is online" after it returns. */
const HOST_ONLINE_WINDOW_MS = 30_000;

export class RelayBusyError extends Error {
  constructor(message = "The host is still answering the previous viewer") {
    super(message);
    this.name = "RelayBusyError";
    this.status = 409;
  }
}

/**
 * @param {{ answerTimeoutMs?: number, now?: () => number }} options
 */
export function createRelay({ answerTimeoutMs = 25_000, now = Date.now } = {}) {
  /** Host long-polls that are waiting for an offer. */
  const waiters = new Set();
  /** Offers handed to a host, keyed by id, until answered or expired. */
  const inflight = new Map();
  let lastHostSeenAt = 0;

  function settle(entry, outcome) {
    if (!inflight.delete(entry.id)) return false;
    clearTimeout(entry.timer);
    entry.resolve(outcome);
    return true;
  }

  /** Give an unclaimed offer to a parked poll, if there is one. */
  function deliver() {
    if (!waiters.size) return;
    for (const entry of inflight.values()) {
      if (entry.claimed) continue;
      const [waiter] = waiters;
      waiters.delete(waiter);
      entry.claimed = true;
      waiter.resolve({ id: entry.id, sdp: entry.sdp });
      if (!waiters.size) return;
    }
  }

  return {
    /**
     * Queue a viewer's offer and wait for the host to answer it.
     * @returns {{ id: string, result: Promise<{ id: string, sdp?: string, error?: string, timeout?: boolean }> }}
     */
    submit(sdp) {
      if (inflight.size >= MAX_INFLIGHT) throw new RelayBusyError();

      const id = randomUUID();
      const entry = { id, sdp, claimed: false, resolve: null, timer: null };
      const result = new Promise((resolve) => {
        entry.resolve = resolve;
      });

      // An offer nobody claims must not sit in memory forever.
      entry.timer = setTimeout(() => settle(entry, { id, timeout: true }), answerTimeoutMs);
      entry.timer.unref?.();

      inflight.set(id, entry);
      deliver();

      return { id, result };
    },

    /**
     * Park a host request until an offer is available or `waitMs` elapses.
     * @returns {Promise<{ id: string, sdp: string } | null>}
     */
    park(waitMs) {
      lastHostSeenAt = now();

      return new Promise((resolve) => {
        const waiter = { resolve: null, timer: null };
        waiter.resolve = (offer) => {
          clearTimeout(waiter.timer);
          waiters.delete(waiter);
          resolve(offer);
        };
        waiter.timer = setTimeout(() => waiter.resolve(null), waitMs);
        waiter.timer.unref?.();

        waiters.add(waiter);
        deliver();
      });
    },

    /**
     * Resolve the viewer's request with the host's answer.
     * @returns {boolean} false when the offer expired or never existed
     */
    answer(id, { sdp = "", error = "" } = {}) {
      const entry = inflight.get(id);
      if (!entry) return false;
      lastHostSeenAt = now();
      return settle(entry, { id, sdp, error });
    },

    status() {
      const seen = lastHostSeenAt ? now() - lastHostSeenAt : Infinity;
      return {
        online: waiters.size > 0 || seen < HOST_ONLINE_WINDOW_MS,
        polling: waiters.size,
        busy: inflight.size > 0,
        lastHostSeenAt: lastHostSeenAt || null,
      };
    },

    /** Drop every parked poll and pending offer, so shutdown is not a hang. */
    close() {
      for (const waiter of waiters) waiter.resolve(null);
      waiters.clear();
      for (const entry of [...inflight.values()]) {
        clearTimeout(entry.timer);
        entry.resolve({ id: entry.id, timeout: true });
      }
      inflight.clear();
    },
  };
}
