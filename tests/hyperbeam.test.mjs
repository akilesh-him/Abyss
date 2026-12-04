import assert from "node:assert/strict";
import test from "node:test";
import { hyperbeamMode, hyperbeamStatus, normalizeStartUrl } from "../src/hyperbeam.mjs";

const keys = { HYPERBEAM_API_KEY_TEST: "sk_test_value", HYPERBEAM_API_KEY_LIVE: "sk_live_value" };

test("localhost requests use the test key and the deployed site uses the live key", () => {
  assert.equal(hyperbeamMode("localhost:8080", keys), "test");
  assert.equal(hyperbeamMode("127.0.0.1:5186", keys), "test");
  assert.equal(hyperbeamMode("[::1]:8080", keys), "test");
  assert.equal(hyperbeamMode("slipstream-fr.duckdns.org", keys), "live");
  assert.equal(hyperbeamStatus("127.0.0.1:8080", keys).configured, true);
  assert.equal(hyperbeamStatus("slipstream-fr.duckdns.org", { HYPERBEAM_API_KEY_TEST: "sk_test_value" }).configured, false);
});

test("HYPERBEAM_MODE forces one key mode", () => {
  assert.equal(hyperbeamMode("slipstream-fr.duckdns.org", { ...keys, HYPERBEAM_MODE: "test" }), "test");
  assert.equal(hyperbeamMode("localhost", { ...keys, HYPERBEAM_MODE: "live" }), "live");
  assert.equal(hyperbeamMode("localhost", { ...keys, HYPERBEAM_MODE: "nonsense" }), "test");
});

test("start URLs are normalized to a single https address", () => {
  assert.equal(normalizeStartUrl("poki.com"), "https://poki.com/");
  assert.equal(normalizeStartUrl(" https://poki.com/games?a=1 "), "https://poki.com/games?a=1");
  assert.equal(normalizeStartUrl(""), "https://poki.com/");
});

test("start URLs cannot point at other schemes, credentials or private hosts", () => {
  assert.throws(() => normalizeStartUrl("javascript:alert(1)"), /Only http and https/);
  assert.throws(() => normalizeStartUrl("file:///etc/passwd"), /Only http and https/);
  assert.throws(() => normalizeStartUrl("https://user:pass@poki.com/"), /credentials/);
  assert.throws(() => normalizeStartUrl("http://127.0.0.1:8080/"), /private network/);
  assert.throws(() => normalizeStartUrl("http://192.168.1.4/"), /private network/);
  assert.throws(() => normalizeStartUrl("http://10.0.0.5/"), /private network/);
  assert.throws(() => normalizeStartUrl("http://localhost:3000/"), /private network/);
  assert.throws(() => normalizeStartUrl("http://169.254.169.254/latest/meta-data"), /private network/);
  assert.throws(() => normalizeStartUrl("x".repeat(2100)), /too long/);
});
