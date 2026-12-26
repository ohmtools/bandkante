import { describe, expect, it } from "vitest";

import { reference } from "../../test/reference";
import {
  inLatex,
  powerOfTen,
  readOff,
  toTypeOver,
  trimmed,
  withUnit,
  withUnitInLatex,
  written,
  writtenShare,
  writtenTempo,
} from "./numbers";
import type { Quantity } from "./quantities";
import type { Simulation } from "./settings";
import { subscripts, withoutSubscripts } from "./subscripts";

type Given = {
  value?: number | string;
  quantity?: Quantity;
  share?: number;
  tempo?: number;
  readHead?: string;
  sim?: Simulation;
  parameter?: string;
  text?: string;
};

const { cases } = reference<Given, Record<string, unknown>>("values-numbers");

/** All the ways to write what is given, by their names in the reference */
function waysToWrite(given: Given): Record<string, unknown> {
  const { quantity, readHead, share, tempo, text } = given;
  const value = Number(given.value);
  if (text !== undefined)
    return { parts: subscripts(text), plain: withoutSubscripts(text) };
  if (share !== undefined) return { shown: writtenShare(share, "de") };
  if (tempo !== undefined) return { shown: writtenTempo(tempo) };
  if (readHead) return { shown: readOff(readHead, value) };
  if (quantity)
    return {
      shown: withUnit(value, quantity),
      latex: withUnitInLatex(value, quantity),
    };
  return {
    shown: written(value),
    sixDigits: written(value, 6),
    short: trimmed(value),
    shortSixDigits: trimmed(value, 6),
    field: toTypeOver(value),
    latex: inLatex(value),
    latexFiveDigits: inLatex(value, 5),
  };
}

describe("numbers are written as in the reference", () => {
  it.each(cases.filter(({ given }) => !given.parameter))(
    "$name",
    ({ given, expected }) => {
      const ways = waysToWrite(given);
      for (const [way, text] of Object.entries(expected))
        expect(ways[way], way).toEqual(text);
    },
  );
});

it("a share has the same numbers in English", () => {
  expect(writtenShare(0.0042, "en")).toBe("42 in 10\u202f000");
  expect(writtenShare(0.00999, "en")).toBe("10 in 1\u202f000");
});

it("the comma of a sentence is not lowered, an index behind one is", () => {
  expect(subscripts("φ_b,300 bei U_D,0")).toEqual([
    "φ",
    { lowered: "b,300" },
    " bei U",
    { lowered: "D,0" },
  ]);
  expect(subscripts("U_GS,3 V")).toEqual(["U", { lowered: "GS" }, ",3 V"]);
});

it("a power behind an index stays raised", () => {
  expect(subscripts("1/C_s²")).toEqual(["1/C", { lowered: "s" }, "²"]);
  expect(subscripts("n·p = n_i².")).toEqual([
    "n·p = n",
    { lowered: "i" },
    "².",
  ]);
  expect(withoutSubscripts("1/C_s² über U")).toBe("1/Cs² über U");
});

it("powers of ten at an axis are never written out", () => {
  expect([-16, -3, 0, 1, 12].map(powerOfTen)).toEqual([
    "10⁻¹⁶",
    "10⁻³",
    "10⁰",
    "10¹",
    "10¹²",
  ]);
});
