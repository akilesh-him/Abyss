import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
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
  ]) {
    assert.equal(isBlockedHost(host), true, host);
  }
  for (const host of ["example.com", "en.m.wikipedia.org", "8.8.8.8", "2606:4700:4700::1111"])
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
  assert.throws(() => assertProxyTarget("file:///etc/passwd"), /Only http and https/);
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
});
