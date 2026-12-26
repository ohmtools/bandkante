import { expect, test } from "vitest";

import { type Constant, CONSTANTS } from "~/lib/constants";

import { type Given, solved } from "./testing";

test.each<Given>([
  { U: 0 },
  { U: 0.6, light: 0.5 },
  { U: -16, ND: 1e17 },
  { material: "Ge", T: 600, U: -1 },
  { material: "GaN", T: 50, U: 2 },
  { metal: true, U: 0.4 },
  { NA: 1e17, ND: 1e17, U: 1 },
])(
  "with %o values and curves are finite with any constant at either of its limits",
  (given) => {
    for (const name of Object.keys(CONSTANTS) as Constant[])
      for (const value of [CONSTANTS[name].min, CONSTANTS[name].max]) {
        const { values, profile, regions } = solved({
          ...given,
          [`c.${name}`]: value,
        });
        // Where nothing conducts r_d is endless, and "∞" stands there.
        const { rd: _, ...others } = values as Record<string, number>;
        // A metal has no bands.
        const { from } = regions.find(({ kind }) => kind !== "metal")!;
        const { to } = regions.at(-1)!;
        const places = [0, 0.1, 0.2, 0.21, 0.3, 0.7, 1].map(
          (share) => from + share * (to - from),
        );
        const curves = Object.entries(profile(places)).map(
          ([curve, all]) => [curve, Array.from(all)] as const,
        );
        const bad = [...Object.entries(others), ...curves].filter(
          ([, one]) => ![one].flat().every(Number.isFinite),
        );
        expect(bad, `${name} = ${value}`).toEqual([]);
      }
  },
);
