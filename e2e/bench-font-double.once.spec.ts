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

for (const [name, sim, size, panel, button] of [
  [
    "phone",
    "bipolar",
    { width: 390, height: 844 },
    "Messung",
    /^Diagramm wählen: /,
  ],
  [
    "computer",
    "bipolar",
    { width: 1440, height: 900 },
    "Messung",
    /^Diagramm wählen: /,
  ],
  [
    "computer",
    "mosfet",
    { width: 1440, height: 900 },
    "Landkarte der Effekte",
    /^Achsen: /,
  ],
] as const)
  test(`${name}, font of 32px: what chooses in "${panel}" stays inside the panel`, async ({
    app,
    page,
  }) => {
    await page.setViewportSize(size);
    await openAnew(app, `#sim=${sim}`);
    await app.press(app.button(panel));
    const choice = page.getByRole("button", { name: button });
    await expect(choice).toBeVisible();
    const { x, right, left, end } = await choice.evaluate((one) => {
      const around = one.closest("section") ?? document.body;
      const text = document.createRange();
      text.selectNodeContents(one);
      const inside = text.getBoundingClientRect();
      const outside = around.getBoundingClientRect();
      return {
        x: inside.x,
        right: inside.right,
        left: outside.x,
        end: Math.min(outside.right, innerWidth),
      };
    });
    expect(x).toBeGreaterThanOrEqual(left);
    expect(right).toBeLessThanOrEqual(end);
  });
