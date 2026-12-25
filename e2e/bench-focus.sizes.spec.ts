import type { Page } from "@playwright/test";
import { App, expect, frames, test, WITHOUT_MOTION } from "./app";
import { openAnew } from "./bench";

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

const WITH_A_VALUE_LESS = [
  "a tablet that shares its screen",
  "a lower window",
  "a small phone",
];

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
      test.fail(
        simulation === "bipolar" && WITH_A_VALUE_LESS.includes(what),
        "The values of w_B and L_n go without a word.",
      );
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
          await resize(page, to);
          if (
            await page.evaluate(() => document.activeElement === document.body)
          )
            lost.push(`${name} (${from} → ${to})`);
        }
      }
      expect(lost).toEqual([]);
    });
