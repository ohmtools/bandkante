import type { Locator } from "@playwright/test";
import { expect, test, WITHOUT_MOTION } from "./app";
import { measurement } from "./app-parts";
import { at, calculated, closeFormula, openFormula, VALUES } from "./values";

test.use({
  ...WITHOUT_MOTION,
  viewport: { width: 360, height: 740 },
  isMobile: true,
  hasTouch: true,
});

/** What of an element can be scrolled sideways, itself included */
const sideways = (one: Locator) =>
  one.evaluate((element) =>
    [element, ...element.querySelectorAll("*")]
      .filter(
        (e) =>
          e.scrollWidth > e.clientWidth + 1 &&
          /auto|scroll/.test(getComputedStyle(e).overflowX),
      )
      .map((e) => `${e.scrollWidth} > ${e.clientWidth}: ${e.textContent}`),
  );

/** A depletion zone from contact to contact has formulas of its own. */
const FULL = { "Weite der RLZ": "", "Größte Feldstärke": "" };
const THROUGH = ["ND=1e14", "Wn=1e-4", "U=-8"];
const FORMS = [
  ...VALUES,
  {
    device: "a pn junction that is depleted throughout",
    hash: at("junction", "NA=1e14", "Wp=1e-4", ...THROUGH),
    pages: FULL,
  },
  {
    device: "a Schottky diode that is depleted throughout",
    hash: at("junction", "metal=1", ...THROUGH),
    pages: FULL,
  },
];

for (const { device, hash, pages } of FORMS)
  test(`${device}: every formula fits a screen of 360 px without scrolling sideways`, async ({
    app,
  }) => {
    await app.open(hash);
    const [here, there]: string[][] = [[], []];
    for (const name of Object.keys(pages))
      ((await calculated(app, name).count()) ? here : there)!.push(name);
    const fits = async (name: string) => {
      const formula = await openFormula(app, name, "keyboard");
      expect(await sideways(formula), name).toEqual([]);
      const { x, width } = (await formula.boundingBox())!;
      expect(x, name).toBeGreaterThanOrEqual(0);
      expect(x + width, name).toBeLessThanOrEqual(360);
      await closeFormula(app, formula);
    };
    for (const name of here!) await fits(name);
    await measurement(app);
    // On a low device the diffusion length has no room.
    for (const name of there!)
      if (await calculated(app, name).count()) await fits(name);
  });
