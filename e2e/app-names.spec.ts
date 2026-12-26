import type { Locator, Page } from "@playwright/test";
import { drawn, expect, test, WITHOUT_MOTION } from "./app";
import { BENCHES } from "./bench";

test.use(WITHOUT_MOTION);

/** All that one reads or hears: texts, names, values, tooltips */
const said = (page: Page) =>
  page.evaluate(() => {
    const all = [document.title, document.body.innerText];
    for (const element of document.querySelectorAll("*"))
      for (const name of [
        "aria-label",
        "aria-valuetext",
        "aria-description",
        "title",
        "placeholder",
      ])
        all.push(element.getAttribute(name) ?? "");
    return all.flatMap((text) => text.split("\n"));
  });
/** An index as it is written in the code, a place that nobody filled, a value that is none */
const isRaw = (text: string) => /_|\{\{|undefined|\bNaN\b|\[object/.test(text);

for (const locale of ["de-DE", "en-GB"])
  test.describe(locale, () => {
    test.use({ locale });

    for (const { sim } of BENCHES)
      test(`${sim}: no text and no name shows how it is written in the code`, async ({
        app,
        page,
      }) => {
        await page.goto(`/#sim=${sim}`);
        await drawn(page.getByRole("img", { name: /^(Effekt|Effect): / }));
        expect((await said(page)).filter(isRaw)).toEqual([]);
        for (const [button, opened] of [
          ...(app.phone
            ? [[/^(Aufbau|Setup)$/, page.getByRole("dialog")]]
            : []),
          ...[
            /^(Messung|Measurement)$/,
            /^(Landkarte der Effekte|Map of effects)$/,
          ].map((name) => [name, page.getByRole("region", { name })]),
          [
            /^(Voreinstellungen|Presets)$/,
            page.getByRole("menuitemradio").first(),
          ],
        ] as [RegExp, Locator][]) {
          // The measurement is open from the start where it has room.
          if (!(await opened.isVisible())) await app.press(app.button(button));
          await expect(opened).toBeVisible();
          expect((await said(page)).filter(isRaw), String(button)).toEqual([]);
          if (app.phone) {
            await page.keyboard.press("Escape");
            await expect(opened).toBeHidden();
          }
        }
      });
  });
