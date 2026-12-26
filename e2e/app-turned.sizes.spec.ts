import type { Page } from "@playwright/test";
import { App, expect, frames, test, WITHOUT_MOTION } from "./app";
import { written } from "./app-parts";
import { openAnew } from "./bench";
import { misplaced, settled } from "./look-checks";

test.use(WITHOUT_MOTION);

type Size = readonly [width: number, height: number];
const PHONE: Size = [390, 844];
const PHONE_TURNED: Size = [844, 390];
const TABLET: Size = [834, 1194];
const TABLET_TURNED: Size = [1194, 834];

const resize = (page: Page, [width, height]: Size) =>
  page.setViewportSize({ width, height });

for (const [what, from, to] of [
  ["phone", PHONE, PHONE_TURNED],
  ["phone held sideways", PHONE_TURNED, PHONE],
  ["tablet", TABLET, TABLET_TURNED],
  ["tablet held sideways", TABLET_TURNED, TABLET],
] as const)
  test(`${what}: a constant half typed stays open, and a mistake after the turn brings back the value from before`, async ({
    page,
  }) => {
    const app = new App(page, false);
    await resize(page, from);
    await app.open("#sim=junction&U=0.1&c.Wg_Si=1.15");
    await app.press(app.button("Konstanten geändert"));
    const field = page.getByRole("textbox", { name: "Bandlücke" });
    await field.fill("1,2");
    await written(page, /c\.Wg_Si=1\.2$/);
    await resize(page, to);
    await expect(field).toBeFocused();
    await expect(field).toHaveValue("1,2");
    await field.pressSequentially("x");
    await expect(field).toHaveAttribute("aria-invalid", "true");
    await written(page, /c\.Wg_Si=1\.15$/);
    await field.press("Tab");
    await expect(field).toHaveValue("1,15");
  });

test("the fields of the constants are 16px on a phone, or iOS would zoom in", async ({
  page,
}) => {
  const app = new App(page, false);
  for (const size of [[360, 740], PHONE, PHONE_TURNED, [667, 375]] as const) {
    await resize(page, size);
    await openAnew(app, "#sim=junction&U=0.1&c.Wg_Si=1.15");
    await app.press(app.button("Konstanten geändert"));
    await expect(
      page.getByRole("textbox", { name: "Bandlücke" }),
      String(size),
    ).toHaveCSS("font-size", "16px");
  }
});

test("a wide window has its panels beside the bench, however low it is", async ({
  page,
}) => {
  const app = new App(page, false);
  for (const size of [
    [1194, 667],
    [1133, 577],
    [1024, 500],
  ] as const) {
    await resize(page, size);
    await openAnew(app, "#sim=mosfet");
    const panel = app.panel("Messung");
    await expect(panel).toBeVisible();
    await expect(app.device).toBeInViewport({ ratio: 1 });
    const [device, side] = [
      await app.device.boundingBox(),
      await panel.boundingBox(),
    ];
    expect(device!.x + device!.width).toBeLessThanOrEqual(side!.x);
  }
});

test("an edge between two sidebars says the width one sees, also where there is less room", async ({
  page,
}) => {
  const app = new App(page, false);
  await resize(page, [1700, 900]);
  await app.open("#sim=junction");
  await app.openPanel("Landkarte der Effekte");
  const NAMES = ["Messung", "Landkarte der Effekte"];
  const edge = (name: string) =>
    app.panel(name).getByRole("separator", { name: /^Breite/ });
  for (const name of NAMES) await edge(name).press("End");
  for (const width of [1700, 1600]) {
    await resize(page, [width, 900]);
    await frames(page, 10);
    for (const name of NAMES) {
      const shown = (await app.panel(name).boundingBox())!.width;
      const said = Number(await edge(name).getAttribute("aria-valuenow"));
      expect(Math.abs(shown - said), `${name}, ${width}`).toBeLessThan(1);
    }
  }
});

test("the header of a window made narrower and wider is that of one just opened", async ({
  page,
}) => {
  const app = new App(page, false);
  const header = () =>
    page
      .getByRole("banner")
      .locator("button, [role=tab]")
      .evaluateAll((all) =>
        all
          .filter((one) => one.checkVisibility({ visibilityProperty: true }))
          .map((one) => {
            const { x, y, width } = one.getBoundingClientRect();
            return [one.ariaLabel ?? one.textContent, x, y, width]
              .map((part) =>
                typeof part === "number" ? Math.round(part) : part,
              )
              .join(" ");
          }),
      );
  const HASH = "#sim=junction&U=0.1&c.Wg_Si=0.4";
  const WIDTHS = [1500, 1300, 1112, 1024, 834, 700, 640];
  const fresh = new Map<number, string[]>();
  for (const width of WIDTHS) {
    await resize(page, [width, 900]);
    await openAnew(app, HASH);
    await frames(page, 10);
    fresh.set(width, await header());
  }
  await resize(page, [WIDTHS[0], 900]);
  await openAnew(app, HASH);
  for (const width of [...WIDTHS, ...WIDTHS.toReversed()]) {
    await resize(page, [width, 900]);
    await expect.poll(header, `${width} px`).toEqual(fresh.get(width));
  }
});

for (const [name, least] of [
  ["Messung", 280],
  ["Landkarte der Effekte", 300],
  ["Anleitung", 280],
] as const)
  test(`“${name}” drawn as narrow as it goes holds all it shows, without scrolling sideways`, async ({
    page,
  }) => {
    const app = new App(page, false);
    await resize(page, [1440, 900]);
    await app.open("#sim=mosfet");
    // The chart with the longest head: its name, linear and log
    await app.pick(/^Diagramm wählen: /, "Übertragungskennlinie");
    if (!(await app.panel(name).isVisible())) await app.openPanel(name);
    const separator = app
      .panel(name)
      .getByRole("separator", { name: /^Breite/ });
    await separator.press("Home");
    await settled(page);
    const { width } = (await app.panel(name).boundingBox())!;
    expect(Math.round(width)).toBeLessThanOrEqual(least);
    expect(await misplaced(page)).toEqual([]);
    const across = await app
      .panel(name)
      .evaluate((panel) =>
        [panel, ...panel.querySelectorAll("*")]
          .filter(
            (one) =>
              /auto|scroll/.test(getComputedStyle(one).overflowX) &&
              one.scrollWidth > one.clientWidth + 1,
          )
          .map((one) => one.className),
      );
    expect(across, "nothing scrolls sideways").toEqual([]);
  });
