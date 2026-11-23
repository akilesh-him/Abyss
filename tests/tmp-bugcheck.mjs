import http from "node:http";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { chromium } from "playwright";

const ROOT = process.cwd();
const MIME = { ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".mjs": "text/javascript; charset=utf-8", ".css": "text/css; charset=utf-8", ".json": "application/json", ".svg": "image/svg+xml", ".png": "image/png" };
const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, "http://localhost");
  let file = path.join(ROOT, decodeURIComponent(url.pathname));
  if (url.pathname === "/") file = path.join(ROOT, "index.html");
  try {
    const body = await readFile(file);
    res.writeHead(200, { "content-type": MIME[path.extname(file)] || "application/octet-stream" });
    res.end(body);
  } catch {
    res.writeHead(404).end("nope");
  }
});
await new Promise((resolve) => server.listen(0, resolve));
const port = server.address().port;
const base = "http://localhost:" + port;

const browser = await chromium.launch();
const stub = () => {
  window.enterUBGMain = () => {};
  window.__opened = [];
  window.open = (href) => { window.__opened.push(href); return null; };
  window.UBG_SUPABASE = {
    auth: {
      signInWithPassword: async () => ({}),
      signUp: async () => ({}),
      signOut: async () => ({}),
      getSession: async () => ({ data: { session: null }, error: null }),
      onAuthStateChange: () => ({ data: { subscription: { unsubscribe() {} } } }),
    },
  };
  try { localStorage.setItem("stash_layout", "home"); } catch {}
};

/* 1. account-sync module URL */
{
  const page = await browser.newPage();
  const seen = [];
  page.on("request", (req) => { if (/account-sync/.test(req.url())) seen.push(new URL(req.url()).pathname); });
  page.on("pageerror", (error) => console.log("pageerror:", error.message));
  await page.addInitScript(stub);
  await page.route("**/*", (route) => {
    const host = new URL(route.request().url()).hostname;
    return host === "localhost" ? route.continue() : route.abort();
  });
  await page.goto(base + "/", { waitUntil: "domcontentloaded" });
  await page.waitForTimeout(1500);
  console.log("account-sync requests:", JSON.stringify(seen));
  await page.close();
}

/* 2. No Ads toggle */
{
  const page = await browser.newPage();
  await page.clock.install();
  await page.addInitScript(stub);
  await page.route("**/*", (route) => {
    const host = new URL(route.request().url()).hostname;
    return host === "localhost" ? route.continue() : route.abort();
  });
  await page.goto(base + "/", { waitUntil: "domcontentloaded" });
  await page.waitForTimeout(500);

  const toggleState = () => page.evaluate(() => {
    const box = document.getElementById("toggle-no-nsfw");
    return { label: box ? box.closest("label").innerText.split("\n")[0] : null, checked: box && box.checked };
  });
  console.log("default toggle:", JSON.stringify(await toggleState()));

  await page.clock.fastForward(61000);
  await page.mouse.click(5, 5);
  await page.waitForTimeout(200);
  console.log("ads on → opened:", JSON.stringify(await page.evaluate(() => window.__opened)));

  // Turn ads off, wait a fresh interval, click again.
  await page.evaluate(() => {
    const store = window.UBGStore;
    const state = store.get();
    state.settings = state.settings || {};
    state.settings.noNsfwContent = true;
    store.save();
    window.__opened = [];
  });
  await page.clock.fastForward(61000);
  await page.mouse.click(5, 5);
  await page.waitForTimeout(200);
  console.log("ads off → opened:", JSON.stringify(await page.evaluate(() => window.__opened)));

  await page.evaluate(() => {
    const store = window.UBGStore;
    const state = store.get();
    state.settings.noNsfwContent = false;
    store.save();
    window.__opened = [];
  });
  await page.clock.fastForward(61000);
  await page.mouse.click(5, 5);
  await page.waitForTimeout(200);
  console.log("ads re-enabled → opened:", JSON.stringify(await page.evaluate(() => window.__opened)));
  await page.close();
}

await browser.close();
server.close();
