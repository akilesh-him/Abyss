import { chromium } from "playwright";

const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
const errors = [];
page.on("pageerror", (e) => errors.push(String(e)));
await page.goto("http://127.0.0.1:5199/", { waitUntil: "domcontentloaded" });
await page.waitForTimeout(1500);

const results = {};
results.desktop = await page.evaluate(() =>
  Array.from(document.querySelectorAll("#abyss-desktop-icons [data-desk]")).map((b) => ({
    id: b.getAttribute("data-desk"),
    label: b.querySelector(".abyss-desk-label")?.textContent,
    title: b.getAttribute("title"),
    img: b.querySelector("img")?.getAttribute("src"),
  })),
);

// Open VS Code from dock
await page.locator('#abyss-dock [data-dock="code"]').click();
await page.waitForTimeout(500);
results.vscodeSrc = await page.evaluate(() => document.querySelector(".os-vscode-frame")?.getAttribute("src"));
await page.evaluate(() => window.OSWindows.close("app:studio"));
await page.waitForTimeout(300);

// Open Chrome from desktop
await page.locator('#abyss-desktop-icons [data-desk="chrome"]').click();
await page.waitForTimeout(1200);
results.chrome = await page.evaluate(() => {
  const w = document.querySelector("#chrome-screen")?.closest(".os-window");
  return {
    title: w?.querySelector(".os-window-title")?.textContent,
    input: w?.querySelector("#chrome-url-bar")?.value,
    hasEngine: !!w?.querySelector(".os-chrome-engine"),
    engine: w?.querySelector(".os-chrome-engine")?.value,
    engineOptions: w ? Array.from(w.querySelectorAll(".os-chrome-engine option")).map((o) => o.value) : [],
    frameSrc: w?.querySelector("#chrome-screen")?.getAttribute("src"),
  };
});
// Search through input
await page.locator("#chrome-url-bar").fill("ubuntu 20.04");
await page.locator("#chrome-url-bar").press("Enter");
await page.waitForTimeout(500);
results.afterSearch = await page.evaluate(() => ({
  value: document.querySelector("#chrome-url-bar").value,
  stored: localStorage.getItem("chrome-url"),
}));

await page.screenshot({ path: "tmp/final-desktop-new.png" });
await page.evaluate(() => window.OSWindows.close("app:chrome"));
await page.waitForTimeout(300);
await page.screenshot({ path: "tmp/final-desktop-icons.png" });

console.log(JSON.stringify(results, null, 2));
console.log("errors:", errors);
await browser.close();
