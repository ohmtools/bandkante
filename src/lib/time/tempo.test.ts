import { describe, expect, it } from "vitest";

import { SIMULATIONS } from "~/lib/parameters";

import { expectClose, reference } from "../../../test/reference";
import {
  adjusted,
  automatic,
  isDefault,
  isTempo,
  lasts,
  slowUntil,
  SLOW_STEPS,
  TEMPO,
  timeAfter,
  withSlow,
} from "./tempo";

const { cases, steps } = reference<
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

  it("6τ take 0.6 to 6 s on the screen for lifetimes from 10 ns to 100 µs", () => {
    for (let decade = -8; decade <= -4; decade += 0.05) {
      const tau = 10 ** decade;
      const { slow } = adjusted(TEMPO.junction, tau, false);
      const seconds = 6 * tau * slow;
      expect(seconds).toBeGreaterThanOrEqual(0.6 * (1 - 1e-9));
      expect(seconds).toBeLessThanOrEqual(6 * (1 + 1e-9));
    }
  });
});

describe("switched on again", () => {
  const { junction } = TEMPO;
  const setTo = (slow: number) =>
    automatic(withSlow(junction, slow), 1e-5, junction.slow);

  it("it is the usual one again where a process would take too long", () => {
    expect(setTo(1e6)).toEqual(junction);
  });

  it("it stays where a process takes no longer than a few seconds", () => {
    expect(setTo(2e4)).toEqual({ ...junction, slow: 2e4 });
  });
});

describe("while stored charge flows off", () => {
  const RECOVERY = 7e-7;
  const { junction } = TEMPO;
  const slow = slowUntil(junction, RECOVERY);

  it("it runs slower, for 2 to 5 s on the screen", () => {
    for (let decade = -9; decade < -4.5; decade += 0.1) {
      const recovery = 10 ** decade;
      const seconds = recovery * slowUntil(junction, recovery);
      expect(seconds).toBeLessThanOrEqual(5 * (1 + 1e-9));
      expect(seconds).toBeGreaterThanOrEqual(2);
    }
  });

  it("never faster than afterwards, not without such a charge and not set by hand", () => {
    expect(slowUntil(junction, 1e-3)).toBe(junction.slow);
    expect(slowUntil(junction, undefined)).toBe(junction.slow);
    const byHand = withSlow(junction, 3e4);
    expect(slowUntil(byHand, RECOVERY)).toBe(3e4);
    expect(timeAfter(0, 0.3, byHand, RECOVERY)).toBeCloseTo(1e-5, 15);
  });

  it("time goes on at the usual pace from then on, and back the same way", () => {
    const shown = RECOVERY * slow;
    expect(timeAfter(0, shown / 2, junction, RECOVERY)).toBeCloseTo(
      RECOVERY / 2,
      15,
    );
    const later = timeAfter(0, shown + 1, junction, RECOVERY);
    expect(later).toBeCloseTo(RECOVERY + 1 / junction.slow, 15);
    expect(timeAfter(later, -shown - 1, junction, RECOVERY)).toBeCloseTo(0, 15);
  });
});

describe("the track of the slow motion", () => {
  it("has the steps 1, 2, 5, 10 …", () => {
    expect(SLOW_STEPS).toEqual(steps);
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
