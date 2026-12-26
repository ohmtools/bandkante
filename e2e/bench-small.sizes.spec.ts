import { expect, test, WITHOUT_MOTION } from "./app";
import { BENCHES, boxOf, expectApart, openAnew, touchables } from "./bench";

test.use(WITHOUT_MOTION);

for (const [width, height] of [
  [320, 568],
  [390, 844],
  [568, 320],
  [844, 390],
])
  test(`${width} × ${height}: the bar at the base's end begins below the name of the effect`, async ({
    app,
    page,
  }) => {
    await page.setViewportSize({ width, height });
    await openAnew(app, "#sim=bipolar");
    const name = page.getByRole("main").getByText("Aktiv-normal").first();
    // What one sees of the handle, not all that one can take hold of
    const bar = app.slider("Weite der Basis ziehen").locator("css=*").first();
    for (const guide of [false, true]) {
      if (guide) {
        await app.button("Anleitung").click();
        await expect(page.getByRole("heading", { level: 3 })).toBeVisible();
      }
      const { y, height } = await boxOf(name);
      expect((await boxOf(bar)).y).toBeGreaterThanOrEqual(y + height);
    }
  });

for (const [width, height] of [
  [320, 256],
  [412, 380],
  [480, 300],
  [496, 380],
])
  test(`${width} × ${height}: a window split or enlarged lays no button on another`, async ({
    app,
    page,
  }) => {
    await page.setViewportSize({ width, height });
    for (const { sim } of BENCHES) {
      await openAnew(app, `#sim=${sim}`);
      const bar = app.button(/^(Aufbau|Schritt|Pause|Geschw|Linse|Schatten)/);
      const names = await bar.evaluateAll((all) =>
        all.map((one) => one.ariaLabel),
      );
      expect(names.length, sim).toBeGreaterThanOrEqual(7);
      expectApart(
        (await touchables(page)).filter(({ name }) => names.includes(name)),
      );
    }
  });
