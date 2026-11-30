import { chromium } from "playwright";
import path from "node:path";

const file = "file://" + path.resolve("dist/standalone.html").replace(/\\/g, "/");
const browser = await chromium.launch({ args: ["--no-sandbox", "--disable-dev-shm-usage"] });
const page = await browser.newPage();

const origins = new Map();
page.on("request", (r) => {
  try {
    const u = new URL(r.url());
    if (!u.protocol.startsWith("http")) return;
    origins.set(u.origin, (origins.get(u.origin) || 0) + 1);
    if (/r\.bing\.com/.test(u.host)) {
      r.response().then((res) => console.log("  direct-sub:", r.resourceType(), u.pathname.slice(0, 40), "status=" + (res ? res.status() : "none")), () => console.log("  direct-sub:", r.resourceType(), u.pathname.slice(0, 40), "failed:", r.failure()?.errorText));
    }
  } catch {}
});
page.on("websocket", (ws) => console.log("WEBSOCKET:", ws.url().slice(0, 70)));
page.on("requestfailed", (r) => {
  if (/r\.bing\.com/.test(r.url())) console.log("  failed:", r.resourceType(), r.failure()?.errorText);
});
page.on("requestfinished", (r) => {
  if (/r\.bing\.com/.test(r.url())) console.log("  finished:", r.resourceType());
});
page.on("console", (m) => {
  const t = m.text();
  if (/wisp|epoxy|relay|server/i.test(t)) console.log("console:", t.slice(0, 180));
});

await page.route("**/api/app-proxy/**", (route) => route.abort());

await page.goto(file);
await page.evaluate(() => { location.hash = "browser"; });
await page.waitForTimeout(400);
await page.evaluate(() => window.UBGBrowserInit?.());
await page.waitForTimeout(1000);

for (const target of ["https://www.google.com/search?q=hi"]) {
  origins.clear();
  await page.evaluate((t) => window.SlipstreamBrowser.go(t), target);
  await page.waitForTimeout(20000);
  console.log("\n=== " + target);
  console.log("address:", await page.evaluate(() => document.querySelector("#browser-address")?.value));
  for (const [o, n] of [...origins.entries()].sort((a, b) => b[1] - a[1]).slice(0, 8))
    console.log("  " + n.toString().padStart(4) + "  " + o);
  const frame = page.frames().find((f) => f.url() === "about:srcdoc");
  console.log("  frame:", frame ? (await frame.evaluate(() => document.body.innerText.slice(0, 200).replace(/\n+/g, " | "))) : "(none)");
}
await browser.close();
