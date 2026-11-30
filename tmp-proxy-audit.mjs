import { chromium } from "playwright";
import path from "node:path";

const file = "file://" + path.resolve("dist/standalone.html").replace(/\\/g, "/");
const browser = await chromium.launch({ args: ["--no-sandbox", "--disable-dev-shm-usage"] });
const page = await browser.newPage();

const seen = new Map();
page.on("request", (r) => {
  try {
    const u = new URL(r.url());
    if (u.protocol.startsWith("http")) seen.set(u.origin, (seen.get(u.origin) || 0) + 1);
  } catch {}
});
page.on("websocket", (ws) => console.log("WEBSOCKET:", ws.url()));

await page.goto(file);
await page.evaluate(() => { location.hash = "browser"; });
await page.waitForTimeout(400);
await page.evaluate(() => window.UBGBrowserInit?.());
await page.waitForTimeout(1000);

for (const target of ["https://example.com", "https://en.wikipedia.org/wiki/Abyss"]) {
  seen.clear();
  await page.evaluate((t) => window.SlipstreamBrowser.go(t), target);
  await page.waitForTimeout(12000);
  console.log("\n=== " + target);
  console.log("address:", await page.evaluate(() => document.querySelector("#browser-address")?.value));
  for (const [origin, n] of [...seen.entries()].sort((a, b) => b[1] - a[1]).slice(0, 12)) {
    console.log("  " + n.toString().padStart(4) + "  " + origin);
  }
  const frame = page.frames().find((f) => f.url() === "about:srcdoc");
  if (frame) {
    const m = await frame.evaluate(() => ({
      text: document.body.innerText.slice(0, 160).replace(/\n+/g, " | "),
      imgs: [...document.images].slice(0, 3).map((i) => i.src.slice(0, 90)),
      links: [...document.links].slice(0, 3).map((a) => a.href.slice(0, 90)),
    }));
    console.log("  frame:", m.text);
    console.log("  img:", m.imgs);
    console.log("  link:", m.links);
  } else console.log("  (no srcdoc frame)");
}
await browser.close();
