import { expect, it } from "vitest";

import { type Constant, CONSTANTS, constantsWith } from "~/lib/constants";
import { crystal } from "~/lib/crystal";
import { junction } from "~/lib/junction";
import { type Patch, settingsWith } from "~/lib/parameters";

const DEVICES = { crystal, junction };

const CASES: [keyof typeof DEVICES, Patch][] = [
  ["crystal", {}],
  ["crystal", { ND: 0, NA: 1e17, T: 50, U: 20 }],
  ["crystal", { T: 600, U: -20, light: 1 }],
  ["crystal", { material: "GaN", hnu: 3.5, light: 1, U: 1 }],
  ["junction", { U: 0 }],
  ["junction", { U: 0.6, light: 0.5 }],
  ["junction", { U: -16, ND: 1e17 }],
  ["junction", { material: "Ge", T: 600, U: -1 }],
  ["junction", { material: "GaN", T: 50, U: 2 }],
  ["junction", { metal: true, U: 0.4 }],
];

// The transistors have the same in their own folders.
it.each(CASES)(
  "in the %s with %o all is finite with any constant at either of its limits",
  (simulation, given) => {
    const settings = settingsWith(simulation, given);
    for (const name of Object.keys(CONSTANTS) as Constant[])
      for (const value of [CONSTANTS[name].min, CONSTANTS[name].max]) {
        const { values, profile, regions } = DEVICES[simulation].solve(
          settings as never,
          constantsWith({ [name]: value }),
        );
        // Where nothing conducts r_d is endless, and "∞" stands there.
        const { rd: _, ...others } = values as Record<string, number>;
        // A metal has no bands.
        const { from } = regions.find(({ kind }) => kind !== "metal")!;
        const { to } = regions.at(-1)!;
        const places = [0, 0.1, 0.2, 0.21, 0.3, 0.7, 1].map(
          (share) => from + share * (to - from),
        );
        const lines = Object.entries(profile(places)).map(
          ([line, all]) => [line, Array.from(all)] as const,
        );
        const bad = [...Object.entries(others), ...lines].filter(
          ([, one]) => ![one].flat().every(Number.isFinite),
        );
        expect(bad, `${name} = ${value}`).toEqual([]);
      }
  },
);
