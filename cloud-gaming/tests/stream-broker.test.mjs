/*
 * Verification for the direct-stream signaling broker.
 *
 * The signer is pinned to AWS's published SigV4 test-suite vectors, and the
 * HTTP routes are exercised end to end against a fake upstream endpoint.
 */
import test from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import express from "express";
import { deriveSigningKey, signRequest } from "../src/sigv4.js";
import { __test, createStreamRouter, parseIceServers, readIceConfig } from "../src/stream-broker.js";

const SUITE = {
  accessKeyId: "AKIDEXAMPLE",
  secretAccessKey: "wJalrXUtnFEMI/K7MDENG+bPxRfiCYEXAMPLEKEY",
};
const SUITE_DATE = new Date("2015-08-30T12:36:00Z");
const GET_VANILLA_AUTH =
  "AWS4-HMAC-SHA256 Credential=AKIDEXAMPLE/20150830/us-east-1/service/aws4_request, " +
  "SignedHeaders=host;x-amz-date, " +
  "Signature=5fa00fa31553b73ebf1942676e86291e8372ff2a2260956d9b8aae1d763fbf31";

const BASE_ENV = {};

async function listen(handler) {
  const server = http.createServer(handler);
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const { port } = server.address();
  return {
    url: `http://127.0.0.1:${port}`,
    close: () => new Promise((resolve) => server.close(resolve)),
  };
}

async function startBroker(env = BASE_ENV, fetchImpl) {
  const app = express();
  app.use("/api/stream", createStreamRouter({ env, ...(fetchImpl ? { fetchImpl } : {}) }));
  return listen(app);
}

async function postSession(base, body, extraHeaders = {}) {
  const response = await fetch(`${base}/api/stream/session`, {
    method: "POST",
    headers: { "content-type": "application/json", ...extraHeaders },
    body: JSON.stringify(body),
  });
  const payload = await response.json().catch(() => null);
  return { status: response.status, payload, headers: response.headers };
}

/* The deployed-shape credentials used by the relay tests below. */
const HOST_ENV = {
  STREAM_HOST_TOKEN: "host-token-0123456789abcdef",
  STREAM_ACCESS_CODE: "viewer-code-0123456789abcd",
};
const HOST_AUTH = { authorization: `Bearer ${HOST_ENV.STREAM_HOST_TOKEN}` };
const ACCESS_HEADER = { "x-stream-access-code": HOST_ENV.STREAM_ACCESS_CODE };

const delay = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/** One host long-poll, exactly as examples/local-webrtc-host runs it. */
async function pollHost(base, headers = HOST_AUTH, wait = 4_000) {
  const response = await fetch(`${base}/api/stream/host/offers?wait=${wait}`, { headers });
  const body = response.status === 204 ? null : await response.json().catch(() => null);
  return { status: response.status, body };
}

async function postAnswer(base, body, headers = HOST_AUTH) {
  const response = await fetch(`${base}/api/stream/host/answer`, {
    method: "POST",
    headers: { "content-type": "application/json", ...headers },
    body: JSON.stringify(body),
  });
  await response.arrayBuffer();
  return response.status;
}

/** A stand-in media host that speaks the documented generic contract. */
async function startOfferEndpoint(respond) {
  const seen = [];
  const endpoint = await listen(async (req, res) => {
    const chunks = [];
    for await (const chunk of req) chunks.push(chunk);
    const raw = Buffer.concat(chunks).toString("utf8");
    const record = {
      method: req.method,
      headers: req.headers,
      body: raw ? JSON.parse(raw) : null,
    };
    seen.push(record);
    await respond(req, res, record);
  });
  return { ...endpoint, seen };
}

test("SigV4 matches the published get-vanilla vector", () => {
  const headers = signRequest({
    method: "GET",
    url: new URL("https://example.amazonaws.com/"),
    headers: {},
    body: "",
    credentials: SUITE,
    region: "us-east-1",
    service: "service",
    date: SUITE_DATE,
  });

  assert.equal(headers.authorization, GET_VANILLA_AUTH);
  assert.equal(headers["x-amz-date"], "20150830T123600Z");
  assert.equal(headers.host, "example.amazonaws.com");
});

test("SigV4 signing key matches the published derivation vector", () => {
  const key = deriveSigningKey(SUITE.secretAccessKey, "20150830", "us-east-1", "iam");
  assert.equal(
    key.toString("hex"),
    "c4afb1cc5771d871763a393e44b703571b55cc28424d1a5e86da6ed3c154a4b9"
  );
});

test("SigV4 signs the session token and the JSON body", () => {
  const body = JSON.stringify({ Protocol: "WebRTC" });
  const headers = signRequest({
    method: "POST",
    url: new URL("https://gameliftstreams.us-west-2.amazonaws.com/streamgroups/sg-1/streamsessions"),
    headers: { "content-type": "application/json" },
    body,
    credentials: { ...SUITE, sessionToken: "session-token-value" },
    region: "us-west-2",
    service: "gameliftstreams",
    date: SUITE_DATE,
  });

  assert.match(headers.authorization, /^AWS4-HMAC-SHA256 Credential=AKIDEXAMPLE\/20150830\/us-west-2\/gameliftstreams\/aws4_request, /);
  assert.match(headers.authorization, /SignedHeaders=content-type;host;x-amz-date;x-amz-security-token,/);
  assert.equal(headers["x-amz-security-token"], "session-token-value");
});

test("SigV4 refuses to sign without credentials", () => {
  assert.throws(
    () =>
      signRequest({
        method: "GET",
        url: new URL("https://example.amazonaws.com/"),
        credentials: {},
        region: "us-east-1",
        service: "service",
      }),
    /access key/i
  );
});

test("SigV4 is deterministic across 900 signings", () => {
  for (let i = 0; i < 900; i += 1) {
    const headers = signRequest({
      method: "GET",
      url: new URL("https://example.amazonaws.com/"),
      headers: {},
      body: "",
      credentials: SUITE,
      region: "us-east-1",
      service: "service",
      date: SUITE_DATE,
    });
    assert.equal(headers.authorization, GET_VANILLA_AUTH, `iteration ${i}`);
  }
});

test("ICE servers are filtered to stun/turn URLs", () => {
  const servers = parseIceServers(
    JSON.stringify([
      { urls: "stun:stun.example.com:3478" },
      { urls: ["turn:turn.example.com:3478", "javascript:alert(1)"], username: "u", credential: "c" },
      { urls: "http://example.com/not-ice" },
      { nope: true },
      "not-an-object",
    ])
  );

  assert.equal(servers.length, 2);
  assert.deepEqual(servers[0], { urls: "stun:stun.example.com:3478" });
  assert.deepEqual(servers[1], {
    urls: ["turn:turn.example.com:3478"],
    username: "u",
    credential: "c",
  });
  assert.deepEqual(parseIceServers("not json"), []);
});

test("providers route reports configuration without leaking secrets", async () => {
  const env = {
    STREAM_OFFER_URL: "https://media.example.com/offer",
    STREAM_OFFER_TOKEN: "super-secret-token",
  };
  const broker = await startBroker(env);
  try {
    const response = await fetch(`${broker.url}/api/stream/providers`);
    assert.equal(response.status, 200);
    assert.equal(response.headers.get("cache-control"), "no-store");

    const payload = await response.json();
    const generic = payload.providers.find((provider) => provider.id === "generic");
    const gamelift = payload.providers.find((provider) => provider.id === "gamelift");

    assert.equal(generic.configured, true);
    assert.deepEqual(generic.missingEnv, []);
    assert.equal(gamelift.configured, false);
    assert.ok(gamelift.missingEnv.includes("GAMELIFT_STREAMS_STREAM_GROUP"));
    assert.ok(gamelift.missingEnv.includes("AWS_ACCESS_KEY_ID"));

    assert.ok(!JSON.stringify(payload).includes("super-secret-token"));
  } finally {
    await broker.close();
  }
});

test("session route refuses when no provider is configured", async () => {
  const broker = await startBroker({});
  try {
    const { status, payload } = await postSession(broker.url, { type: "offer", sdp: "v=0 fake" });
    assert.equal(status, 503);
    assert.match(payload.error, /no direct-stream provider is configured/i);
    assert.ok(Array.isArray(payload.providers));
  } finally {
    await broker.close();
  }
});

test("session route validates the offer before calling upstream", async () => {
  const endpoint = await startOfferEndpoint((_req, res) => res.end("{}"));
  const broker = await startBroker({ STREAM_OFFER_URL: endpoint.url });
  try {
    assert.equal((await postSession(broker.url, { type: "offer", sdp: "" })).status, 400);
    assert.equal((await postSession(broker.url, { type: "answer", sdp: "v=0 fake" })).status, 400);
    assert.equal((await postSession(broker.url, { sdp: "v=0 fake", provider: "nope" })).status, 400);

    const oversized = await postSession(broker.url, { type: "offer", sdp: "v=0\n".repeat(60_000) });
    assert.equal(oversized.status, 413);
    assert.match(oversized.payload.error, /too large/i);

    const wayTooLarge = await postSession(broker.url, { type: "offer", sdp: "x".repeat(300_000) });
    assert.equal(wayTooLarge.status, 413);
    assert.match(wayTooLarge.payload.error, /too large/i);

    const malformed = await fetch(`${broker.url}/api/stream/session`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: "{not json",
    });
    assert.equal(malformed.status, 400);
    assert.match((await malformed.json()).error, /json/i);

    assert.equal(endpoint.seen.length, 0, "bad offers must not reach the media host");
  } finally {
    await broker.close();
    await endpoint.close();
  }
});

test("generic provider forwards the offer and applies the answer", async () => {
  const endpoint = await startOfferEndpoint((_req, res) => {
    res.setHeader("content-type", "application/json");
    res.end(JSON.stringify({ answer: { type: "answer", sdp: "v=0 answer-sdp" }, sessionId: "abc123" }));
  });
  const broker = await startBroker({
    STREAM_OFFER_URL: endpoint.url,
    STREAM_OFFER_TOKEN: "bearer-value",
  });

  try {
    const { status, payload } = await postSession(broker.url, { type: "offer", sdp: "v=0 offer-sdp" });
    assert.equal(status, 200);
    assert.deepEqual(payload.answer, { type: "answer", sdp: "v=0 answer-sdp" });
    assert.equal(payload.provider, "generic");
    assert.equal(payload.sessionId, "abc123");

    const record = endpoint.seen[0];
    assert.equal(record.method, "POST");
    assert.equal(record.headers["content-type"], "application/json");
    assert.equal(record.headers.authorization, "Bearer bearer-value");
    assert.deepEqual(record.body, { type: "offer", sdp: "v=0 offer-sdp" });
  } finally {
    await broker.close();
    await endpoint.close();
  }
});

test("generic provider accepts the flat {sdp} response shape", async () => {
  const endpoint = await startOfferEndpoint((_req, res) => {
    res.setHeader("content-type", "application/json");
    res.end(JSON.stringify({ sdp: "v=0 flat-answer" }));
  });
  const broker = await startBroker({ STREAM_OFFER_URL: endpoint.url });
  try {
    const { status, payload } = await postSession(broker.url, { type: "offer", sdp: "v=0 offer" });
    assert.equal(status, 200);
    assert.equal(payload.answer.sdp, "v=0 flat-answer");
  } finally {
    await broker.close();
    await endpoint.close();
  }
});

test("generic provider maps upstream failures to readable errors", async () => {
  const failing = await startOfferEndpoint((_req, res) => {
    res.statusCode = 500;
    res.setHeader("content-type", "application/json");
    res.end(JSON.stringify({ error: "media host is out of capacity" }));
  });
  const empty = await startOfferEndpoint((_req, res) => {
    res.setHeader("content-type", "application/json");
    res.end(JSON.stringify({ ok: true }));
  });
  const broker = await startBroker({ STREAM_OFFER_URL: failing.url });
  const broker2 = await startBroker({ STREAM_OFFER_URL: empty.url });

  try {
    const failed = await postSession(broker.url, { type: "offer", sdp: "v=0 offer" });
    assert.equal(failed.status, 502);
    assert.match(failed.payload.error, /500/);
    assert.match(failed.payload.detail, /out of capacity/);

    const noAnswer = await postSession(broker2.url, { type: "offer", sdp: "v=0 offer" });
    assert.equal(noAnswer.status, 502);
    assert.match(noAnswer.payload.error, /no SDP answer/i);
  } finally {
    await broker.close();
    await broker2.close();
    await failing.close();
    await empty.close();
  }
});

test("session route rate limits per IP", async () => {
  const endpoint = await startOfferEndpoint((_req, res) => {
    res.setHeader("content-type", "application/json");
    res.end(JSON.stringify({ sdp: "v=0 ok" }));
  });
  const broker = await startBroker({ STREAM_OFFER_URL: endpoint.url });

  try {
    for (let i = 0; i < __test.SESSION_LIMIT_PER_IP; i += 1) {
      const { status } = await postSession(broker.url, { type: "offer", sdp: "v=0 offer" });
      assert.equal(status, 200, `request ${i + 1} should be allowed`);
    }
    const blocked = await postSession(broker.url, { type: "offer", sdp: "v=0 offer" });
    assert.equal(blocked.status, 429);
    assert.ok(Number(blocked.headers.get("retry-after")) >= 1);
    assert.equal(endpoint.seen.length, __test.SESSION_LIMIT_PER_IP);
  } finally {
    await broker.close();
    await endpoint.close();
  }
});

test("gamelift provider signs StartStreamSession and parses the answer", async () => {
  const calls = [];
  const fetchImpl = async (url, init) => {
    calls.push({ url: String(url), init });
    return new Response(
      JSON.stringify({
        Arn: "arn:aws:gameliftstreams:us-west-2:111122223333:streamsession/sg-1/s-1",
        Location: "us-west-2",
        Status: "ACTIVE",
        SignalResponse: JSON.stringify({ type: "answer", sdp: "v=0 gamelift-answer" }),
        WebSdkProtocolUrl: "https://example.invalid/sdk",
      }),
      { status: 201, headers: { "content-type": "application/json" } }
    );
  };

  const broker = await startBroker(
    {
      AWS_ACCESS_KEY_ID: "AKIDEXAMPLE",
      AWS_SECRET_ACCESS_KEY: "secret",
      AWS_REGION: "us-west-2",
      GAMELIFT_STREAMS_STREAM_GROUP: "sg-1",
      GAMELIFT_STREAMS_APPLICATION: "a-1",
      GAMELIFT_STREAMS_LOCATION: "us-east-1",
    },
    fetchImpl
  );

  try {
    const { status, payload } = await postSession(broker.url, { sdp: "v=0 offer" });
    assert.equal(status, 200);
    assert.equal(payload.provider, "gamelift");
    assert.equal(payload.answer.sdp, "v=0 gamelift-answer");
    assert.equal(payload.location, "us-west-2");
    assert.match(payload.sessionId, /^arn:aws:gameliftstreams:/);

    assert.equal(calls.length, 1);
    const [{ url, init }] = calls;
    assert.equal(
      url,
      "https://gameliftstreams.us-west-2.amazonaws.com/streamgroups/sg-1/streamsessions"
    );
    assert.equal(init.method, "POST");
    assert.equal(init.redirect, "error");
    assert.match(init.headers.authorization, /^AWS4-HMAC-SHA256 Credential=AKIDEXAMPLE\//);
    assert.match(init.headers.authorization, /\/us-west-2\/gameliftstreams\/aws4_request/);
    assert.ok(init.headers["x-amz-date"]);

    const body = JSON.parse(init.body);
    assert.equal(body.Protocol, "WebRTC");
    assert.equal(body.ApplicationIdentifier, "a-1");
    assert.deepEqual(JSON.parse(body.SignalRequest), { type: "offer", sdp: "v=0 offer" });
    assert.deepEqual(body.Locations, ["us-east-1"]);
    assert.equal(body.RoleArn, undefined);

    assert.ok(!JSON.stringify(payload).includes("secret"));
    assert.ok(!JSON.stringify(payload).includes("WebSdkProtocolUrl"));
  } finally {
    await broker.close();
  }
});

test("gamelift provider accepts a bare-SDP SignalResponse", async () => {
  const broker = await startBroker(
    {
      AWS_ACCESS_KEY_ID: "AKIDEXAMPLE",
      AWS_SECRET_ACCESS_KEY: "secret",
      AWS_REGION: "us-west-2",
      GAMELIFT_STREAMS_STREAM_GROUP: "sg-1",
      GAMELIFT_STREAMS_APPLICATION: "a-1",
    },
    async () => new Response(JSON.stringify({ SignalResponse: "v=0 bare-answer" }), { status: 201 })
  );

  try {
    const { status, payload } = await postSession(broker.url, { sdp: "v=0 offer" });
    assert.equal(status, 200);
    assert.equal(payload.answer.sdp, "v=0 bare-answer");
  } finally {
    await broker.close();
  }
});

test("gamelift provider surfaces AWS errors and timeouts", async () => {
  const env = {
    AWS_ACCESS_KEY_ID: "AKIDEXAMPLE",
    AWS_SECRET_ACCESS_KEY: "secret",
    AWS_REGION: "us-west-2",
    GAMELIFT_STREAMS_STREAM_GROUP: "sg-1",
    GAMELIFT_STREAMS_APPLICATION: "a-1",
  };

  const denied = await startBroker(
    env,
    async () => new Response(JSON.stringify({ message: "not authorized to perform StartStreamSession" }), { status: 403 })
  );
  const timeout = await startBroker(env, async () => {
    const error = new Error("timed out");
    error.name = "TimeoutError";
    throw error;
  });
  const noAnswer = await startBroker(
    env,
    async () => new Response(JSON.stringify({ Status: "ERROR", StatusReason: "placementTimeout" }), { status: 201 })
  );

  try {
    const deniedResult = await postSession(denied.url, { sdp: "v=0 offer" });
    assert.equal(deniedResult.status, 502);
    assert.match(deniedResult.payload.detail, /not authorized/);

    const timeoutResult = await postSession(timeout.url, { sdp: "v=0 offer" });
    assert.equal(timeoutResult.status, 504);

    const noAnswerResult = await postSession(noAnswer.url, { sdp: "v=0 offer" });
    assert.equal(noAnswerResult.status, 502);
    assert.match(noAnswerResult.payload.error, /no answer/i);
    assert.match(noAnswerResult.payload.error, /placementTimeout/);
  } finally {
    await denied.close();
    await timeout.close();
    await noAnswer.close();
  }
});

test("gamelift provider is preferred when both providers are configured", async () => {
  const endpoint = await startOfferEndpoint((_req, res) => {
    res.end(JSON.stringify({ sdp: "v=0 generic" }));
  });
  const broker = await startBroker(
    {
      STREAM_OFFER_URL: endpoint.url,
      AWS_ACCESS_KEY_ID: "AKIDEXAMPLE",
      AWS_SECRET_ACCESS_KEY: "secret",
      AWS_REGION: "us-west-2",
      GAMELIFT_STREAMS_STREAM_GROUP: "sg-1",
      GAMELIFT_STREAMS_APPLICATION: "a-1",
    },
    async (url, init) => {
      if (String(url).includes("gameliftstreams.")) {
        return new Response(JSON.stringify({ SignalResponse: JSON.stringify({ sdp: "v=0 gamelift" }) }), {
          status: 201,
        });
      }
      // The generic provider must still go over the real network path.
      return globalThis.fetch(url, init);
    }
  );

  try {
    const { payload } = await postSession(broker.url, { sdp: "v=0 offer" });
    assert.equal(payload.provider, "gamelift");
    assert.equal(endpoint.seen.length, 0);

    const forced = await postSession(broker.url, { sdp: "v=0 offer", provider: "generic" });
    assert.equal(forced.payload.provider, "generic");
    assert.equal(forced.payload.answer.sdp, "v=0 generic");
  } finally {
    await broker.close();
    await endpoint.close();
  }
});

test("rate limiter prunes expired keys instead of growing without bound", () => {
  let clock = 0;
  const take = __test.createLimiter({ limit: 2, windowMs: 1000, now: () => clock });

  for (let i = 0; i < 5001; i += 1) take(`ip-${i}`);
  assert.equal(take.size(), 5001, "one entry per address while its window is live");

  clock = 2000; // every recorded hit is now outside the window
  take("fresh");
  assert.equal(take.size(), 1, "expired keys are dropped on the next call");
});

test("900 HTTP session requests stay stable and hit the limiter exactly", async () => {
  const endpoint = await startOfferEndpoint((_req, res) => {
    res.setHeader("content-type", "application/json");
    res.end(JSON.stringify({ sdp: "v=0 ok" }));
  });
  const broker = await startBroker({ STREAM_OFFER_URL: endpoint.url });

  let allowed = 0;
  let limited = 0;
  let other = 0;

  try {
    for (let i = 0; i < 900; i += 1) {
      const response = await fetch(`${broker.url}/api/stream/session`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ type: "offer", sdp: `v=0 offer-${i}` }),
      });
      await response.arrayBuffer();
      if (response.status === 200) allowed += 1;
      else if (response.status === 429) limited += 1;
      else other += 1;
    }

    assert.equal(other, 0, "no request may fail for another reason");
    assert.equal(allowed, __test.SESSION_LIMIT_PER_IP);
    assert.equal(allowed + limited, 900);
    assert.equal(endpoint.seen.length, __test.SESSION_LIMIT_PER_IP, "blocked requests must not reach upstream");
  } finally {
    await broker.close();
    await endpoint.close();
  }
});

test("generic session creation survives 900 conversations", async () => {
  const config = {
    generic: { offerUrl: new URL("https://media.example.com/offer"), token: "t" },
  };
  const fetchImpl = async (_url, init) => {
    const sent = JSON.parse(init.body);
    return new Response(JSON.stringify({ sdp: `answer:${sent.sdp}` }), { status: 200 });
  };

  for (let i = 0; i < 900; i += 1) {
    const result = await __test.createGenericSession({
      config,
      offer: `offer-${i}`,
      fetchImpl,
    });
    assert.equal(result.sdp, `answer:offer-${i}`, `iteration ${i}`);
  }
});

/* ------------------------------------------------------- ICE configuration */

test("ICE defaults to public STUN and reports unusable configuration", () => {
  const defaults = readIceConfig("");
  assert.deepEqual(defaults.warnings, []);
  assert.ok(defaults.servers.length >= 1);
  for (const server of defaults.servers) {
    // The browser only accepts stun:/stuns:/turn:/turns: URLs.
    assert.match(String(server.urls), /^stun:[a-z0-9.-]+:\d+$/i);
  }

  const notJson = readIceConfig("{not json");
  assert.equal(notJson.servers.length, defaults.servers.length);
  assert.match(notJson.warnings[0], /not valid JSON/i);

  const turnWithoutCredentials = readIceConfig(
    JSON.stringify([{ urls: "turn:relay.example.com:3478" }, { urls: "http://example.com/nope" }])
  );
  assert.equal(turnWithoutCredentials.servers.length, 1);
  assert.match(turnWithoutCredentials.warnings.join(" "), /no username\/credential/i);
  assert.match(turnWithoutCredentials.warnings.join(" "), /1 entry .* ignored/i);

  const disabled = readIceConfig("[]");
  assert.deepEqual(disabled.servers, []);
  assert.match(disabled.warnings.join(" "), /No usable ICE server/i);

  // A configured TURN relay with credentials is kept verbatim.
  const turn = readIceConfig(
    JSON.stringify([{ urls: "turns:relay.example.com:5349", username: "u", credential: "c" }])
  );
  assert.deepEqual(turn.servers, [{ urls: "turns:relay.example.com:5349", username: "u", credential: "c" }]);
  assert.deepEqual(turn.warnings, []);
});

/* ------------------------------------------------------------- host relay */

test("host provider is off until both secrets are set, and leaks neither", async () => {
  const partial = await startBroker({ STREAM_HOST_TOKEN: "short" });
  try {
    const payload = await (await fetch(`${partial.url}/api/stream/providers`)).json();
    const host = payload.providers.find((provider) => provider.id === "host");
    assert.equal(host.configured, false);
    // `missingEnv` names unset variables; a set-but-too-short one is a warning.
    assert.deepEqual([...host.missingEnv], ["STREAM_ACCESS_CODE"]);
    assert.ok(payload.warnings.some((warning) => /STREAM_HOST_TOKEN is shorter/.test(warning)));
  } finally {
    await partial.close();
  }

  const configured = await startBroker(HOST_ENV);
  try {
    const payload = await (await fetch(`${configured.url}/api/stream/providers`)).json();
    const host = payload.providers.find((provider) => provider.id === "host");
    assert.equal(host.configured, true);
    assert.equal(host.input, "generic", "the viewer keys input forwarding off this capability");
    assert.deepEqual(host.missingEnv, []);
    assert.equal(payload.accessCodeRequired, true);

    const text = JSON.stringify(payload);
    assert.ok(!text.includes(HOST_ENV.STREAM_HOST_TOKEN));
    assert.ok(!text.includes(HOST_ENV.STREAM_ACCESS_CODE));
  } finally {
    await configured.close();
  }
});

test("host relay hands an offer to a parked host and applies its answer", async () => {
  const broker = await startBroker(HOST_ENV);
  try {
    // The host polls first, exactly like the PC bridge does.
    const parked = pollHost(broker.url);
    await delay(100);

    const session = postSession(broker.url, { type: "offer", sdp: "v=0 viewer-offer" }, ACCESS_HEADER);
    const polled = await parked;

    assert.equal(polled.status, 200);
    assert.equal(polled.body.sdp, "v=0 viewer-offer");
    assert.match(polled.body.id, /^[0-9a-f-]{36}$/);
    assert.ok(
      polled.body.iceServers.some((server) => /^stun:/i.test(String(server.urls))),
      "the answering peer needs the same ICE servers as the viewer"
    );

    assert.equal(await postAnswer(broker.url, { id: polled.body.id, sdp: "v=0 host-answer" }), 204);

    const result = await session;
    assert.equal(result.status, 200);
    assert.equal(result.payload.provider, "host");
    assert.equal(result.payload.answer.sdp, "v=0 host-answer");
    assert.equal(result.payload.sessionId, polled.body.id);
  } finally {
    await broker.close();
  }
});

test("host relay routes reject a missing or wrong host token", async () => {
  const broker = await startBroker(HOST_ENV);
  try {
    assert.equal((await pollHost(broker.url, {}, 1_000)).status, 401);
    assert.equal((await pollHost(broker.url, { authorization: "Bearer wrong-token-0123456789" }, 1_000)).status, 401);
    assert.equal(await postAnswer(broker.url, { id: "x", sdp: "v=0" }, {}), 401);
  } finally {
    await broker.close();
  }
});

test("host relay is unavailable when the server has no host token", async () => {
  const bare = await startBroker({});
  try {
    assert.equal((await pollHost(bare.url, HOST_AUTH, 1_000)).status, 503);
  } finally {
    await bare.close();
  }
});

test("viewer sessions are refused without the access code", async () => {
  const broker = await startBroker({ ...HOST_ENV, STREAM_HOST_ANSWER_TIMEOUT_MS: "200" });
  try {
    const denied = await postSession(broker.url, { type: "offer", sdp: "v=0 offer" });
    assert.equal(denied.status, 401);
    assert.equal(denied.payload.accessCodeRequired, true);

    const wrong = await postSession(
      broker.url,
      { type: "offer", sdp: "v=0 offer" },
      { "x-stream-access-code": "not-the-code" }
    );
    assert.equal(wrong.status, 401);

    // With the right code but no host polling, the offer expires as a timeout.
    const noHost = await postSession(broker.url, { type: "offer", sdp: "v=0 offer" }, ACCESS_HEADER);
    assert.equal(noHost.status, 504);
    assert.match(noHost.payload.error, /did not answer/i);
  } finally {
    await broker.close();
  }
});

test("host relay refuses a second viewer while one offer is in flight", async () => {
  const broker = await startBroker(HOST_ENV);
  try {
    const parked = pollHost(broker.url);
    await delay(100);

    const first = postSession(broker.url, { type: "offer", sdp: "v=0 first" }, ACCESS_HEADER);
    const polled = await parked;

    const second = await postSession(broker.url, { type: "offer", sdp: "v=0 second" }, ACCESS_HEADER);
    assert.equal(second.status, 409);
    assert.match(second.payload.error, /still answering/i);

    assert.equal(await postAnswer(broker.url, { id: polled.body.id, sdp: "v=0 first-answer" }), 204);
    assert.equal((await first).status, 200);
  } finally {
    await broker.close();
  }
});

test("host relay turns a host-side failure into a readable 502", async () => {
  const broker = await startBroker(HOST_ENV);
  try {
    const parked = pollHost(broker.url);
    await delay(100);
    const session = postSession(broker.url, { type: "offer", sdp: "v=0 offer" }, ACCESS_HEADER);
    const polled = await parked;

    assert.equal(
      await postAnswer(broker.url, { id: polled.body.id, error: "no capture is running" }),
      204
    );

    const result = await session;
    assert.equal(result.status, 502);
    assert.match(result.payload.error, /could not answer/i);
    assert.match(result.payload.error, /no capture is running/);
  } finally {
    await broker.close();
  }
});

test("host relay rejects an answer for an offer that already expired", async () => {
  const broker = await startBroker(HOST_ENV);
  try {
    const parked = pollHost(broker.url);
    await delay(100);
    const session = postSession(broker.url, { type: "offer", sdp: "v=0 offer" }, ACCESS_HEADER);
    const polled = await parked;

    assert.equal(await postAnswer(broker.url, { id: polled.body.id, sdp: "v=0 answer" }), 204);
    await session;

    // The same id cannot be answered twice.
    assert.equal(await postAnswer(broker.url, { id: polled.body.id, sdp: "v=0 answer-again" }), 409);
    assert.equal(await postAnswer(broker.url, { id: "not-an-offer", sdp: "v=0 answer" }), 409);
  } finally {
    await broker.close();
  }
});
