import { describe, it, vi } from "vitest";

import type { SettingsOf, Simulation } from "~/lib/settings";

import { chance } from "./random";
import { watched } from "./testing";

// The rules do not ask how fine the picture is, and every dot is compared with every other one.
vi.mock("./finer", () => ({ FINER: 1, numberOf: Math.ceil }));

type Patch<S extends Simulation> = Partial<SettingsOf[S]>;

/** What somebody changes in each simulation, without making another device */
const PATCHES: { [S in Simulation]: Patch<S>[] } = {
  crystal: [
    { T: 300 },
    { T: 700 },
    { T: 520 },
    { T: 40 },
    { U: 0 },
    { U: 5 },
    { U: -20 },
    { light: 0 },
    { light: 1 },
    { lamp: 0.2 },
    { T: 800, U: 5 },
  ],
  junction: [
    { U: 0 },
    { U: 0.65 },
    { U: -5 },
    { U: 0.4 },
    { T: 300 },
    { T: 450 },
    { light: 0 },
    { light: 1 },
    { lamp: 0.3 },
  ],
  bipolar: [
    { UBE: 0 },
    { UBE: 0.75 },
    { UCE: 5 },
    { UCE: 0.1 },
    { UCE: -0.7 },
    { WB: 1e-3 },
    { WB: 1e-4 },
    { T: 400 },
  ],
  mosfet: [
    { UGS: 0 },
    { UGS: -2 },
    { UGS: 2 },
    { UDS: -0.8 },
    { UDS: 3 },
    { UBS: -3 },
    { cut: 0.9 },
  ],
};

const START: [Simulation, Patch<Simulation>][] = [
  ["crystal", {}],
  ["crystal", { ND: 0 }],
  ["crystal", { ND: 1e15, NA: 0 }],
  ["junction", {}],
  ["junction", { NA: 1e16, ND: 1e16 }],
  ["junction", { metal: true }],
  ["bipolar", {}],
  ["bipolar", { type: "pnp" }],
  ["mosfet", {}],
  ["mosfet", { type: "pfet" }],
];

describe("no carrier comes out of nowhere, none jumps, every pair has one flash", () => {
  it.each(
    START.flatMap(([simulation, given]) =>
      [1, 2].map((seed) => [simulation, given, seed] as const),
    ),
  )("in the %s %o, whatever happens (%d)", (simulation, given, seed) => {
    let drawn = 0;
    const draw = () => chance(seed, drawn++, 77);
    const patches = PATCHES[simulation];
    const pick = () => patches[Math.floor(draw() * patches.length)];
    const watch = watched(simulation, given);
    for (let i = 0; i < 8; i++) {
      const before = watch.now().change.end.settings;
      watch.change(pick());
      const what = draw();
      if (what < 0.2)
        // back halfway
        watch.wait(2 * draw()).change(before);
      else if (what < 0.4)
        // several in the pause
        watch.change(pick()).change(pick());
      else if (what < 0.6)
        // from a while ago
        watch.wait(draw()).step(-Math.ceil(30 * draw()));
      watch.wait(2.5 * draw());
    }
    watch.wait(5);
  });
});
