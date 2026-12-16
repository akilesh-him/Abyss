import { chromium } from 'playwright';

const URL = process.env.TEST_URL || 'http://127.0.0.1:5199/';
const results = [];
const ok = (name, cond, detail = '') => {
  results.push({ name, pass: !!cond, detail });
  console.log(`${cond ? 'PASS' : 'FAIL'} ${name}${detail ? ' :: ' + detail : ''}`);
};
const closeEnough = (a, b, tol = 1.2) => Math.abs(a - b) <= tol;
const boxesEqual = (a, b, tol = 1.2) => a.length === b.length && a.every((v, i) => closeEnough(v, b[i], tol));

const browser = await chromium.launch({ headless: true });
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
const pageErrors = [];
page.on('pageerror', (e) => pageErrors.push(e.message));

await page.goto(URL, { waitUntil: 'domcontentloaded' });
await page.waitForTimeout(2000);
await page.screenshot({ path: 'tmp/final-desktop.png' });

// ---------- Desktop ----------
const desk = await page.evaluate(() => {
  const box = (el) => { const r = el.getBoundingClientRect(); return [r.left, r.top, r.width, r.height].map((v) => Math.round(v * 10) / 10); };
  return {
    top: box(document.querySelector('#abyss-topbar')),
    dock: box(document.querySelector('#abyss-dock')),
    menu: getComputedStyle(document.querySelector('#abyss-menubar')).display,
    island: getComputedStyle(document.querySelector('#abyss-island')).display,
    scheme: getComputedStyle(document.body).colorScheme,
  };
});
ok('top panel 30px', boxesEqual(desk.top, [0, 0, 1440, 30]));
ok('dock 52px full height', boxesEqual(desk.dock, [0, 0, 52, 900]));
ok('old Abyss bars hidden', desk.menu === 'none' && desk.island === 'none');
ok('dark mode only', desk.scheme === 'dark');

// ---------- Window controls: compare with reference measurements ----------
await page.locator('#abyss-dock [data-dock="calc"]').click();
await page.waitForTimeout(500);
const win = await page.evaluate(() => {
  const w = document.querySelector('.os-window:not([hidden])');
  const box = (el) => { const r = el.getBoundingClientRect(); return [r.left, r.top, r.width, r.height].map((v) => Math.round(v * 10) / 10); };
  const cs = (el) => getComputedStyle(el);
  const tb = w.querySelector('.os-window-titlebar');
  const title = w.querySelector('.os-window-title');
  const controls = w.querySelector('.os-window-controls');
  const btn = (sel) => {
    const b = w.querySelector(sel);
    const img = b.querySelector('img');
    return { box: box(b), img: box(img), imgSrc: img.getAttribute('src'), natural: img.naturalWidth, bg: cs(b).backgroundColor, radius: cs(b).borderRadius };
  };
  return {
    win: box(w), radius: cs(w).borderRadius, border: cs(w).border, shadow: cs(w).boxShadow,
    tb: { box: box(tb), height: cs(tb).height, padding: cs(tb).padding, bg: cs(tb).backgroundColor, borderTop: cs(tb).borderTop, borderBottom: cs(tb).borderBottom },
    title: { box: box(title), font: cs(title).font, color: cs(title).color },
    controls: box(controls),
    min: btn('.os-win-btn.minimize'), max: btn('.os-win-btn.maximize'), close: btn('.os-win-btn.close'),
  };
});
ok('window is 60,42 864x765 (reference)', boxesEqual(win.win, [60, 42, 864, 765]));
ok('window radius 8px 8px 0 0', win.radius === '8px 8px 0px 0px', win.radius);
ok('window shadow matches reference', /rgba\(0, 0, 0, 0\.2\) 1px 4px 12px 4px/.test(win.shadow), win.shadow);
ok('titlebar 34px at 61,42 862 wide', boxesEqual(win.tb.box, [61, 42, 862, 34]) && win.tb.height === '34px');
ok('titlebar background #201f1f', win.tb.bg === 'rgb(32, 31, 31)', win.tb.bg);
ok('titlebar padding 6px 12px', win.tb.padding === '6px 12px', win.tb.padding);
ok('titlebar top border 2px white 5%', win.tb.borderTop === '2px solid rgba(255, 255, 255, 0.05)', win.tb.borderTop);
ok('window title Ubuntu 700 14px/20px white', win.title.font === '700 14px / 20px Ubuntu, sans-serif' && win.title.color === 'rgb(255, 255, 255)', win.title.font);
ok('window title vertically centred in 34px bar', closeEnough(win.title.box[1] + win.title.box[3] / 2, 59, 1.5), JSON.stringify(win.title.box));
ok('controls box matches reference [819,46,100,24]', boxesEqual(win.controls, [819, 46, 100, 24]));
ok('minimize button [825,50,20,20] Yaru icon', boxesEqual(win.min.box, [825, 50, 20, 20]) && boxesEqual(win.min.img, [825, 50, 20, 20]) && /window-minimize-symbolic\.svg$/.test(win.min.imgSrc) && win.min.natural > 0, JSON.stringify(win.min));
ok('maximize button [859,50,20,20] Yaru icon', boxesEqual(win.max.box, [859, 50, 20, 20]) && boxesEqual(win.max.img, [859, 50, 20, 20]) && /window-maximize-symbolic\.svg$/.test(win.max.imgSrc) && win.max.natural > 0, JSON.stringify(win.max));
ok('close button [893,50,20,20] orange 90% + Yaru icon', boxesEqual(win.close.box, [893, 50, 20, 20]) && boxesEqual(win.close.img, [893, 50, 20, 20]) && /window-close-symbolic\.svg$/.test(win.close.imgSrc) && win.close.natural > 0 && win.close.bg === 'rgba(233, 84, 32, 0.9)', JSON.stringify(win.close));
ok('minimize/maximize circles transparent by default', win.min.bg === 'rgba(255, 255, 255, 0)' && win.max.bg === 'rgba(255, 255, 255, 0)', `${win.min.bg} ${win.max.bg}`);
ok('all three control buttons are 20px circles', [win.min, win.max, win.close].every((b) => b.radius === '9999px' || b.radius === '50%'), `${win.min.radius}/${win.max.radius}/${win.close.radius}`);

// hover backgrounds
await page.locator('.os-window:not([hidden]) .os-win-btn.maximize').hover();
await page.waitForTimeout(150);
ok('maximize hover adds 10% white circle', await page.locator('.os-window:not([hidden]) .os-win-btn.maximize').evaluate((el) => getComputedStyle(el).backgroundColor) === 'rgba(255, 255, 255, 0.1)');
await page.locator('.os-window:not([hidden]) .os-win-btn.close').hover();
await page.waitForTimeout(150);
ok('close hover becomes solid #e95420', await page.locator('.os-window:not([hidden]) .os-win-btn.close').evaluate((el) => getComputedStyle(el).backgroundColor) === 'rgb(233, 84, 32)');
await page.screenshot({ path: 'tmp/final-calc.png' });

// Maximize -> reference full-screen geometry and restore icon
await page.locator('.os-window:not([hidden]) .os-win-btn.maximize').click();
await page.waitForTimeout(500);
const max = await page.evaluate(() => {
  const w = document.querySelector('.os-window:not([hidden])');
  const box = (el) => { const r = el.getBoundingClientRect(); return [r.left, r.top, r.width, r.height].map((v) => Math.round(v * 10) / 10); };
  return { box: box(w), radius: getComputedStyle(w).borderRadius, icon: w.querySelector('.os-win-btn.maximize img').getAttribute('src'), z: getComputedStyle(w).zIndex, dockHidden: document.elementFromPoint(26, 200)?.closest('.os-window') !== null };
});
ok('maximized window matches reference ~[-1,29,1443,867]', boxesEqual(max.box, [-1.3, 29.3, 1442.9, 866.7], 2), JSON.stringify(max.box));
ok('maximized corners square', max.radius === '0px', max.radius);
ok('maximize button shows restore icon', /window-restore-symbolic\.svg$/.test(max.icon), max.icon);
ok('maximized window covers dock and stays under top panel', max.dockHidden && Number(max.z) > 690 && Number(max.z) < 700, `${max.z}`);
await page.screenshot({ path: 'tmp/final-calc-max.png' });
await page.locator('.os-window:not([hidden]) .os-win-btn.maximize').click();
await page.waitForTimeout(500);
const restored = await page.evaluate(() => {
  const w = document.querySelector('.os-window:not([hidden])');
  const r = w.getBoundingClientRect();
  return { box: [r.left, r.top, r.width, r.height].map((v) => Math.round(v * 10) / 10), icon: w.querySelector('.os-win-btn.maximize img').getAttribute('src') };
});
ok('restore returns window to 60,42 864x765', boxesEqual(restored.box, [60, 42, 864, 765]) && /window-maximize-symbolic\.svg$/.test(restored.icon), JSON.stringify(restored));
await page.locator('.os-window:not([hidden]) .os-win-btn.minimize').click();
await page.waitForTimeout(350);
ok('minimize hides the window', await page.locator('.os-window').last().evaluate((el) => el.hidden || getComputedStyle(el).display === 'none'));
await page.locator('#abyss-dock [data-dock="calc"]').click();
await page.waitForTimeout(300);
await page.locator('.os-window:not([hidden]) .os-win-btn.close').last().click();
await page.waitForTimeout(300);

// ---------- Google Chrome app ----------
await page.locator('#abyss-dock [data-dock="chrome"]').click();
await page.waitForTimeout(3500);
await page.screenshot({ path: 'tmp/final-chrome-app.png' });
const chrome = await page.evaluate(() => {
  const w = document.querySelector('.os-window:not([hidden])');
  const box = (el) => { const r = el.getBoundingClientRect(); return [r.left, r.top, r.width, r.height].map((v) => Math.round(v * 10) / 10); };
  const cs = (el) => getComputedStyle(el);
  const input = w.querySelector('#chrome-url-bar');
  const wrapper = input.parentElement;
  const frame = w.querySelector('#chrome-screen');
  const kids = [...wrapper.children];
  return {
    win: box(w), title: w.querySelector('.os-window-title').textContent,
    body: { box: box(w.querySelector('.os-window-body')), bg: cs(w.querySelector('.os-window-body')).backgroundColor, padding: cs(w.querySelector('.os-window-body')).padding },
    wrapper: { box: box(wrapper), padding: cs(wrapper).padding, borderBottom: cs(wrapper).borderBottom, bg: cs(wrapper).backgroundColor },
    refresh: { tag: kids[0].tagName, box: box(kids[0]), bg: cs(kids[0]).backgroundColor, img: kids[0].querySelector('img')?.getAttribute('src'), imgBox: box(kids[0].querySelector('img')) },
    home: { tag: kids[1].tagName, box: box(kids[1]), bg: cs(kids[1]).backgroundColor, img: kids[1].querySelector('img')?.getAttribute('src'), imgBox: box(kids[1].querySelector('img')) },
    input: { box: box(input), bg: cs(input).backgroundColor, radius: cs(input).borderRadius, color: cs(input).color, padding: cs(input).padding, margin: cs(input).margin, font: cs(input).font, value: input.value },
    frame: { src: frame.src, box: box(frame) },
    hasChromeFrame: !!w.querySelector('#chrome-screen'),
    hasFirefoxText: /Firefox/i.test(w.innerText),
  };
});
ok('Google Chrome dock opens Google Chrome window', chrome.title === 'Google Chrome' && chrome.hasChromeFrame && !chrome.hasFirefoxText, chrome.title);
ok('Chrome window body fills 61,76 862x730 with #333', boxesEqual(chrome.body.box, [61, 76, 862, 730]) && chrome.body.bg === 'rgb(51, 51, 51)' && chrome.body.padding === '0px', JSON.stringify(chrome.body));
ok('Chrome toolbar wrapper [61,76,862,31] padding/border exact', boxesEqual(chrome.wrapper.box, [61, 76, 862, 31]) && chrome.wrapper.padding === '2px 0px 4px' && chrome.wrapper.borderBottom === '1px solid rgb(17, 24, 39)', JSON.stringify(chrome.wrapper));
ok('Chrome refresh button [69,80,20,20] with Vivek SVG', boxesEqual(chrome.refresh.box, [69, 80, 20, 20]) && boxesEqual(chrome.refresh.imgBox, [69, 80, 20, 20]) && /chrome_refresh\.svg$/.test(chrome.refresh.img));
ok('Chrome home button [97,80,20,20] with Vivek SVG', boxesEqual(chrome.home.box, [97, 80, 20, 20]) && boxesEqual(chrome.home.imgBox, [97, 80, 20, 20]) && /chrome_home\.svg$/.test(chrome.home.img));
ok('Chrome URL pill [125,78,718.3,24] dark rounded', boxesEqual(chrome.input.box, [125, 78, 718.3, 24]) && chrome.input.bg === 'rgb(17, 17, 17)' && chrome.input.radius === '9999px' && chrome.input.value === 'https://www.google.com', JSON.stringify(chrome.input));
ok('Chrome URL pill text/padding/font exact', chrome.input.color === 'rgb(209, 213, 219)' && chrome.input.padding === '2px 0px 2px 12px' && chrome.input.margin === '0px 12px 0px 0px' && chrome.input.font === '14px / 20px Ubuntu, sans-serif', `${chrome.input.color} ${chrome.input.padding} ${chrome.input.font}`);
ok('Chrome iframe loads Google home 61,107 862x699', chrome.frame.src === 'https://www.google.com/webhp?igu=1' && boxesEqual(chrome.frame.box, [61, 107, 862, 699]), JSON.stringify(chrome.frame));

// Chrome navigation behavior: google URL normalizes, other URL goes into iframe, refresh/home work, storage persists
await page.locator('#chrome-url-bar').fill('google.com');
await page.locator('#chrome-url-bar').press('Enter');
await page.waitForTimeout(400);
const afterGoogle = await page.evaluate(() => ({
  value: document.querySelector('#chrome-url-bar').value,
  src: document.querySelector('#chrome-screen').getAttribute('src'),
  storedUrl: localStorage.getItem('chrome-url'),
  storedDisplay: localStorage.getItem('chrome-display-url'),
}));
ok('Chrome google.com search returns to Google home', afterGoogle.src === 'https://www.google.com/webhp?igu=1' && afterGoogle.value === 'https://www.google.com' && afterGoogle.storedUrl === 'https://www.google.com/webhp?igu=1' && afterGoogle.storedDisplay === 'https://www.google.com', JSON.stringify(afterGoogle));
await page.locator('#chrome-url-bar').fill('example.com');
await page.locator('#chrome-url-bar').press('Enter');
await page.waitForTimeout(500);
const afterExample = await page.evaluate(() => ({ value: document.querySelector('#chrome-url-bar').value, src: document.querySelector('#chrome-screen').getAttribute('src'), storedUrl: localStorage.getItem('chrome-url') }));
ok('Chrome typing a domain loads https://example.com', afterExample.src === 'https://example.com/' || afterExample.src === 'https://example.com' || afterExample.src.startsWith('https://example.com'), JSON.stringify(afterExample));
// Home button restores Google
await page.locator('.os-chrome-btn').nth(1).click();
await page.waitForTimeout(500);
const afterHome = await page.evaluate(() => ({ value: document.querySelector('#chrome-url-bar').value, src: document.querySelector('#chrome-screen').getAttribute('src') }));
ok('Chrome home button returns to Google', afterHome.src.startsWith('https://www.google.com') && afterHome.value === 'https://www.google.com', JSON.stringify(afterHome));
// Refresh keeps URL
await page.locator('.os-chrome-btn').nth(0).click();
await page.waitForTimeout(400);
ok('Chrome refresh reloads current URL', await page.locator('#chrome-screen').evaluate((el) => el.getAttribute('src').startsWith('https://www.google.com')));
await page.locator('.os-window:not([hidden]) .os-win-btn.close').click();
await page.waitForTimeout(300);

// Desktop Google Chrome icon also opens Chrome, not Firefox
await page.locator('#abyss-desktop-icons [data-desk="chrome"]').click();
await page.waitForTimeout(2200);
const deskChrome = await page.evaluate(() => {
  const w = document.querySelector('.os-window:not([hidden])');
  return { title: w?.querySelector('.os-window-title')?.textContent, hasChrome: !!w?.querySelector('#chrome-screen'), hasFirefoxView: !!w?.querySelector('#firefox-wasm-root') };
});
ok('desktop Google Chrome icon opens Chrome, not Firefox', deskChrome.title === 'Google Chrome' && deskChrome.hasChrome && !deskChrome.hasFirefoxView, JSON.stringify(deskChrome));
await page.locator('.os-window:not([hidden]) .os-win-btn.close').click();
await page.waitForTimeout(300);

// ---------- Visual Studio Code app ----------
await page.locator('#abyss-dock [data-dock="code"]').click();
await page.waitForTimeout(8000);
await page.screenshot({ path: 'tmp/final-vscode-app.png' });
const vscode = await page.evaluate(() => {
  const w = document.querySelector('.os-window:not([hidden])');
  const box = (el) => { const r = el.getBoundingClientRect(); return [r.left, r.top, r.width, r.height].map((v) => Math.round(v * 10) / 10); };
  const cs = (el) => getComputedStyle(el);
  const frame = w.querySelector('.os-vscode-frame');
  return {
    title: w.querySelector('.os-window-title').textContent,
    win: box(w),
    body: { box: box(w.querySelector('.os-window-body')), bg: cs(w.querySelector('.os-window-body')).backgroundColor, padding: cs(w.querySelector('.os-window-body')).padding },
    iframe: frame ? { src: frame.getAttribute('src'), box: box(frame), border: cs(frame).border } : null,
    isIframe: frame?.tagName === 'IFRAME',
    hasOldStudio: !!w.querySelector('.os-studio-toolbar'),
  };
});
ok('VS Code dock opens Visual Studio Code', vscode.title === 'Visual Studio Code' && vscode.isIframe && !vscode.hasOldStudio, vscode.title);
ok('VS Code embeds the exact reference GitHub1s VS Code', vscode.iframe?.src === 'https://github1s.com/vivek9patel/vivek9patel.github.io/blob/HEAD/components/ubuntu.js', vscode.iframe?.src);
ok('VS Code iframe fills window body 61,76 862x730', boxesEqual(vscode.body.box, [61, 76, 862, 730]) && vscode.body.padding === '0px' && vscode.body.bg === 'rgb(30, 30, 30)' && boxesEqual(vscode.iframe.box, [61, 76, 862, 730]), JSON.stringify({ body: vscode.body.box, iframe: vscode.iframe?.box }));
await page.locator('.os-window:not([hidden]) .os-win-btn.close').click();
await page.waitForTimeout(300);

// ---------- Cloud VM removed ----------
const cloudRemoved = await page.evaluate(() => ({
  webApps: (window.SlipstreamApps || []).filter((app) => /cloud\s*vm|cloudvm|h2\.nexus/i.test(`${app.id} ${app.name} ${app.developer || ''} ${app.proxy_url || ''}`)).map((app) => app.name),
  shellSourceHasCloud: [...document.scripts].map((s) => s.src).filter((s) => /os-apps/.test(s)).length,
}));
ok('Cloud VM app card removed from Web Apps', cloudRemoved.webApps.length === 0, JSON.stringify(cloudRemoved.webApps));

// Terminal should not show Cloud VM tab or machine
await page.locator('#abyss-dock [data-dock="terminal"]').click();
await page.waitForTimeout(700);
const terminal = await page.evaluate(() => {
  const w = document.querySelector('.os-window:not([hidden])');
  return {
    tabs: [...w.querySelectorAll('.os-term-tab')].map((t) => t.textContent),
    allText: w.innerText,
  };
});
ok('Cloud VM tab removed from Terminal', !terminal.tabs.some((t) => /cloud\s*vm/i.test(t)) && !/Cloud VM|cli\.h2\.nexus/i.test(terminal.allText), terminal.tabs.join(','));
ok('Terminal still has Linux, Ubuntu, JSLinux, WebVM + Shell', ['Shell', 'Linux', 'Ubuntu', 'JSLinux', 'WebVM'].every((name) => terminal.tabs.includes(name)), terminal.tabs.join(','));
await page.screenshot({ path: 'tmp/final-terminal.png' });
await page.locator('.os-window:not([hidden]) .os-win-btn.close').click();
await page.waitForTimeout(300);

// ---------- Other dock apps still open correctly ----------
for (const [dockId, titlePattern] of [['files', /Files/i], ['spotify', /Music/i], ['settings', /Personalization/i]]) {
  await page.locator(`#abyss-dock [data-dock="${dockId}"]`).click();
  await page.waitForTimeout(500);
  const t = await page.locator('.os-window:not([hidden]) .os-window-title').last().textContent();
  ok(`dock ${dockId} still opens ${titlePattern}`, titlePattern.test(t || ''), t);
  await page.locator('.os-window:not([hidden]) .os-win-btn.close').last().click();
  await page.waitForTimeout(250);
}
// Chrome and VS Code appear in launcher with real icons
await page.locator('#abyss-activities').click();
await page.waitForTimeout(700);
const launcher = await page.evaluate(() => {
  const cards = [...document.querySelectorAll('.os-spotlight__card')];
  return cards.map((c) => ({ title: c.getAttribute('aria-label'), img: c.querySelector('.os-spotlight__icon img')?.getAttribute('src') || '' }));
});
const chromeCard = launcher.find((c) => c.title === 'Google Chrome');
const vscodeCard = launcher.find((c) => c.title === 'Visual Studio Code');
ok('launcher lists Google Chrome with chrome.png', !!chromeCard && /os\/icons\/chrome\.png/.test(chromeCard.img), JSON.stringify(chromeCard));
ok('launcher lists Visual Studio Code with vscode.png', !!vscodeCard && /os\/icons\/vscode\.png/.test(vscodeCard.img), JSON.stringify(vscodeCard));
await page.screenshot({ path: 'tmp/final-launcher.png' });

ok('no page errors across all interactions', pageErrors.length === 0, pageErrors.slice(0, 3).join(' | '));

await browser.close();
const failed = results.filter((r) => !r.pass);
console.log(`\n${results.length - failed.length}/${results.length} checks passed`);
if (failed.length) { console.log('FAILED:', failed.map((f) => f.name).join('; ')); process.exit(1); }
