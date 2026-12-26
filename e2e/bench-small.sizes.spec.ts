import { expect, test, WITHOUT_MOTION } from "./app";
import { boxOf, openAnew } from "./bench";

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
