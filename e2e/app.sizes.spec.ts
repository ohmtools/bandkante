import { App, expect, test, WITHOUT_MOTION } from "./app";
import { ACTIONS, guide } from "./app-parts";
import { boxOf } from "./bench";
import { settled } from "./look-checks";
import { everyView, IPAD, PHONES, SIDEWAYS, TOUCH } from "./look-views";

everyView("de");

test.describe("the header", () => {
  test.use(WITHOUT_MOTION);

  for (const width of [360, 640, 700, 768, 1024, 1112, 1280, 1440, 1920])
    test(`${width} px wide: one row, the name of the app wholly there or not at all`, async ({
      page,
    }) => {
      await page.setViewportSize({ width, height: 900 });
      const app = new App(page, false);
      // With the hint on changed constants there is the least room
      await app.open("#sim=junction&U=0.1&c.Wg_Si=0.4");
      await settled(page);
      const banner = page.getByRole("banner");
      const { height } = await boxOf(banner.locator("> div").first());
      expect(height).toBeLessThanOrEqual(58);
      const name = banner
        .locator(":not(h1)")
        .getByText("Bandkante", { exact: true });
      if (await name.isVisible()) {
        const cut = await name.evaluate((one) => {
          const range = document.createRange();
          range.selectNodeContents(one);
          return (
            range.getBoundingClientRect().right -
            one.getBoundingClientRect().right
          );
        });
        expect(cut).toBeLessThanOrEqual(1);
      }
      const tabs = page
        .getByRole("tablist", { name: "Simulationen" })
        .getByRole("tab");
      const boxes = [];
      for (const button of [
        ...(width < 640 ? [] : await tabs.all()),
        app.button("Ergebnisse unzuverlässig"),
        ...ACTIONS.map((name) => app.button(name)),
      ]) {
        await expect(button).toBeInViewport({ ratio: 1 });
        boxes.push(await boxOf(button));
      }
      for (const [i, box] of boxes.slice(1).entries())
        expect(box.x).toBeGreaterThanOrEqual(boxes[i].x + boxes[i].width - 0.5);
      expect(new Set(boxes.map(({ y, height }) => y + height / 2)).size).toBe(
        1,
      );
    });
});

test.describe("on a tablet", () => {
  test.use({ viewport: IPAD, ...TOUCH, ...WITHOUT_MOTION });

  test("a panel is a sheet at the right edge, over the device; a tap beside it closes it", async ({
    page,
  }) => {
    const app = new App(page, false);
    await app.open();
    const sheet = page.getByRole("dialog", { name: "Messung", exact: true });
    await expect(sheet).toHaveCount(0);
    await app.press(app.button("Messung"));
    await expect(sheet).toBeVisible();
    await settled(page);
    const { x, width, height } = await boxOf(sheet);
    expect(Math.round(x + width)).toBe(IPAD.width);
    expect(width).toBeGreaterThanOrEqual(379);
    expect(width).toBeLessThan(IPAD.width - 200);
    expect(height).toBeGreaterThan(1000);
    await page.touchscreen.tap(60, 700);
    await expect(sheet).toHaveCount(0);
  });

  test("the guide is a card above the device here, too", async ({ page }) => {
    const app = new App(page, false);
    await app.open();
    const steps = guide(app);
    await steps.open();
    const { y, height } = await boxOf(steps.title);
    expect(y + height).toBeLessThanOrEqual((await boxOf(app.device)).y);
    await expect(app.device).toBeInViewport({ ratio: 1 });
  });
});

test.describe("a phone turned sideways", () => {
  test.use({ viewport: PHONES[1], ...TOUCH, ...WITHOUT_MOTION });

  test("keeps the simulation, its settings and the step of the guide", async ({
    page,
  }) => {
    const app = new App(page, true);
    await app.open();
    const steps = guide(app);
    await steps.open();
    await steps.goTo(3);
    await page.setViewportSize(SIDEWAYS);
    await expect(steps.title).toHaveText(/^Kurzes Bahngebiet/);
    await expect(app.value("Spannung")).toHaveText("300 mV");
    await expect(
      page.getByRole("tab", { name: "pn", exact: true }),
    ).toHaveAttribute("aria-selected", "true");
    await page.setViewportSize(PHONES[1]);
    await expect(steps.title).toHaveText(/^Kurzes Bahngebiet/);
    await expect(app.device).toBeInViewport({ ratio: 1 });
  });
});
