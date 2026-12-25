import { describe, expect, it } from "vitest";

import { DEFAULTS } from "~/lib/constants";
import type { State } from "~/lib/device";
import { DEVICES } from "~/lib/devices";
import { INITIAL } from "~/lib/parameters";
import type { SettingsOf, Simulation } from "~/lib/settings";

import { expectClose, reference } from "../../test/reference";
import { placesOf } from "./places";

function solved<S extends Simulation>(
  simulation: S,
  given: Partial<SettingsOf[S]> = {},
): State {
  const settings = { ...INITIAL[simulation], ...given };
  return DEVICES[simulation].solve(settings, DEFAULTS);
}

interface Expected {
  regions: unknown[];
  blocks: { u0: number; u1: number; rho: number; E0?: number; E1?: number }[];
  effect: number;
  light?: { lamp: number; corners: number[][] };
}

const cases = reference<
  Partial<SettingsOf[Simulation]>,
  Expected,
  { sim: Simulation; size: [number, number] }
>("pictures-places").cases.filter(({ expected }) => expected.regions);

describe("regions, blocks of charge and light on the screen", () => {
  it.each(cases)("$name", ({ sim, given, expected, size, tolerance }) => {
    const { regions, blocks, effect, lamp, lit } = placesOf(solved(sim, given));
    expect(regions).toHaveLength(expected.regions.length);
    expectClose(regions, expected.regions, tolerance!, 1e-5);

    // A zone that has met the other one leaves no block behind.
    const seen = blocks.filter(({ u0, u1 }) => u1 - u0 > 1e-9);
    expect(seen).toHaveLength(expected.blocks.length);
    expected.blocks.forEach(({ E0, E1, ...block }, i) => {
      expectClose(seen[i], block, tolerance!, 1e-5);
      if (E0 === undefined) return;
      expectClose(seen[i].fieldFrom, E0, tolerance!, 0.1);
      expectClose(seen[i].fieldTo, E1, tolerance!, 0.1);
    });

    expectClose(effect, expected.effect, tolerance!);

    if (!expected.light) return expect(lit).toBeNull();
    const [, , right, left] = expected.light.corners;
    expectClose(lamp, expected.light.lamp, tolerance!);
    expectClose(
      [lit!.u0 * size[0], lit!.u1 * size[0]],
      [left[0], right[0]],
      tolerance!,
    );
  });
});

it.each<[Simulation, Partial<SettingsOf[Simulation]>]>([
  ["crystal", {}],
  ["junction", { U: -5 }],
  ["junction", { metal: true }],
  ["bipolar", {}],
  ["bipolar", { WB: 5e-6 }],
  ["mosfet", {}],
])("a place in the %s %o leads to the screen and back", (simulation, given) => {
  const { uOf, xOf } = placesOf(solved(simulation, given));
  for (let i = 0; i <= 100; i++)
    expect(uOf(xOf(i / 100))).toBeCloseTo(i / 100, 9);
});

it("the light in a depletion zone is never narrower than one can see", () => {
  const { lamp, lit } = placesOf(
    solved("junction", { light: 1, Wp: 1e-5, Wn: 0.05, lamp: 0.9 }),
  );
  expect(lit!.u1 - lit!.u0).toBeGreaterThanOrEqual(0.02);
  expect(lamp).toBeGreaterThan(lit!.u0);
});
