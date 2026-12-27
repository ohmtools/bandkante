import { expect, test, WITHOUT_MOTION } from "./app";
import { boxOf, openAnew } from "./bench";

// Text at 200 %, set in the browser: only Chromium lets a test set it.
test.use({
  ...WITHOUT_MOTION,
  launchOptions: { args: ["--blink-settings=defaultFontSize=32"] },
});

test("390 × 844 with a font of 32px: the drawer of the speed keeps its fields inside", async ({
  app,
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await openAnew(app, "#sim=bipolar");
  await app.press(app.button(/^Geschwindigkeit: /));
  const field = page
    .getByRole("dialog")
    .getByRole("button", { name: /^Zeitlupe: / });
  await expect(field).toBeVisible();
  const { x, width } = await boxOf(field);
  expect(x + width).toBeLessThanOrEqual(390);
});
