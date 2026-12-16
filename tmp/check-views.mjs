import { chromium } from 'playwright';

const base = process.argv[2];
const routes = ['home', 'ai', 'apps', 'movies', 'music', 'chat', 'desktops', 'firefox', 'settings', 'billing', 'account', 'search', 'vms', 'roblox', 'games', 'arcade'];
const browser = await chromium.launch();
const page = await browser.newPage();
await page.goto(base + '/index.html', { waitUntil: 'domcontentloaded', timeout: 90000 });
await page.waitForTimeout(2000);
const results = [];
for (const r of routes) {
  await page.evaluate((h) => { location.hash = h; }, r);
  await page.waitForTimeout(1200);
  const info = await page.evaluate(() => {
    const shown = [...document.querySelectorAll('section.view')].filter((s) => !s.hidden).map((s) => s.id);
    return { shown, hash: location.hash };
  });
  results.push({ route: r, ...info });
}
console.log(JSON.stringify(results, null, 1));
await browser.close();
