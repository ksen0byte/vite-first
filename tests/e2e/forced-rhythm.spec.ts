import {test, expect} from "@playwright/test";

for (const training of [true, false]) {
  test(training ? "training has no save action" : "failed rhythm assessment can be saved and reopened", async ({page}) => {
    await page.clock.install();
    await page.goto("./");
    await page.locator("#service-reaction").click();
    await page.locator("#surname-input").fill("Example");
    await page.locator("#name-input").fill("Ada");
    await page.locator("#age-input").fill("34");
    await page.locator("#gender-select").selectOption("female");
    await page.locator("#protocol-select").selectOption("forced-rhythm");
    await expect(page.locator("#mode-select")).toBeHidden();
    await expect(page.locator("#compact-preview")).toContainText("2000");
    await expect(page.locator("#rhythm-speed")).toHaveAttribute("step", "5");
    await expect(page.locator("#rhythm-acceleration")).toHaveAttribute("step", "5");
    await expect(page.locator("#rhythm-rate")).toHaveText("0.37");
    await page.locator("#rhythm-speed").fill("40");
    await expect(page.locator("#rhythm-rate")).toHaveText("0.45");
    await page.locator("#rhythm-speed").fill("30");
    await page.locator("#rhythm-training").setChecked(training);
    await page.locator("#start-test-btn").click();
    await expect(page.locator("#test-screen")).toBeVisible();
    await page.clock.runFor(35_000);
    await page.locator("#end-finish-btn").click();
    await expect(page.locator("#important-stats-group")).toContainText("Функціональна рухливість");
    await expect(page.locator("#important-stats-group")).toContainText("Сила нервових процесів");
    await expect(page.locator("#frequencyChart")).toBeVisible();
    if (training) {
      await expect(page.locator("#save-results-btn")).toHaveCount(0);
    } else {
      await page.locator("#save-results-btn").click();
      await expect(page.locator('[data-localize="feedbackStrength"]')).toBeVisible();
      await expect(page.locator('[data-localize="rhythmBlock"]')).toBeVisible();
    }
  });
}
