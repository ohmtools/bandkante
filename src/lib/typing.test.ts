import { describe, expect, it } from "vitest";

import { expectClose, reference } from "../../test/reference";
import { DEFAULTS } from "./constants";
import { INITIAL, type Parameter } from "./parameters";
import { readParameter } from "./scales";
import type { Simulation } from "./settings";
import { readNumber } from "./typing";

type Given = { text: string } & (
  { unit: string } | { sim: Simulation; parameter: Parameter }
);

const { cases } = reference<Given, Record<string, unknown>>("values-typing");

describe("what typed text means", () => {
  it.each(cases)("$name, $given", ({ given, expected, tolerance }) => {
    const { text } = given;
    if ("unit" in given) {
      const read = readNumber(text, given.unit) ?? {
        value: null,
        unitBeside: given.unit,
      };
      expectClose(read, expected, tolerance!);
    } else {
      const { sim, parameter } = given;
      const settings = INITIAL[sim];
      expect(
        readParameter(text, sim, parameter, settings, DEFAULTS),
      ).toStrictEqual(expected);
    }
  });

  it("the number is the one typed, not one beside it", () => {
    expect(readNumber("300m", "V")?.value).toBe(0.3);
    expect(readNumber("0,1µ", "nm")?.value).toBe(100);
    expect(readNumber("5,7n", "µs")?.value).toBe(0.0057);
    expect(Object.is(readNumber("-0", "V")?.value, 0)).toBe(true);
  });
});
