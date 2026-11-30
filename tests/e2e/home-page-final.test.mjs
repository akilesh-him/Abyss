import { test } from 'playwright/test';

test('Debug home page - simple', async ({ page }) => {
  // Navigate to home page
  await page.goto('http://localhost:5187/', { waitUntil: 'domcontentloaded' });

  // Dismiss entrance screen
  try {
    await page.waitForSelector('#entrance-menu', { timeout: 3000 });
    await page.click('#entrance-menu');
    // Wait for shell to be visible
    await page.waitForSelector('#shell', { state: 'visible', timeout: 10000 });
  } catch (e) {
    console.log('Entrance menu not found or already dismissed');
  }

  // Wait for content
  await page.waitForTimeout(5000);

  // Take screenshot
  await page.screenshot({ path: 'tests/home-page.png', fullPage: true });

  // Check elements
  const rowCount = await page.locator('.row-track').count();
  const tileCount = await page.locator('.row-track .tile').count();
  const imgCount = await page.locator('img.cover-img').count();
  
  let loadedImgCount = 0;
  for (let i = 0; i < imgCount; i++) {
    const naturalWidth = await page.locator('img.cover-img').nth(i).evaluate(el => el.naturalWidth);
    if (naturalWidth > 0) loadedImgCount++;
  }

  // Check browse link
  const browseLink = page.locator('a.btn.outline-dark:has-text("Browse all games")');
  const browseLinkExists = await browseLink.count() > 0;
  const browseLinkVisible = browseLinkExists ? await browseLink.isVisible() : false;

  // Check sections
  const dailyPortal = await page.locator('#daily-portal').count();
  const blkContinue = await page.locator('#blk-continue').count();
  const collage = await page.locator('#collage').count();

  console.log('=== RESULTS ===');
  console.log(`Screenshot: tests/home-page.png`);
  console.log(`.row-track elements: ${rowCount}`);
  console.log(`.tile elements in rows: ${tileCount}`);
  console.log(`img.cover-img elements: ${imgCount}`);
  console.log(`Loaded cover images: ${loadedImgCount}`);
  console.log(`Browse all games link exists: ${browseLinkExists}`);
  console.log(`Browse all games link visible: ${browseLinkVisible}`);
  console.log(`Daily games section: ${dailyPortal > 0}`);
  console.log(`Recent games section: ${blkContinue > 0}`);
  console.log(`Collage section: ${collage > 0}`);
});