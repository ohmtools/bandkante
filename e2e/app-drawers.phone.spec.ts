import { expect, test, WITHOUT_MOTION } from "./app";
import { BENCHES, openAnew } from "./bench";

test.use(WITHOUT_MOTION);

test("a drawer shows no more than one heading", async ({ app, page }) => {
  for (const { sim, badges } of BENCHES) {
    await openAnew(app, `#sim=${sim}`);
    for (const button of [
      app.button("Aufbau"),
      app.button("Schatten verwalten"),
      app.button(/^Geschwindigkeit: /),
      app.computed(badges[0]),
    ]) {
      await app.press(button);
      const drawer = page.getByRole("dialog");
      await expect(drawer).toBeInViewport({ ratio: 1 });
      const headings = await drawer.getByRole("heading").all();
      const boxes = await Promise.all(headings.map((one) => one.boundingBox()));
      expect(headings.length).toBeGreaterThan(0);
      // One that only a screen reader finds is 1px wide.
      expect(boxes.filter((box) => box!.width > 1).length).toBeLessThan(2);
      await page.keyboard.press("Escape");
      await expect(drawer).toHaveCount(0);
    }
  }
});
