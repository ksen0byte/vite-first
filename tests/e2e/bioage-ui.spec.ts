import {expect, test} from '@playwright/test';

test.beforeEach(async ({page}, testInfo) => {
  await page.addInitScript(() => localStorage.clear());
  await page.goto('./');
  await page.waitForLoadState('networkidle');
  if (testInfo.config.configFile?.includes('playwright.bioage')) {
    await expect(page).toHaveTitle(await page.locator('#bioage-screen h2').innerText());
    await expect(page.locator('#ba-back-btn')).toHaveCount(0);
    await expect(page.locator('[data-localize=appTitle]')).toHaveCount(0);
  } else {
    test.skip(await page.locator('#service-bio-age').count() === 0, 'BioAge is disabled in this profile; use playwright.bioage.config.ts.');
  }
  await page.evaluate(() => {
    history.pushState({}, '', new URL('bio-age-calculator', location.href).pathname);
    dispatchEvent(new PopStateEvent('popstate'));
  });
  await page.locator('#ba-age').fill('12');
  await page.locator('#ba-time').fill('250');
});

test('BioAge before calculation', async ({page}) => {
  await expect(page.locator('#ba-result')).toHaveCSS('visibility', 'hidden');
  await expect(page).toHaveScreenshot('bioage-before.png', {fullPage: true});
});

test('BioAge after calculation preserves layout', async ({page}) => {
  const before = await page.locator('#bioage-screen > .card').nth(1).boundingBox();
  await page.locator('#ba-calculate-btn').click();
  await expect(page.locator('#ba-result')).toBeVisible();
  await expect(page.locator('#ba-result')).toHaveClass(/alert-success/);
  await expect(page.locator('#ba-output-text strong')).toHaveText(['12.59', '0.95']);
  const after = await page.locator('#bioage-screen > .card').nth(1).boundingBox();
  expect(after?.y).toBe(before?.y);
  await expect(page).toHaveScreenshot('bioage-after.png', {fullPage: true});
  await page.locator('#ba-age').fill('12.5');
  await page.locator('#ba-time').fill('250.5');
  for (const selector of ['#ba-age', '#ba-time']) {
    expect(await page.locator(selector).evaluate((input: HTMLInputElement) => input.checkValidity())).toBe(true);
  }
  await page.locator('#ba-calculate-btn').click();
  await expect(page.locator('#ba-result')).toHaveClass(/alert-success/);
});
