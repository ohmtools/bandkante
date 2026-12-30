import type { Page } from "@playwright/test";
import { App, expect, frames, test, WITHOUT_MOTION } from "./app";
import { openAnew, surface } from "./bench";

test.use(WITHOUT_MOTION);

type Size = readonly [width: number, height: number];
const WINDOWS: Record<string, [Size, Size]> = {
  "a phone turned": [
    [390, 844],
    [844, 390],
  ],
  "a small tablet turned": [
    [744, 1133],
    [1133, 744],
  ],
  "a tablet turned": [
    [834, 1194],
    [1194, 834],
  ],
  "a tablet that shares its screen": [
    [834, 1194],
    [390, 1194],
  ],
  "a narrower window": [
    [1500, 900],
    [1300, 900],
  ],
  "a lower window": [
    [1300, 900],
    [1300, 500],
  ],
  "a small phone": [
    [390, 844],
    [320, 568],
  ],
};

/** Calculated values below the transistor that stand there only where there is room */
const VALUE = /^(wB|Ln) = /;

const resize = async (page: Page, [width, height]: Size) => {
  await page.setViewportSize({ width, height });
  await frames(page, 4);
};

/** All that Tab reaches, or with `focus` the one of that place, which gets the focus */
const reachable = (page: Page, focus?: number) =>
  page.evaluateHandle((focus) => {
    const all = [
      ...document.querySelectorAll<HTMLElement>("button, a, [tabindex]"),
    ].filter(
      (one) =>
        one.tabIndex >= 0 &&
        !one.closest("[inert]") &&
        one.checkVisibility({ visibilityProperty: true }),
    );
    if (focus !== undefined) all[focus].focus();
    return all;
  }, focus);

for (const [what, sizes] of Object.entries(WINDOWS))
  for (const simulation of ["bipolar", "mosfet"])
    test(`${what}, ${simulation}: no button that goes leaves the focus to the page`, async ({
      page,
    }) => {
      const app = new App(page, false);
      const lost: string[] = [];
      for (const [from, to] of [sizes, sizes.toReversed() as [Size, Size]]) {
        await resize(page, from);
        await openAnew(app, `#sim=${simulation}&c.Wg_Si=1.15`);
        const all = await reachable(page);
        await resize(page, to);
        const gone = await all.evaluate((all) =>
          all.flatMap((one, i) =>
            one.checkVisibility({ visibilityProperty: true }) ? [] : [i],
          ),
        );
        for (const i of gone) {
          await resize(page, from);
          const name = await (
            await reachable(page, i)
          ).evaluate((all, i) => all[i].ariaLabel ?? all[i].innerText, i);
          if (VALUE.test(name)) continue;
          await resize(page, to);
          if (
            await page.evaluate(() => document.activeElement === document.body)
          )
            lost.push(`${name} (${from} → ${to})`);
        }
      }
      expect(lost).toEqual([]);
    });

test("what the focus reaches in a low window lies above the sources, not behind them", async ({
  page,
}) => {
  const app = new App(page, false);
  for (const size of [
    [390, 560],
    [834, 600],
    [1300, 600],
  ] as const)
    for (const simulation of ["bipolar", "mosfet"]) {
      await resize(page, size);
      await openAnew(app, `#sim=${simulation}`);
      const hidden = await (
        await reachable(page)
      ).evaluate((all) =>
        all
          .filter((one) => one.closest(".bench"))
          .filter((one) => {
            document.querySelector("main")!.scrollTo(0, 0);
            one.focus();
            const { x, y, width, height } = one.getBoundingClientRect();
            const top = document.elementFromPoint(
              x + width / 2,
              y + height / 2,
            );
            return !one.contains(top);
          })
          .map((one) => one.ariaLabel ?? one.innerText),
      );
      expect(hidden, `${simulation} at ${size.join(" × ")}`).toEqual([]);
    }
});

for (const size of [
  [390, 844],
  [844, 390],
] as const)
  test(`${size.join(" × ")}: the closed card of the guide leaves the focus to the device`, async ({
    page,
  }) => {
    const app = new App(page, false);
    await resize(page, size);
    await app.open("#sim=junction");
    const close = app.button("Schließen");
    for (const way of ["key", "pointer"]) {
      await app.button("Anleitung").click();
      await close.focus();
      if (way === "key") await close.press("Enter");
      else await close.click();
      await expect(close).toHaveCount(0);
      await expect(surface(page), way).toBeFocused();
    }
  });
