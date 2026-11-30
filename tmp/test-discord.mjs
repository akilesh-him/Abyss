import { chromium } from "playwright";

const browser = await chromium.launch({ channel: "chrome", headless: true });
const page = await browser.newPage();
page.on("pageerror", (error) => console.log("pageerror:", error.message));
page.on("console", (message) => {
  if (message.type() === "error") console.log("console:", message.text().slice(0, 160));
});
await page.goto("https://abyss-cc.web.app/", { waitUntil: "domcontentloaded" });
console.log("open fn:", await page.evaluate(() => typeof window.SlipstreamBrowser?.open));

await page.evaluate(() => {
  document.getElementById("discord-sign-proxy").click();
});
for (const wait of [3000, 5000, 7000]) {
  await page.waitForTimeout(wait);
  const state = await page.evaluate(() => ({
    hash: location.hash,
    status: document.getElementById("browser-status")?.textContent || "",
    address: document.getElementById("browser-address")?.value || "",
    frames: [...document.querySelectorAll("#v-browser iframe")].map((frame) => frame.getAttribute("src") || ""),
  }));
  console.log(wait, JSON.stringify(state));
}
await browser.close();
