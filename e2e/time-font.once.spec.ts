import { expect, test, WITHOUT_MOTION } from "./app";
import { boxOf } from "./bench";

// Text at 200 %, set in the browser: only Chromium lets a test set it.
test.use({
  ...WITHOUT_MOTION,
  viewport: { width: 390, height: 844 },
  launchOptions: { args: ["--blink-settings=defaultFontSize=32"] },
});

test("390 × 844 with a font of 32px: the button of the speed stands wholly on the screen", async ({
  app,
}) => {
  await app.open("#sim=junction");
  const { x, width } = await boxOf(app.button(/^Geschwindigkeit: /));
  expect(x).toBeGreaterThanOrEqual(0);
  expect(x + width).toBeLessThanOrEqual(390);
});

test("360 × 740 with a font of 32px: the widths of the regions stand wholly on the screen", async ({
  app,
  page,
}) => {
  await page.setViewportSize({ width: 360, height: 740 });
  await app.open("#sim=bipolar");
  for (const name of [
    "Weite des Emitters",
    "Weite der Basis",
    "Weite des Kollektors",
  ]) {
    const width = app.value(name);
    await expect(width).toBeVisible();
    await width.scrollIntoViewIfNeeded();
    await expect(width, name).toBeInViewport({ ratio: 1 });
  }
});
