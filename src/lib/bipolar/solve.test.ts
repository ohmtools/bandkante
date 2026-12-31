import { describe, expect, it } from "vitest";

import { placesOf } from "~/lib/places";

import { expectClose } from "../../../test/reference";
import { bipolar } from ".";
import { casesOf, type Given, solved } from "./testing";

interface Expected {
  case: string;
  hints: string[];
  cardHints: string[];
  limits: string[];
  rows: Record<"B" | "gamma" | "alphaT", number | null>;
  markUCE: number | null;
  currents: {
    one: number;
    two: number;
    three: number;
    four: number;
    inverse: boolean;
    exaggerated: boolean;
  };
  zonesU: number[];
}

describe("case, hints, limits and what the measurement shows", () => {
  it.each(casesOf<Expected>("bipolar"))(
    "$name",
    ({ settings, constants, expected, tolerance }) => {
      const state = bipolar.solve(settings, constants);
      const { values, shares } = state;
      expect(state.case).toBe(expected.case);
      expect(bipolar.hints(state)).toEqual(expected.hints);
      expect(bipolar.hintsOnCard(state)).toEqual(expected.cardHints);
      expect(bipolar.limits(state)).toEqual(expected.limits);
      const { B = null, gamma = null, alphaT = null } = values;
      expectClose({ B, gamma, alphaT }, expected.rows, tolerance);
      const { markUCE } = expected;
      expect(bipolar.marks(state)).toEqual(
        markUCE === null
          ? []
          : [{ parameter: "UCE", name: "satBorder", value: markUCE }],
      );
      expectClose(
        {
          one: shares.injected,
          two: shares.back,
          three: shares.recombined,
          four: shares.other,
          inverse: shares.isInverse,
          exaggerated: shares.isExaggerated,
        },
        expected.currents,
        tolerance,
        1e-12,
      );
      const { regions } = placesOf(state);
      const ends = regions.slice(0, -1).map(({ u1 }) => u1);
      expectClose(ends, expected.zonesU, tolerance);
    },
  );
});

it.each<Given>([
  {},
  { NB: 5e17, NC: 5e17, UCE: 3 },
  { NB: 5e17, NC: 5e17, UCE: 6.1 },
  { UBE: 0.02 },
  { T: 450, UBE: 0.1 },
  { UBE: 0.8, UCE: 0.1 },
  { type: "pnp", UBE: 0.9 },
])(
  "B is A_V/(1 − A_V) with A_V = γ·α_T, whatever the collector's junction adds (p. 193 to 201): %o",
  (given) => {
    const { B, gamma, alphaT } = solved(given).values;
    const AV = gamma! * alphaT!;
    expectClose(B, AV / (1 - AV), 1e-6);
  },
);

it.each<Given>([
  { NB: 1e16, NC: 1e18 },
  { NB: 1e16, WB: 5e-5 },
  { type: "pnp", NB: 1e15, WB: 3e-4, NC: 1e15 },
])(
  "the collector current rises as long as U_CE narrows the neutral base (p. 201): %o",
  (given) => {
    let last = solved({ ...given, UCE: 0.5 }).values;
    for (let UCE = 1; last.wB! > 0; UCE += 0.25) {
      const { values } = solved({ ...given, UCE });
      const growth = Math.abs(values.jC! / last.jC!);
      expect(growth, `U_CE = ${UCE} V`).toBeGreaterThan(1.01);
      if (values.wB! > 3e-6) expectClose(growth, last.wB! / values.wB!, 0.15);
      last = values;
    }
  },
);

it("a millivolt at the base does not change how long the charge of a conducting collector junction takes", () => {
  const inverse = solved({ UBE: 0, UCE: -0.65 });
  const beside = solved({ UBE: 0.001, UCE: -0.649 });
  expectClose(inverse.values.jB, beside.values.jB!, 1e-3);
  expectClose(inverse.tau, beside.tau, 0.05);
});

it.each<Given>([
  { UBE: 0, UCE: 5 },
  { UBE: -1, UCE: 1 },
  { UBE: -1, UCE: -1 },
  { UBE: 0.65, UCE: 5 },
])(
  "while the collector's junction blocks, a change takes the transit time, not the lifetime: %o",
  (given) => {
    const { tau, settings } = solved(given);
    expect(tau).toBeLessThan(1e-2 * settings.tau0);
  },
);
