import { test, expect } from 'playwright/test';
import * as fs from 'fs';

test('Inspect home page structure', async ({ page }) => {
  const errors = [];
  page.on('console', msg => {
    if (msg.type() === 'error') {
      errors.push(msg.text());
    }
  });

  /* The page keeps websockets and workers open, so networkidle never settles. */
  await page.goto('http://localhost:5187/', { waitUntil: 'domcontentloaded' });

  // Dismiss entrance screen if present
  try {
    await page.waitForSelector('#entrance-menu', { timeout: 3000 });
    await page.click('#entrance-menu');
    await page.waitForSelector('#entrance-menu', { state: 'hidden', timeout: 5000 });
  } catch (e) {
    // Entrance screen not present
  }

  await page.waitForTimeout(2000);

  // Get page HTML for inspection
  const html = await page.content();
  fs.mkdirSync('test-results', { recursive: true });
  fs.writeFileSync('test-results/home-page-inspect.html', html);

  // Check specific elements
  const entranceVisible = await page.locator('#entrance-menu').isVisible();
  const overlayCount = await page.locator('.overlay, .modal, [class*="entrance"]').count();
  const browseBtn = page.locator('a.btn.outline-dark:has-text("Browse all games")');
  const browseBtnCount = await browseBtn.count();
  const browseBtnVisible = browseBtnCount > 0 ? await browseBtn.isVisible() : false;
  const browseBtnDisabled = browseBtnCount > 0 ? await browseBtn.isDisabled() : false;

  console.log('=== INSPECTION ===');
  console.log(`Entrance visible: ${entranceVisible}`);
  console.log(`Overlay elements: ${overlayCount}`);
  console.log(`Browse button count: ${browseBtnCount}`);
  console.log(`Browse button visible: ${browseBtnVisible}`);
  console.log(`Browse button disabled: ${browseBtnDisabled}`);
  console.log(`Console errors: ${errors.length > 0 ? errors.join('; ') : 'None'}`);
});