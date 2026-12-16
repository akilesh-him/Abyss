import { chromium } from 'playwright';

const base = process.argv[2];
const browser = await chromium.launch();
const page = await browser.newPage();
const errors = [];
page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text().slice(0, 200)); });
page.on('pageerror', (e) => errors.push('pageerror: ' + String(e).slice(0, 200)));
const bad = [];
page.on('response', (r) => { if (r.status() >= 400) bad.push(r.status() + ' ' + r.url().slice(0, 160)); });

await page.goto(base + '/index.html#v-ai', { waitUntil: 'domcontentloaded', timeout: 90000 });
await page.waitForTimeout(6000);

const state = await page.evaluate(() => ({
  title: document.title,
  view: (document.querySelector('.view.active') || {}).id || null,
  aiVisible: !!document.querySelector('#v-ai') && getComputedStyle(document.querySelector('#v-ai')).display !== 'none',
  composer: !!document.querySelector('#v-ai textarea, #v-ai [contenteditable="true"]'),
  usage: (document.querySelector('#ai-usage-status') || {}).textContent || null,
  supabase: !!window.UBG_SUPABASE,
}));

console.log(JSON.stringify({ state, bad: bad.slice(0, 15), errors: errors.slice(0, 10) }, null, 2));
await browser.close();
