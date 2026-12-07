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
import { __test, createStreamRouter, parseIceServers } from "../src/stream-broker.js";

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

async function postSession(base, body) {
  const response = await fetch(`${base}/api/stream/session`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
  const payload = await response.json().catch(() => null);
  return { status: response.status, payload, headers: response.headers };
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
