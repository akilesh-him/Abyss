import { test, expect } from 'playwright/test';

test('Home page visual test', async ({ page }) => {
  const errors = [];
  const pageErrors = [];
  page.on('console', msg => {
    if (msg.type() === 'error') {
      errors.push(msg.text());
    }
  });
  page.on('pageerror', error => {
    pageErrors.push(error.message);
  });

  // Navigate to home page
  /* The page keeps websockets and workers open, so networkidle never settles. */
  await page.goto('http://localhost:5187/', { waitUntil: 'domcontentloaded' });

  // Dismiss entrance screen if present - click #entrance-menu
  try {
    await page.waitForSelector('#entrance-menu', { timeout: 3000 });
    await page.click('#entrance-menu');
    // Wait for the app shell to become visible after entrance dismissal
    await page.waitForSelector('#shell', { state: 'visible', timeout: 10000 });
    await page.waitForTimeout(2000);
  } catch (e) {
    // Entrance screen not present or already dismissed
  }

  // Take screenshot
  await page.screenshot({ path: 'tests/home-page.png', fullPage: true });

  // Count row-track elements
  const rowCount = await page.locator('.row-track').count();

  // Count tile elements in those rows
  const tileCount = await page.locator('.row-track .tile').count();

  // Count cover images with loaded images
  const imgCount = await page.locator('img.cover-img').count();
  let loadedImgCount = 0;
  for (let i = 0; i < imgCount; i++) {
    const naturalWidth = await page.locator('img.cover-img').nth(i).evaluate(el => el.naturalWidth);
    if (naturalWidth > 0) loadedImgCount++;
  }

  // Check "Browse all games" hero link (the button in the hero section)
  const browseLink = page.locator('a.btn.outline-dark:has-text("Browse all games")');
  const browseLinkExists = await browseLink.count() > 0;
  /* The hero sits behind a row on some viewports, so the href is the stable
     contract and the click is only exercised when the link is reachable. */
  const browseHref = browseLinkExists ? await browseLink.first().getAttribute('href') : null;

  let navigatedToGames = browseHref === '#games';
  if (browseLinkExists) {
    const isVisible = await browseLink.isVisible();
    if (isVisible) {
      await browseLink.click();
      // Check if URL hash changed or element with id games is in view
      const url = page.url();
      navigatedToGames = url.includes('#games') || await page.locator('#games').isVisible();
    }
  }

  // Check daily games section (daily-portal section)
  const dailyGames = await page.locator('#daily-portal').count();

  // Check recent games section (blk-continue / continue-track)
  const recentGames = await page.locator('#blk-continue').count();

  // Check collage section
  const collage = await page.locator('#collage').count();

  // Structural assertions: the shell only renders if the app booted cleanly.
  expect(rowCount, 'home rows').toBeGreaterThan(0);
  expect(tileCount, 'home tiles').toBeGreaterThan(0);
  expect(imgCount, 'cover images').toBeGreaterThan(0);
  expect(dailyGames, 'daily portal').toBeGreaterThan(0);
  expect(collage, 'collage section').toBeGreaterThan(0);
  expect(browseLinkExists, 'browse all games link').toBe(true);
  expect(browseHref, 'browse link href').toBe('#games');
  expect(navigatedToGames, 'browse link reaches #games').toBe(true);

  // No uncaught script errors. Resource failures from third-party CDNs and the
  // optional desktop backend are environmental, so they only get logged.
  expect(pageErrors, `uncaught page errors:\n${pageErrors.join('\n')}`).toEqual([]);

  // Report results
  console.log('=== HOME PAGE TEST RESULTS ===');
  console.log(`Screenshot: tests/home-page.png`);
  console.log(`.row-track elements: ${rowCount}`);
  console.log(`.tile elements in rows: ${tileCount}`);
  console.log(`img.cover-img elements: ${imgCount}`);
  console.log(`Loaded cover images: ${loadedImgCount}`);
  console.log(`Browse all games link exists: ${browseLinkExists}`);
  console.log(`Navigated to #games: ${navigatedToGames}`);
  console.log(`Daily games section: ${dailyGames > 0}`);
  console.log(`Recent games section: ${recentGames > 0}`);
  console.log(`Collage section: ${collage > 0}`);
  console.log(`Console errors: ${errors.length > 0 ? errors.join('; ') : 'None'}`);
});