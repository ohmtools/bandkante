import { describe, expect, it } from "vitest";

import { SIMULATIONS } from "~/lib/parameters";

import { expectClose, reference } from "../../../test/reference";
import {
  adjusted,
  isDefault,
  isTempo,
  lasts,
  placeOfSlow,
  SLOW_STEPS,
  slowAt,
  TEMPO,
  withSlow,
} from "./tempo";

const { cases, steps, places } = reference<
  { slow: number; tau: number; running: boolean },
  { slow: number; lasts: number }
>("time-tempo") as unknown as {
  cases: {
    name: string;
    given: { slow: number; tau: number; running: boolean };
    expected: { slow: number; lasts: number };
    tolerance: number;
  }[];
  steps: number[];
  places: [slow: number, place: number][];
};

describe("the slow motion adjusts itself", () => {
  it.each(cases)("$name", ({ given, expected, tolerance }) => {
    const { slow, tau, running } = given;
    const before = { ...TEMPO.junction, slow };
    const after = adjusted(before, tau, running);
    expectClose(
      { slow: after.slow, lasts: lasts(after, tau) },
      expected,
      tolerance,
    );
    if (after.slow === slow) expect(after).toBe(before);
    const isSetByHand = { ...before, auto: false };
    expect(adjusted(isSetByHand, tau, running)).toBe(isSetByHand);
  });

  it("6τ take 0.9 to 12 s on the screen for lifetimes from 10 ns to 100 µs", () => {
    for (let decade = -8; decade <= -4; decade += 0.05) {
      const tau = 10 ** decade;
      const { slow } = adjusted(TEMPO.junction, tau, false);
      const seconds = 6 * tau * slow;
      expect(seconds).toBeGreaterThanOrEqual(0.9 * (1 - 1e-9));
      expect(seconds).toBeLessThanOrEqual(12 * (1 + 1e-9));
    }
  });
});

describe("the track of the slow motion", () => {
  it("has the steps 1, 2, 5, 10 …", () => {
    expect(SLOW_STEPS).toEqual(steps);
  });

  it.each(places)("1 : %d stands at %d", (slow, place) => {
    expect(placeOfSlow(slow)).toBeCloseTo(place, 5);
  });

  it("every step comes back from its place; beyond the ends stands the last one", () => {
    for (const slow of SLOW_STEPS) expect(slowAt(placeOfSlow(slow))).toBe(slow);
    expect(slowAt(-1)).toBe(1);
    expect(slowAt(2)).toBe(1e13);
    expect(placeOfSlow(0.5)).toBe(0);
    expect(placeOfSlow(1e14)).toBe(1);
  });

  it("set by hand it stays within the steps and is not adjusted any more", () => {
    expect(withSlow(TEMPO.junction, 3e4)).toEqual({
      ...TEMPO.junction,
      slow: 3e4,
      auto: false,
    });
    expect(withSlow(TEMPO.junction, 0).slow).toBe(1);
    expect(withSlow(TEMPO.junction, 1e20).slow).toBe(1e13);
  });
});

it("only a whole tempo within the steps is taken from the storage", () => {
  for (const simulation of SIMULATIONS) {
    expect(isTempo(TEMPO[simulation])).toBe(true);
    expect(isDefault({ ...TEMPO[simulation] }, simulation)).toBe(true);
  }
  expect(isDefault(TEMPO.bipolar, "mosfet")).toBe(false);
  for (const wrong of [
    null,
    "1",
    {},
    { ...TEMPO.crystal, slow: 0.5 },
    { ...TEMPO.crystal, slow: "5e4" },
    { ...TEMPO.crystal, step: 2 },
    { ...TEMPO.crystal, particles: 0 },
    { ...TEMPO.crystal, slow: NaN },
    { ...TEMPO.crystal, auto: 1 },
  ])
    expect(isTempo(wrong)).toBe(false);
});
