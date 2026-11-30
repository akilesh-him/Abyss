import { chromium } from "playwright";
import path from "node:path";

const file = "file://" + path.resolve("dist/standalone.html").replace(/\\/g, "/");
const browser = await chromium.launch({ args: ["--no-sandbox", "--disable-dev-shm-usage"] });
const page = await browser.newPage();
page.on("requestfailed", (r) => {
  if (!/abyss|supabase/.test(r.url()))
    console.log("failed:", r.resourceType(), r.failure()?.errorText, r.url().slice(0, 60));
});
await page.route("**/api/app-proxy/**", (r) => r.abort());
await page.goto(file);
await page.evaluate(() => { location.hash = "browser"; });
await page.waitForTimeout(400);
await page.evaluate(() => window.UBGBrowserInit?.());
await page.waitForTimeout(800);
await page.evaluate(() => window.SlipstreamBrowser.go("https://en.wikipedia.org/wiki/Abyss"));
await page.waitForTimeout(20000);
const frame = page.frames().find((f) => f.url() === "about:srcdoc");
console.log("address:", await page.evaluate(() => document.querySelector("#browser-address")?.value));
console.log(await frame.evaluate(() => {
  const imgs = [...document.images];
  return {
    text: document.body.innerText.slice(0, 120).replace(/\n+/g, " | "),
    images: imgs.length,
    loadedData: imgs.filter((i) => i.complete && i.naturalWidth > 0).length,
    sample: imgs.slice(0, 2).map((i) => i.src.slice(0, 40)),
  };
}));
await browser.close();
