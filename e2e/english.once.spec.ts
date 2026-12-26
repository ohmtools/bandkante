import { drawn, expect, test, WITHOUT_MOTION } from "./app";
import { BENCHES, expectApart, surface, touchables, SIZES } from "./bench";
import { everyView } from "./look-views";

everyView("en");

test.use(WITHOUT_MOTION);

for (const { width, height } of SIZES)
  test(`English, ${width} × ${height}: the names fit, too`, async ({
    browser,
  }) => {
    const context = await browser.newContext({
      viewport: { width, height },
      locale: "en-US",
      baseURL: test.info().project.use.baseURL,
      reducedMotion: "reduce",
      serviceWorkers: "block",
    });
    const page = await context.newPage();
    for (const { sim } of BENCHES) {
      await page.goto("about:blank");
      await page.goto(`/#sim=${sim}`);
      await drawn(page.getByRole("img", { name: /^Effect: / }));
      await expect(surface(page)).toBeVisible();
      const all = await touchables(page);
      expectApart(all);
      for (const { name, x, width: own } of all) {
        expect(x, name).toBeGreaterThanOrEqual(0);
        expect(x + own, name).toBeLessThanOrEqual(width);
      }
    }
    await context.close();
  });
