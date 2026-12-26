import { describe, expect, test } from "vitest";

import { expectClose, reference } from "../../../test/reference";
import { junction } from ".";
import { type Given, solved } from "./testing";

interface Expected {
  [quantity: string]: unknown;
  j?: number;
}

/** What the file calls otherwise */
const NAMES: Record<string, string> = { UB: "barrier", jp: "jpS" };

/** A part is as exact as the whole current, a 0 may be noise. */
const PARTS = ["jn", "jp", "jTh", "jRLZ", "jBR", "jT", "jph"];

function shownOf(given: Given): Record<string, unknown> {
  const state = solved(given);
  const { values, constants } = state;
  const { q } = constants;
  const { ni, UT, Tj, Dp, LpEff, nn0, Dn, LnEff, pp0 } = values as Record<
    string,
    number
  >;
  const { material, metal } = state.settings;
  const besideHoles = metal
    ? constants[`Astar_${material}`] *
      Tj ** 2 *
      Math.exp(-constants[`PhiB_${material}`] / UT)
    : (q * Dn * ni ** 2) / pp0 / LnEff;
  return {
    ...values,
    ...state,
    lambda: values.lambda! * 1e7,
    js: (q * Dp * ni ** 2) / nn0 / LpEff + besideHoles,
    reach: state.isAtContact,
    light: state.colour,
    hints: junction.hints(state),
    card: junction.hintsOnCard(state),
    limit: junction.limits(state)[0] ?? null,
  };
}

describe("steady states", () => {
  const { cases } = reference<Given, Expected>("junction");

  test.each(cases)("$name", ({ given, expected, tolerance }) => {
    const { Uoc, ...rest } = expected;
    const shown = shownOf(given);
    for (const [name, value] of Object.entries(rest)) {
      const floor = PARTS.includes(name) ? 1e-9 * Math.abs(rest.j!) : 0;
      expectClose(
        shown[NAMES[name] ?? name],
        value,
        tolerance!,
        Math.max(floor, value === 0 ? 1e-15 : 0),
        name,
      );
    }
  });
});

describe("case and hints on both sides of every border", () => {
  const { cases } = reference<
    Given,
    { case: string; hints: string[]; card: string[] }
  >("junction-cases");

  test.each(cases)("$name", ({ given, expected }) => {
    const state = solved(given);
    expect({
      case: state.case,
      hints: junction.hints(state),
      card: junction.hintsOnCard(state),
    }).toEqual(expected);
  });
});

describe("breakdown current", () => {
  test.each([0, 0.2, 0.45, 0.7])("none in light at %f V", (U) => {
    expect(solved({ U, light: 0.7 }).values.jBR).toBe(0);
  });

  test("in light the same as in the dark, not what rounding leaves", () => {
    const lit = solved({ U: -2, light: 0.7 }).values.jBR!;
    const dark = solved({ U: -2 }).values.jBR!;
    expect(dark).toBeLessThan(0);
    expect(lit / dark).toBeCloseTo(1, 1);
  });
});
