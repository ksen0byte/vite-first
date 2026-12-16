import {expect, test} from '@playwright/test';

for (const width of [390, 1280]) {
  test(`settings actions remain visible while scrolling at ${width}px`, async ({page}) => {
    await page.setViewportSize({width, height: 600});
    await page.goto('./');
    await page.locator('#service-reaction').click();
    const footer = page.locator('#app > footer');
    await expect(footer).toBeVisible();
    const before = await footer.boundingBox();
    expect(before!.y + before!.height).toBeCloseTo(600, 0);
    const main = page.locator('#main');
    await main.evaluate(el => { el.scrollTop = el.scrollHeight; });
    expect(await main.evaluate(el => el.scrollTop)).toBeGreaterThan(0);
    expect(await footer.boundingBox()).toEqual(before);
    for (const button of await footer.locator('button').all()) {
      await expect(button).toBeInViewport({ratio: 1});
    }
    await page.locator('#back-btn').click();
    await expect(page.locator('#service-reaction')).toBeVisible();
  });
}
