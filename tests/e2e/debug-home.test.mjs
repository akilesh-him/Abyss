import { test } from 'playwright/test';

test('Debug home page issues', async ({ page }) => {
  const errors = [];
  const failedRequests = [];
  page.on('console', msg => {
    if (msg.type() === 'error') {
      errors.push(msg.text());
    }
  });
  page.on('requestfailed', request => {
    failedRequests.push(`${request.url()} - ${request.failure()?.errorText}`);
  });

  /* The page keeps websockets and workers open, so networkidle never settles. */
  await page.goto('http://localhost:5187/', { waitUntil: 'domcontentloaded' });

  // Dismiss entrance screen
  try {
    await page.waitForSelector('#entrance-menu', { timeout: 3000 });
    await page.click('#entrance-menu');
    await page.waitForSelector('#shell', { state: 'visible', timeout: 10000 });
    await page.waitForTimeout(3000);
  } catch (e) {
    // Entrance screen not present
  }

  // Check image loading
  const imgCount = await page.locator('img.cover-img').count();
  console.log(`Total cover-img elements: ${imgCount}`);
  
  for (let i = 0; i < Math.min(imgCount, 5); i++) {
    const img = page.locator('img.cover-img').nth(i);
    const src = await img.getAttribute('src');
    const naturalWidth = await img.evaluate(el => el.naturalWidth);
    const complete = await img.evaluate(el => el.complete);
    console.log(`  img[${i}]: src=${src}, naturalWidth=${naturalWidth}, complete=${complete}`);
  }

  // Check browse link
  const browseLink = page.locator('a.btn.outline-dark:has-text("Browse all games")');
  const isVisible = await browseLink.isVisible();
  console.log(`Browse link visible: ${isVisible}`);

  // Try clicking and check navigation (the link may be hidden behind a row)
  const initialUrl = page.url();
  if (await browseLink.isVisible()) {
    await browseLink.click();
    await page.waitForTimeout(1000);
  }
  const newUrl = page.url();
  console.log(`URL before: ${initialUrl}`);
  console.log(`URL after: ${newUrl}`);

  // Check #games element
  const gamesSection = page.locator('#games');
  const gamesCount = await gamesSection.count();
  console.log(`#games element count: ${gamesCount}`);

  // Check failed requests
  console.log(`Failed requests: ${failedRequests.length > 0 ? failedRequests.join('; ') : 'None'}`);
  console.log(`Console errors: ${errors.length > 0 ? errors.join('; ') : 'None'}`);
});