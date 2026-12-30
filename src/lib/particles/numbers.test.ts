import { describe, expect, it } from "vitest";

import { DEFAULTS } from "~/lib/constants";
import type { State } from "~/lib/device";
import { DEVICES } from "~/lib/devices";
import { INITIAL } from "~/lib/parameters";
import type { SettingsOf, Simulation } from "~/lib/settings";

import { expectClose, reference } from "../../../test/reference";
import { currentsOf, noteOf, shiftOf } from "./currents";
import { dots, type Group, groupsOf } from "./standing";

const solved = <S extends Simulation>(
  simulation: S,
  given: Partial<SettingsOf[S]> = {},
) => DEVICES[simulation].solve({ ...INITIAL[simulation], ...given }, DEFAULTS);

interface Expected {
  standing: Record<string, number>;
  passing: Record<string, { count: number; rate: number }>;
  drift?: { electrons: number; holes: number };
  shift?: number;
  note?: { kind: string; share: number };
}
const { cases, dots: densities } = reference<
  { sim: Simulation; metal?: 1 },
  Expected
>("time-particles");

describe("how many carriers stand and pass", () => {
  it.each(cases)("$name", ({ given, expected, tolerance }) => {
    const { sim, metal, ...rest } = given;
    const state = solved(sim, {
      ...rest,
      ...(metal && { metal: true }),
    }) as State;

    // The reference counts those of the base and the channel with the currents.
    const groups = groupsOf(state).filter(
      ({ count, isPassing }) => count > 0 && !isPassing,
    );
    expect(groups.map(({ name }) => name).toSorted()).toEqual(
      Object.keys(expected.standing).toSorted(),
    );
    // The reference counts the minorities by the logarithm, too; they follow the root of what is stored: stored.test.ts.
    const majorities = groups.filter(({ isStored }) => !isStored);
    const numbers = (countOf: (group: Group) => number) =>
      Object.fromEntries(majorities.map((one) => [one.name, countOf(one)]));
    expectClose(
      numbers(({ count }) => count),
      numbers(({ name }) => expected.standing[name]),
      tolerance!,
    );

    const flows = currentsOf(state).filter(({ count }) => count >= 0.01);
    const passing = Object.fromEntries(
      flows.map(({ name, count, rate }): [string, object] => [
        name,
        { count, rate },
      ]),
    );
    expect(Object.keys(passing).toSorted()).toEqual(
      Object.keys(expected.passing).toSorted(),
    );
    expectClose(passing, expected.passing, tolerance!);

    if (state.simulation === "crystal") {
      const [electrons, holes] = groupsOf(state).map(({ drift }) => drift);
      expectClose({ electrons, holes }, expected.drift, tolerance!, 1e-9);
      if (expected.shift !== undefined)
        expectClose(shiftOf(state), expected.shift, tolerance!);
    }
    if (state.simulation === "bipolar") {
      if (expected.note) expectClose(noteOf(state), expected.note, tolerance!);
      else expect(noteOf(state)).toBeNull();
    }
  });

  it.each(densities as { density: number; area: number; count: number }[])(
    "$density cm⁻³ on $area are $count",
    ({ density, area, count }) =>
      expect(dots(density, area)).toBeCloseTo(count, 6),
  );
});
