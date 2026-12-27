import { expect, test, WITHOUT_MOTION } from "./app";
import { boxOf } from "./bench";

// Text at 200 %, set in the browser: only Chromium lets a test set it.
test.use({
  ...WITHOUT_MOTION,
  viewport: { width: 390, height: 844 },
  launchOptions: { args: ["--blink-settings=defaultFontSize=32"] },
});

test("390 × 844 with a font of 32px: the range of a value field stands wholly on the screen", async ({
  app,
  page,
}) => {
  await app.open("#sim=junction");
  await app.press(app.value("Spannung"));
  const { x, width } = await boxOf(page.getByText(/^Bereich /));
  expect(x).toBeGreaterThanOrEqual(0);
  expect(x + width).toBeLessThanOrEqual(390);
});
