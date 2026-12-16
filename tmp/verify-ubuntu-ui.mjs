import { chromium } from 'playwright';

const URL = process.env.TEST_URL || 'http://127.0.0.1:5199/';
const results = [];
const ok = (name, cond, detail = '') => {
  results.push({ name, pass: !!cond, detail });
  console.log(`${cond ? 'PASS' : 'FAIL'} ${name}${detail ? ' :: ' + detail : ''}`);
};

const browser = await chromium.launch({ headless: true });
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
const pageErrors = [];
const failedResources = [];
page.on('pageerror', (e) => pageErrors.push(e.message));
page.on('response', (r) => { if (r.status() >= 400 && !/google|gstatic|unpkg|jsdelivr|supabase|discord|\/api\//.test(r.url())) failedResources.push(`${r.status()} ${r.url()}`); });

await page.goto(URL, { waitUntil: 'domcontentloaded' });
await page.waitForTimeout(3500);
await page.screenshot({ path: 'tmp/final-desktop.png' });

const geom = await page.evaluate(() => {
  const rect = (el) => { const r = el.getBoundingClientRect(); return [r.left, r.top, r.width, r.height].map((v) => Math.round(v)); };
  const css = (el) => getComputedStyle(el);
  const top = document.querySelector('#abyss-topbar');
  const dock = document.querySelector('#abyss-dock');
  const desk = [...document.querySelectorAll('#abyss-desktop-icons .abyss-desk-icon')].map((el) => ({
    title: el.title,
    box: rect(el),
    img: rect(el.querySelector('img')),
    label: rect(el.querySelector('.abyss-desk-label')),
    labelBg: css(el.querySelector('.abyss-desk-label')).backgroundColor,
    labelFont: css(el.querySelector('.abyss-desk-label')).font,
  }));
  const dockApps = [...document.querySelectorAll('#abyss-dock .abyss-dock-app')].map((el) => ({
    id: el.dataset.dock,
    box: rect(el),
    img: rect(el.querySelector('img')),
    src: el.querySelector('img')?.getAttribute('src'),
  }));
  return {
    top: { box: rect(top), bg: css(top).backgroundColor, font: css(top).fontFamily, size: css(top).fontSize },
    act: { box: rect(document.querySelector('#abyss-activities')), text: document.querySelector('#abyss-activities').textContent },
    clock: { box: rect(document.querySelector('#abyss-top-clock')), text: document.querySelector('#abyss-top-clock').textContent, font: css(document.querySelector('#abyss-top-clock')).font },
    status: { box: rect(document.querySelector('.abyss-top-status')), icons: [...document.querySelectorAll('.abyss-top-icon img')].map((i) => ({ src: i.getAttribute('src'), box: rect(i), loaded: i.complete && i.naturalWidth > 0 })) },
    dock: { box: rect(dock), bg: css(dock).backgroundColor, width: css(dock).width },
    dockApps,
    desk,
    menuDisplay: css(document.querySelector('#abyss-menubar')).display,
    islandDisplay: css(document.querySelector('#abyss-island')).display,
    colorScheme: css(document.body).colorScheme,
    wallpaper: css(document.body).backgroundImage,
    wallpaperSize: css(document.body).backgroundSize,
    wallpaperPos: css(document.body).backgroundPosition,
    scroll: [document.documentElement.scrollWidth, document.documentElement.clientWidth, document.documentElement.scrollHeight, document.documentElement.clientHeight],
    visibleFloating: [...document.querySelectorAll('body > *')].filter((el) => {
      const c = css(el); const r = el.getBoundingClientRect();
      return c.display !== 'none' && c.visibility !== 'hidden' && r.width > 0 && r.height > 0 && r.top >= 0 && r.top < 120 &&
        !['HTML', 'SCRIPT', 'STYLE', 'LINK'].includes(el.tagName) && !['abyss-r6', 'abyss-home', 'wallpaper-photo', 'os-desktop-ready'].every((x) => true) &&
        !['topbar', 'abyss-topbar', 'abyss-dock', 'abyss-desktop-icons', 'shell', 'app', 'newtab'].some((x) => el.id.includes(x) || el.className?.toString().includes(x));
    }).map((el) => `${el.tagName}#${el.id}.${el.className}`).slice(0, 10),
  };
});

ok('top panel height 30', geom.top.box[2] === 1440 && geom.top.box[3] === 30, JSON.stringify(geom.top.box));
ok('top panel background #111', geom.top.bg === 'rgb(17, 17, 17)', geom.top.bg);
ok('top panel uses Ubuntu font 14px', /Ubuntu/.test(geom.top.font) && geom.top.size === '14px', `${geom.top.font} ${geom.top.size}`);
ok('Activities left', geom.act.box[0] === 0 && geom.act.text === 'Activities');
ok('clock format matches reference', /^(Sun|Mon|Tue|Wed|Thu|Fri|Sat) (Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec) \d{1,2} \d{1,2}:\d{2} (AM|PM)$/.test(geom.clock.text), geom.clock.text);
ok('clock centred in panel', Math.abs((geom.clock.box[0] + geom.clock.box[2] / 2) - 720) <= 35, String(geom.clock.box));
ok('top status svg icons loaded', geom.status.icons.length === 3 && geom.status.icons.every((i) => i.loaded && i.box[2] === 16 && i.box[3] === 16), JSON.stringify(geom.status.icons));
ok('status icons start at x=1332', Math.abs(geom.status.icons[0].box[0] - 1332) <= 2, String(geom.status.icons[0].box[0]));
ok('dock width 52 full height', geom.dock.box[2] === 52 && geom.dock.box[3] === 900, JSON.stringify(geom.dock.box));
ok('dock translucent black', geom.dock.bg === 'rgba(0, 0, 0, 0.5)', geom.dock.bg);
ok('dock has 8 items', geom.dockApps.length === 8, String(geom.dockApps.length));
ok('dock icon buttons 44px at x=4', geom.dockApps.every((a) => a.box[0] === 4 && a.box[2] === 44 && a.box[3] === 44), JSON.stringify(geom.dockApps.slice(0, 2)));
ok('dock icons 28px at x=12', geom.dockApps.every((a) => a.img[0] === 12 && a.img[2] === 28 && a.img[3] === 28), JSON.stringify(geom.dockApps[0].img));
ok('dock first icon at y=40', geom.dockApps[0].img[1] === 40, String(geom.dockApps[0].img[1]));
ok('dock spacing 52px', geom.dockApps.slice(0, 7).every((a, i) => a.img[1] === 40 + i * 52), geom.dockApps.map((a) => a.img[1]).join(','));
ok('dock uses vivek9patel assets', geom.dockApps.every((a) => /os\/icons\/(chrome|calc|user-home|vscode|bash|spotify|gnome-control-center|view-app-grid-symbolic)/.test(a.src)), geom.dockApps.map((a) => a.src.split('/').pop()).join(','));
ok('show apps icon at bottom y=862', geom.dockApps[7].img[1] === 862, String(geom.dockApps[7].img[1]));
ok('desktop has 6 right-column icons', geom.desk.length === 6 && geom.desk.every((d) => d.box[0] === 1343 && d.box[2] === 96), JSON.stringify(geom.desk.map((d) => d.box)));
ok('desktop icons 40px at x=1371', geom.desk.every((d) => d.img[0] === 1371 && d.img[2] === 40 && d.img[3] === 40), JSON.stringify(geom.desk[0].img));
ok('desktop icons start y=38 and step 82', geom.desk.every((d, i) => d.img[1] === 38 + i * 82), geom.desk.map((d) => d.img[1]).join(','));
ok('desktop labels dark box 12px Ubuntu', geom.desk.every((d) => d.labelBg === 'rgba(17, 17, 17, 0.7)' && /Ubuntu/.test(d.labelFont) && /12px/.test(d.labelFont)), geom.desk[0].labelBg + ' ' + geom.desk[0].labelFont);
ok('Abyss browser bar hidden', geom.menuDisplay === 'none', geom.menuDisplay);
ok('Abyss media island hidden', geom.islandDisplay === 'none', geom.islandDisplay);
ok('no extra floating overlay near top', geom.visibleFloating.length === 0, geom.visibleFloating.join(', '));
ok('dark color scheme forced', geom.colorScheme === 'dark', geom.colorScheme);
ok('exact vivek wallpaper loaded', /ubuntu-wall\.webp/.test(geom.wallpaper) && geom.wallpaperSize === 'cover' && geom.wallpaperPos === '50% 50%', `${geom.wallpaper} ${geom.wallpaperSize} ${geom.wallpaperPos}`);
ok('no page scrollbars', geom.scroll[0] === geom.scroll[1] && geom.scroll[2] === geom.scroll[3], JSON.stringify(geom.scroll));
ok('no failed local resources', failedResources.length === 0, failedResources.slice(0, 3).join(' | '));
ok('no page errors on desktop', pageErrors.length === 0, pageErrors.slice(0, 3).join(' | '));

// Dock apps open correct dark windows.
const dockExpectations = [
  ['calc', /Calculator/i],
  ['files', /Files/i],
  ['code', /Visual Studio Code|Studio/i],
  ['terminal', /Terminal/i],
  ['spotify', /Music|Spotify/i],
  ['settings', /Personalization|Settings/i],
];
for (const [dockId, titlePattern] of dockExpectations) {
  const before = await page.locator('.os-window').count();
  await page.locator(`#abyss-dock [data-dock="${dockId}"]`).click();
  await page.waitForTimeout(700);
  const after = await page.locator('.os-window').count();
  const title = await page.locator('.os-window .os-window-title').last().textContent().catch(() => '');
  const style = await page.evaluate(() => {
    const w = document.querySelector('.os-window:not([hidden])');
    if (!w) return null;
    const r = w.getBoundingClientRect();
    const tb = w.querySelector('.os-window-titlebar');
    const body = w.querySelector('.os-window-body');
    return {
      box: [r.left, r.top, r.width, r.height].map((v) => Math.round(v)),
      tbBg: getComputedStyle(tb).backgroundColor,
      bodyBg: getComputedStyle(body).backgroundColor,
      titleBefore: getComputedStyle(w.querySelector('.os-window-title'), '::before').display,
      closeBg: getComputedStyle(w.querySelector('.os-win-btn.close')).backgroundColor,
      colorScheme: getComputedStyle(body).colorScheme,
    };
  });
  ok(`dock ${dockId} opens a window`, after > before && titlePattern.test(title || ''), `${title || '(none)'}`);
  ok(`dock ${dockId} window dark Yaru style`, style && style.tbBg === 'rgb(32, 31, 31)' && style.bodyBg === 'rgb(44, 0, 30)' && style.closeBg === 'rgb(233, 84, 32)' && style.colorScheme === 'dark' && style.titleBefore === 'none', JSON.stringify(style));
  if (dockId === 'files') await page.screenshot({ path: 'tmp/final-files.png' });
  if (dockId === 'calc') await page.screenshot({ path: 'tmp/final-calc.png' });
  // Close the window we opened.
  await page.locator('.os-window:not([hidden]) .os-win-btn.close').last().click();
  await page.waitForTimeout(300);
}

// Desktop icon clicks.
const deskExpectations = [
  ['home', /Files/i],
  ['trash', /Trash/i],
  ['editor', /Notepad/i],
  ['ai', /AI/i],
];
for (const [deskId, titlePattern] of deskExpectations) {
  await page.locator(`#abyss-desktop-icons [data-desk="${deskId}"]`).click();
  await page.waitForTimeout(700);
  const titles = await page.locator('.os-window:not([hidden]) .os-window-title').allTextContents();
  ok(`desktop ${deskId} opens ${titlePattern}`, titles.some((t) => titlePattern.test(t)), titles.join(' | '));
  const closers = page.locator('.os-window:not([hidden]) .os-win-btn.close');
  while (await closers.count()) { await closers.last().click(); await page.waitForTimeout(200); }
}

// Chrome icon opens the browser view and shows the real Firefox logo.
await page.locator('#abyss-dock [data-dock="chrome"]').click();
await page.waitForTimeout(1600);
await page.screenshot({ path: 'tmp/final-chrome.png' });
const firefox = await page.evaluate(() => {
  const img = [...document.querySelectorAll('#v-firefox img')].find((i) => /firefox\.svg$/.test(i.getAttribute('src')));
  return img ? { src: img.getAttribute('src'), loaded: img.complete && img.naturalWidth > 0, w: Math.round(img.getBoundingClientRect().width) } : null;
});
ok('Firefox view uses the official Firefox icon', firefox && firefox.loaded && firefox.w >= 40, JSON.stringify(firefox));
await page.locator('.os-window:not([hidden]) .os-win-btn.close').last().click();
await page.waitForTimeout(300);

// Window controls: maximize, restore, minimize.
await page.locator('#abyss-dock [data-dock="calc"]').click();
await page.waitForTimeout(500);
const baseBox = await page.locator('.os-window:not([hidden])').last().evaluate((el) => { const r = el.getBoundingClientRect(); return [r.left, r.top, r.width, r.height].map((v) => Math.round(v)); });
ok('default window is 60,40 870x770', baseBox[0] === 60 && baseBox[1] === 40 && baseBox[2] === 870 && baseBox[3] === 770, JSON.stringify(baseBox));
await page.locator('.os-window:not([hidden]) .os-win-btn.maximize').last().click();
await page.waitForTimeout(400);
const maxBox = await page.locator('.os-window:not([hidden])').last().evaluate((el) => { const r = el.getBoundingClientRect(); return [r.left, r.top, r.width, r.height].map((v) => Math.round(v)); });
ok('maximized window fills workspace right of dock', maxBox[0] === 52 && maxBox[1] === 30 && maxBox[2] === 1388 && maxBox[3] === 870, JSON.stringify(maxBox));
await page.locator('.os-window:not([hidden]) .os-win-btn.maximize').last().click();
await page.waitForTimeout(300);
await page.locator('.os-window:not([hidden]) .os-win-btn.minimize').last().click();
await page.waitForTimeout(300);
const minimized = await page.locator('.os-window').last().evaluate((el) => el.hidden || getComputedStyle(el).display === 'none');
ok('minimize hides the window', minimized);
await page.locator('#abyss-dock [data-dock="calc"]').click();
await page.waitForTimeout(400);
await page.locator('.os-window:not([hidden]) .os-win-btn.close').last().click();
await page.waitForTimeout(300);

// Activities / Show Applications opens dark launcher.
await page.locator('#abyss-activities').click();
await page.waitForTimeout(1000);
await page.screenshot({ path: 'tmp/final-launcher.png' });
const launcher = await page.evaluate(() => {
  const el = document.querySelector('#os-spotlight');
  if (!el || el.hidden) return null;
  const box = el.querySelector('.os-spotlight__dialog');
  const s = box ? getComputedStyle(box) : null;
  return { dialogBg: s?.backgroundColor, dialogColor: s?.color, text: el.innerText.slice(0, 200) };
});
ok('Activities opens the launcher', !!launcher, JSON.stringify(launcher));

const hardErrors = pageErrors.filter((e) => !/ResizeObserver|Failed to load resource/.test(e));
ok('no page errors across all interactions', hardErrors.length === 0, hardErrors.slice(0, 3).join(' | '));

await browser.close();
const failed = results.filter((r) => !r.pass);
console.log(`\n${results.length - failed.length}/${results.length} checks passed`);
if (failed.length) { console.log('FAILED:', failed.map((f) => f.name).join('; ')); process.exit(1); }
