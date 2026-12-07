/*
 * AWS Signature Version 4 for the JSON/REST APIs the shell talks to directly
 * (Amazon GameLift Streams). This is deliberately a signer, not an SDK: the
 * shell only needs one operation, and shipping @aws-sdk/client-gameliftstreams
 * into a browser-facing Node process would pull in far more than that.
 *
 * Reference: "Signature Version 4 signing process" and "Task 2: Create a
 * canonical request" in the AWS IAM documentation.
 * https://docs.aws.amazon.com/IAM/latest/UserGuide/create-signed-request.html
 */
import crypto from "node:crypto";

const ALGORITHM = "AWS4-HMAC-SHA256";

/** Hex SHA-256 of a UTF-8 string. */
export function sha256Hex(data) {
  return crypto.createHash("sha256").update(data, "utf8").digest("hex");
}

function hmac(key, data) {
  return crypto.createHmac("sha256", key).update(data, "utf8").digest();
}

/**
 * AWS's four-step key derivation:
 * kDate = HMAC("AWS4" + secret, datestamp), then region, service, "aws4_request".
 */
export function deriveSigningKey(secretAccessKey, datestamp, region, service) {
  const kDate = hmac(`AWS4${secretAccessKey}`, datestamp);
  const kRegion = hmac(kDate, region);
  const kService = hmac(kRegion, service);
  return hmac(kService, "aws4_request");
}

/**
 * RFC 3986 encoding. encodeURIComponent leaves !'()* alone, which SigV4 does
 * not; query keys and values must escape them.
 */
export function uriEncode(value, encodeSlash = true) {
  let out = encodeURIComponent(value).replace(/[!'()*]/g, (char) =>
    `%${char.charCodeAt(0).toString(16).toUpperCase()}`
  );
  if (encodeSlash) out = out.replace(/%2F/g, "%2F");
  else out = out.replace(/%2F/g, "/");
  return out;
}

/** `20150830T123600Z` (ISO 8601 basic) and the `20150830` datestamp. */
export function amzDates(date = new Date()) {
  const amzDate = `${date.toISOString().replace(/[-:]/g, "").split(".")[0]}Z`;
  return { amzDate, datestamp: amzDate.slice(0, 8) };
}

function canonicalQueryString(url) {
  const pairs = [...url.searchParams.entries()].map(([key, value]) => [
    uriEncode(key),
    uriEncode(value),
  ]);
  pairs.sort((a, b) => (a[0] === b[0] ? (a[1] < b[1] ? -1 : 1) : a[0] < b[0] ? -1 : 1));
  return pairs.map(([key, value]) => `${key}=${value}`).join("&");
}

function canonicalUri(url) {
  const path = url.pathname || "/";
  return path.split("/").map((segment) => uriEncode(segment, false)).join("/");
}

/**
 * Sign a request in place. Returns a new header map (lowercase keys) that
 * includes `host`, `x-amz-date`, any caller headers, the session token when one
 * is present, and `authorization`. The caller must send exactly these headers
 * and the same body, or the signature will not verify.
 */
export function signRequest({
  method,
  url,
  headers = {},
  body = "",
  credentials,
  region,
  service,
  date = new Date(),
}) {
  if (!credentials?.accessKeyId || !credentials?.secretAccessKey) {
    throw new Error("SigV4 signing needs an access key id and a secret access key");
  }

  const { amzDate, datestamp } = amzDates(date);
  const target = url instanceof URL ? url : new URL(url);

  const all = { ...headers, host: target.host, "x-amz-date": amzDate };
  if (credentials.sessionToken) all["x-amz-security-token"] = credentials.sessionToken;

  const entries = Object.entries(all)
    .filter(([, value]) => value !== undefined && value !== null)
    .map(([key, value]) => [key.toLowerCase().trim(), String(value).trim().replace(/\s+/g, " ")])
    .sort((a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0));

  const canonicalHeaders = entries.map(([key, value]) => `${key}:${value}\n`).join("");
  const signedHeaders = entries.map(([key]) => key).join(";");
  const payloadHash = sha256Hex(body);

  const canonicalRequest = [
    method.toUpperCase(),
    canonicalUri(target),
    canonicalQueryString(target),
    canonicalHeaders,
    signedHeaders,
    payloadHash,
  ].join("\n");

  const scope = `${datestamp}/${region}/${service}/aws4_request`;
  const stringToSign = [ALGORITHM, amzDate, scope, sha256Hex(canonicalRequest)].join("\n");
  const signature = hmac(deriveSigningKey(credentials.secretAccessKey, datestamp, region, service), stringToSign).toString("hex");

  return {
    ...Object.fromEntries(entries),
    authorization: `${ALGORITHM} Credential=${credentials.accessKeyId}/${scope}, SignedHeaders=${signedHeaders}, Signature=${signature}`,
  };
}
