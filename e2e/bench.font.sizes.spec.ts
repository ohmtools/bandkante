import { drawn, expect, test, WITHOUT_MOTION } from "./app";
import {
  BENCHES,
  boxOf,
  expectApart,
  openAnew,
  steps,
  touchables,
  withoutOldNoise,
} from "./bench";

// The font someone sets in the browser, which the media queries follow, too: only Chromium lets a test set it.
test.use({
  ...WITHOUT_MOTION,
  launchOptions: { args: ["--blink-settings=defaultFontSize=24"] },
});
test.beforeEach(withoutOldNoise);
test.skip(({ browserName }) => browserName !== "chromium", "no such setting");

for (const size of [
  { width: 360, height: 740, old: false },
  { width: 390, height: 844, old: false },
  { width: 844, height: 390, old: false },
  { width: 834, height: 1194 },
  { width: 1194, height: 834, old: false },
  { width: 1440, height: 900 },
  { width: 1920, height: 1080 },
])
  test(`${size.width} × ${size.height} with a font of 24px: everything can be reached, nothing sticks out at the sides`, async ({
    app,
    page,
  }) => {
    test.fail(
      !!process.env.OLD && "old" in size,
      "the old one leaves out what has no room",
    );
    await page.setViewportSize(size);
    for (const { sim, sources, widths, badges } of BENCHES) {
      await openAnew(app, `#sim=${sim}`);
      await drawn(app.lens);
      expect((await boxOf(app.device)).height).toBeGreaterThanOrEqual(94);
      expect((await boxOf(app.lens)).height).toBeGreaterThanOrEqual(94);
      for (const name of sources)
        await expect(app.value(name)).toBeInViewport({ ratio: 1 });
      const { back, forward, speed } = steps(app);
      for (const one of [
        ...widths.map((name) => app.value(name)),
        ...badges.map((name) => app.computed(name)),
        back,
        forward,
        speed,
      ]) {
        await expect(one).toBeVisible();
        await one.scrollIntoViewIfNeeded();
        await expect(one).toBeInViewport({ ratio: 1 });
      }
      const tabs = await page.getByRole("tab").allInnerTexts();
      for (const { name, x, width } of await touchables(page)) {
        // Tabs that do not fit scroll in their list.
        if (tabs.includes(name)) continue;
        expect(x, name).toBeGreaterThanOrEqual(0);
        expect(x + width, name).toBeLessThanOrEqual(size.width);
      }
    }
  });

test("the bench grows with the font: fields and buttons keep their text inside", async ({
  app,
  page,
}) => {
  await page.setViewportSize({ width: 1920, height: 1080 });
  await openAnew(app, "#sim=bipolar");
  expect((await boxOf(app.value("Kollektor"))).height).toBeCloseTo(36, 0);
  expectApart(await touchables(page));
});
