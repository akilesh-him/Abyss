import { test } from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import { brotliCompressSync, gzipSync } from "node:zlib";
import { readFile } from "node:fs/promises";
import { createPinnedFetch } from "../src/app-proxy.mjs";
import { MANIFEST_CATEGORIES, normalizeManifest } from "../static/os/os-app-runtime.mjs";
import {
  APP_PROXY_PATH,
  assertProxyTarget,
  isBlockedHost,
  proxyAppRequest,
  proxyPathFor,
  rewriteCss,
  rewriteHtml,
  targetFromAppProxy,
} from "../src/app-proxy-core.mjs";

test("store catalog ships installable Android APK packages", async () => {
  const catalog = JSON.parse(
    await readFile(new URL("../static/store/catalog.json", import.meta.url), "utf8"),
  );
  assert.ok(MANIFEST_CATEGORIES.includes("Android"));
  const android = catalog.apps.filter((app) => app.category === "Android");
  assert.ok(android.length >= 4, "expected a shelf of Android packages");
  assert.ok(android.some((app) => app.id === "app.fdroid.client"));

  // normalizeManifest resolves download URLs against the page it runs on.
  const previousLocation = globalThis.location;
  globalThis.location = { href: "https://abyss.test/" };
  try {
    for (const app of android) {
      assert.equal(app.type, "app", app.id);
      assert.ok(app.tags.includes("android"), app.id);
      const pkg = (app.downloads || []).find((download) => download.platform === "Android");
      assert.ok(pkg, app.id + " needs an Android download");
      assert.match(pkg.url, /^https:\/\/f-droid\.org\//, app.id);
      assert.match(pkg.file, /\.apk$/i, app.id);
      assert.equal(normalizeManifest(app, "catalog").category, "Android", app.id);
    }
  } finally {
    globalThis.location = previousLocation;
  }
});

test("app proxy passes binary package bodies through unchanged", async () => {
  const apk = new Uint8Array([0x50, 0x4b, 0x03, 0x04, 0x00, 0xff]);
  const result = await proxyAppRequest({
    target: "https://f-droid.org/F-Droid.apk",
    fetchImpl: async () =>
      new Response(apk, {
        status: 200,
        headers: { "content-type": "application/vnd.android.package-archive" },
      }),
  });
  assert.equal(result.status, 200);
  assert.deepEqual([...result.body], [...apk]);
  assert.equal(result.headers["content-type"], "application/vnd.android.package-archive");
});

test("app proxy distinguishes public hosts from local and private targets", () => {
  for (const host of [
    "localhost",
    "api.localhost",
    "127.0.0.1",
    "10.1.2.3",
    "172.16.0.1",
    "192.168.1.9",
    "169.254.169.254",
    "100.64.0.1",
    "0.0.0.0",
    "::1",
    "fd00::1",
    "fe80::1",
    "metadata.google.internal",
    "0x7f000001",
    "2130706433",
    // URL.hostname keeps IPv6 brackets; every one of these must still be caught.
    "[::1]",
    "[::]",
    "[0:0:0:0:0:0:0:1]",
    "[fd00::1]",
    "[fe80::1]",
    "[::ffff:127.0.0.1]",
    "[::7f00:1]",
    "[::ffff:7f00:1]",
  ]) {
    assert.equal(isBlockedHost(host), true, host);
  }
  for (const host of [
    "example.com",
    "en.m.wikipedia.org",
    "8.8.8.8",
    "2606:4700:4700::1111",
    "[2606:4700:4700::1111]",
  ])
    assert.equal(isBlockedHost(host), false, host);
});

test("app proxy paths round-trip and accept the query form", () => {
  const target = new URL("https://example.com/dir/page?q=one%20two");
  const path = proxyPathFor(target);
  assert.match(path, new RegExp("^" + APP_PROXY_PATH + "/"));
  assert.deepEqual(
    targetFromAppProxy(new URL(path, "https://abyss.example")).href,
    target.href,
  );
  assert.deepEqual(
    targetFromAppProxy(
      new URL(APP_PROXY_PATH + "?url=" + encodeURIComponent(target.href), "https://abyss.example"),
    ).href,
    target.href,
  );
  assert.throws(
    () => assertProxyTarget("http://127.0.0.1/private"),
    /Private, local and link-local/,
  );
  assert.throws(
    () => assertProxyTarget("http://[::1]/private"),
    /Private, local and link-local/,
  );
  assert.throws(() => assertProxyTarget("file:///etc/passwd"), /Only http and https/);
});

test("app proxy aborts oversized upstream bodies while streaming", async () => {
  let cancelled = false;
  const stream = new ReadableStream({
    start(controller) {
      controller.enqueue(new Uint8Array([1, 2, 3]));
      controller.enqueue(new Uint8Array([4, 5, 6]));
    },
    cancel() {
      cancelled = true;
    },
  });
  await assert.rejects(
    () =>
      proxyAppRequest({
        target: "https://example.com/big",
        maxBytes: 4,
        fetchImpl: async () =>
          new Response(stream, {
            status: 200,
            headers: { "content-type": "application/octet-stream" },
          }),
      }),
    /too large/,
  );
  assert.equal(cancelled, true, "the upstream stream should be cancelled");
});

test("theme entries go through the same URL validation as app entries", () => {
  const previousLocation = globalThis.location;
  globalThis.location = { href: "https://abyss.test/" };
  try {
    assert.throws(
      () =>
        normalizeManifest({
          id: "dev.test.theme",
          name: "Theme",
          type: "theme",
          entry: "javascript:alert(1)",
          theme: { variables: {} },
        }),
      /javascript: entries are not allowed/,
    );
    assert.equal(
      normalizeManifest({
        id: "dev.test.theme",
        name: "Theme",
        type: "theme",
        entry: "themes/x.css",
        theme: { variables: {} },
      }).entry,
      "themes/x.css",
    );
  } finally {
    globalThis.location = previousLocation;
  }
});

test("HTML and CSS rewriting keeps subresources on the proxy", () => {
  const target = new URL("https://example.com/dir/page");
  const html = rewriteHtml(
    '<html><head><base href="https://example.com/"><meta http-equiv="Content-Security-Policy" content="frame-ancestors none"><link href="/style.css" rel="stylesheet"></head>' +
      '<body><a href="/next">Next</a><img src="image.png" srcset="image.png 1x, /large.png 2x">' +
      '<div style="background:url(../bg.png)"></div><style>.x{background:url("./x.png")}</style></body></html>',
    target,
  );
  assert.doesNotMatch(html, /<base\b/i);
  assert.doesNotMatch(html, /http-equiv="Content-Security-Policy"/i);
  assert.match(html, new RegExp(APP_PROXY_PATH + "/[A-Za-z0-9_-]+/style\\.css"));
  assert.match(html, new RegExp(APP_PROXY_PATH + "/[A-Za-z0-9_-]+/next"));
  assert.match(html, new RegExp(APP_PROXY_PATH + "/[A-Za-z0-9_-]+/dir/image\\.png"));
  assert.match(html, new RegExp(APP_PROXY_PATH + "/[A-Za-z0-9_-]+/large\\.png"));
  assert.match(html, new RegExp(APP_PROXY_PATH + "/[A-Za-z0-9_-]+/bg\\.png"));
  assert.match(html, /os\/os-sdk\.js/);
  assert.match(html, /__abyssProxyResolve/);
  assert.match(
    rewriteCss('@import "theme.css"; .x{background:url(/a.png)}', target),
    new RegExp(APP_PROXY_PATH + "/[A-Za-z0-9_-]+/(?:dir/)?(theme\\.css|a\\.png)"),
  );

  // Quoted CSS URLs may contain a closing paren; it must not end the match.
  assert.match(
    rewriteCss('.x{background:url("img/(1).png")}', target),
    new RegExp(APP_PROXY_PATH + "/[A-Za-z0-9_-]+/dir/img/\\(1\\)\\.png"),
  );

  // meta refresh keeps its delay and only the URL is proxied.
  assert.match(
    rewriteHtml('<meta http-equiv="refresh" content="0; url=/next">', target),
    /content="0; url=\/api\/app-proxy\/[A-Za-z0-9_-]+\/next"/,
  );

  // Unquoted srcset values are rewritten too.
  assert.match(
    rewriteHtml("<img srcset=bare.png>", target),
    /srcset="\/api\/app-proxy\/[A-Za-z0-9_-]+\/dir\/bare\.png"/,
  );

  // Non-web schemes are left alone.
  assert.match(
    rewriteHtml('<a href="vbscript:msgbox(1)">x</a>', target),
    /href="vbscript:msgbox\(1\)"/,
  );

  // Data URLs contain commas; splitting naively on "," would corrupt them.
  const dataSrcset = rewriteHtml(
    '<img srcset="data:image/png;base64,AAAA 1x, pic.png 2x">',
    target,
  );
  assert.match(dataSrcset, /srcset="data:image\/png;base64,AAAA 1x, \/api\/app-proxy\//);
});

test("proxy responses strip frame blockers and rewrite redirects", async () => {
  const result = await proxyAppRequest({
    target: "https://example.com/",
    fetchImpl: async () =>
      new Response("<html><body><a href='/next'>Next</a></body></html>", {
        status: 200,
        headers: {
          "content-type": "text/html; charset=utf-8",
          "x-frame-options": "DENY",
          "content-security-policy": "frame-ancestors 'none'",
          "cross-origin-opener-policy": "same-origin",
          "set-cookie": "private=1",
        },
      }),
  });
  assert.equal(result.status, 200);
  assert.equal(result.headers["X-Frame-Options"], undefined);
  assert.equal(result.headers["Content-Security-Policy"], undefined);
  assert.equal(result.headers["Cross-Origin-Opener-Policy"], undefined);
  assert.equal(result.headers["Set-Cookie"], undefined);
  assert.equal(result.headers["Access-Control-Allow-Origin"], "*");
  assert.match(new TextDecoder().decode(result.body), /\/api\/app-proxy\//);

  const redirect = await proxyAppRequest({
    target: "https://example.com/old",
    fetchImpl: async () =>
      new Response(null, {
        status: 302,
        headers: { location: "https://example.com/new" },
      }),
  });
  assert.equal(redirect.status, 302);
  assert.match(redirect.headers.Location, new RegExp("^" + APP_PROXY_PATH + "/"));

  const refresh = await proxyAppRequest({
    target: "https://example.com/",
    fetchImpl: async () =>
      new Response("plain", {
        status: 200,
        headers: { "content-type": "text/plain", refresh: "0; url=/next" },
      }),
  });
  assert.match(refresh.headers["refresh"], new RegExp(APP_PROXY_PATH + "/"));

  const quotedRefresh = await proxyAppRequest({
    target: "https://example.com/",
    fetchImpl: async () =>
      new Response("plain", {
        status: 200,
        headers: {
          "content-type": "text/plain",
          refresh: '0; url="https://example.com/a;b"',
        },
      }),
  });
  assert.match(quotedRefresh.headers["refresh"], /\/a;b"$/);
});

test("pinned proxy fetch only uses validated addresses and decompresses gzip", async () => {
  const server = http.createServer((request, response) => {
    response.writeHead(200, {
      "content-type": "text/html",
      "content-encoding": "gzip",
    });
    response.end(gzipSync("<html><body>pinned</body></html>"));
  });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const port = server.address().port;
  try {
    const fetchImpl = createPinnedFetch(
      [{ address: "127.0.0.1", family: 4 }],
      "127.0.0.1",
    );
    const response = await fetchImpl(new URL("http://127.0.0.1:" + port + "/"), {
      headers: new Headers(),
      method: "GET",
      signal: AbortSignal.timeout(5000),
    });
    assert.equal(response.status, 200);
    assert.equal(await response.text(), "<html><body>pinned</body></html>");
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
});

test("pinned proxy fetch unwinds stacked content encodings in reverse", async () => {
  const payload = "<html><body>stacked</body></html>";
  /* "gzip, br" means gzip first, then brotli, so decoding is br then gzip. */
  const body = brotliCompressSync(gzipSync(payload));
  const server = http.createServer((request, response) => {
    response.writeHead(200, {
      "content-type": "text/html",
      "content-encoding": "gzip, br",
    });
    response.end(body);
  });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const port = server.address().port;
  try {
    const fetchImpl = createPinnedFetch(
      [{ address: "127.0.0.1", family: 4 }],
      "127.0.0.1",
    );
    const response = await fetchImpl(new URL("http://127.0.0.1:" + port + "/"), {
      headers: new Headers(),
      method: "GET",
      signal: AbortSignal.timeout(5000),
    });
    assert.equal(response.status, 200);
    assert.equal(await response.text(), payload);
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
});

test("pinned proxy fetch leaves unknown encodings untouched", async () => {
  const payload = "plain body";
  const server = http.createServer((request, response) => {
    response.writeHead(200, {
      "content-type": "text/plain",
      "content-encoding": "gzip, zstd",
    });
    response.end(gzipSync(payload));
  });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const port = server.address().port;
  try {
    const fetchImpl = createPinnedFetch(
      [{ address: "127.0.0.1", family: 4 }],
      "127.0.0.1",
    );
    const response = await fetchImpl(new URL("http://127.0.0.1:" + port + "/"), {
      headers: new Headers(),
      method: "GET",
      signal: AbortSignal.timeout(5000),
    });
    assert.equal(response.status, 200);
    assert.deepEqual(Buffer.from(await response.arrayBuffer()), gzipSync(payload));
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
});

test("pinned proxy fetch refuses a hostname it did not validate", async () => {
  const fetchImpl = createPinnedFetch(
    [{ address: "127.0.0.1", family: 4 }],
    "127.0.0.1",
  );
  await assert.rejects(
    fetchImpl(new URL("http://not-validated.invalid/"), {
      signal: AbortSignal.timeout(2000),
    }),
    /unexpected host/i,
  );
});
