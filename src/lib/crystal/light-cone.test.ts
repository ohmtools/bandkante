import { expect, test } from "vitest";

import { changed, type Given, solved } from "./testing";

/** As many places as the lens draws */
const PLACES = 240;

test.each<[Given, Parameters<typeof changed>[1]]>([
  [{ ND: 0, NA: 1e16, U: -20, light: 0.5 }, { light: 0 }],
  [{ tau0: 1e-7, U: 10, light: 0.5 }, { light: 0.4 }],
])(
  "where the light ends a process begins as smooth as the picture before it: %o → %o",
  (before, change) => {
    const shown = solved(before);
    const process = changed(shown, change);
    const places = Array.from(
      { length: PLACES + 1 },
      (_, i) => (i / PLACES) * shown.settings.length,
    );
    const [was, now] = [shown, process.at(1e-9 * process.duration)].map(
      (state) => state.profile(places),
    );
    for (const name of ["n", "p"] as const)
      now[name].forEach((density, i) => {
        const decades = Math.abs(Math.log10(density / was[name][i]));
        expect(decades, `${name} at ${i}`).toBeLessThan(0.05);
      });
  },
);
