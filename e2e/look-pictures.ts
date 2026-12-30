import type { ViewportSize } from "@playwright/test";
import { App, expect, picture, test } from "./app";
import { boxOf, link } from "./bench";
import { clashes, noteWriting, written } from "./pictures";

const LENSES = {
  crystal: ["bands", "densities"],
  junction: ["bands", "field", "densities", "minorities"],
  bipolar: ["bands", "field", "densities", "minorities", "currents"],
  mosfet: ["cross", "along"],
};

/** Tests of every lens at the sizes given: no text lies on another */
export function textsApart(
  sizes: { viewport: ViewportSize; hasTouch?: boolean; isMobile?: boolean }[],
) {
  for (const size of sizes)
    for (const [sim, lenses] of Object.entries(LENSES))
      test.describe(() => {
        test.use(size);
        const { width, height } = size.viewport;
        test(`${width} × ${height}, ${sim}: no text of a lens lies on another or leaves its picture`, async ({
          page,
        }) => {
          const app = new App(page, !!size.isMobile);
          await noteWriting(page);
          const found: string[] = [];
          for (const lens of lenses)
            for (const given of sim === "junction"
              ? [{}, { U: -5 }, { material: "GaN", U: -8 }]
              : [{}]) {
              await page.goto("about:blank");
              await app.open(link(sim, { ...given, lens }));
              await expect.poll(() => picture(app.lens)).not.toBe(0);
              const box = await boxOf(app.lens);
              for (const clash of clashes(
                await written(app.lens),
                box.width,
                box.height,
              ))
                found.push(`${lens}, ${JSON.stringify(given)}: ${clash}`);
            }
          expect(found).toEqual([]);
        });
      });
}
