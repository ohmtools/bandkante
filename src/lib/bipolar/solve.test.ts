import { describe, expect, it } from "vitest";

import { placesOf } from "~/lib/places";

import { expectClose } from "../../../test/reference";
import { bipolar } from ".";
import { casesOf } from "./testing";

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
