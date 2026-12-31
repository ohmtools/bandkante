import { describe, expect, test } from "vitest";

import { expectClose, reference } from "../../../test/reference";

import type { CrystalState } from "./state";
import { type Given, solved } from "./testing";

interface Numbers {
  n: number;
  p: number;
  lnN: number | null;
  lnP: number | null;
  WF: number;
  ionized: number;
  L: number | null;
  excessMax?: number;
  excessMean?: number;
  case: string;
  hints: string[];
}

const numbersOf = ({ values, ...state }: CrystalState) => ({
  ...values,
  WF: values.WFV,
  ionized: state.ionised,
  L: state.L,
  excessMax: state.excessMax,
  excessMean: values.dnMean,
  case: state.case,
});

describe.each(["crystal-equilibrium", "crystal-field-light"])("%s", (file) => {
  test.each(reference<Given, Numbers>(file).cases)(
    "$name",
    ({ given, expected, tolerance }) => {
      const { lnN, lnP, hints, WF, ...numbers } = expected;
      const state = numbersOf(solved(given));
      expectClose(state, numbers, tolerance!);
      expectClose(state.WF, WF, tolerance!, 1e-6);
    },
  );
});

test("silicon dioxide has no carriers, no ions, and conducts nothing", () => {
  const { values, ionised, levels } = solved({
    material: "SiO2",
    NA: 1e15,
    U: 5,
    light: 0.5,
  });
  const { n, p, ni, NDp, NAm, sigma, j, dnMean } = values;
  expect([n, p, ni, NDp, NAm, sigma, j, dnMean]).toEqual(Array(8).fill(0));
  expect(ionised).toBe(1);
  expect(levels).toEqual({ donor: null, acceptor: null });
});

test("a donor 50 meV deep in silicon freezes out as in the figures of the notes, as far as one can read them (supplement 001, p. 7)", () => {
  const read = [
    { ND: 1e15, T: 50, n: 6.5e13, within: 1.6 },
    { ND: 1e15, T: 75, n: 3.1e14, within: 2 },
    { ND: 1e15, T: 100, n: 6.6e14, within: 1.5 },
    { ND: 5e15, T: 75, n: 1.2e15, within: 1.6 },
    { ND: 5e15, T: 100, n: 2.2e15, within: 1.8 },
  ];
  for (const { n, within, ...given } of read) {
    // The figure has a deeper donor than phosphorus with its 44 meV (p. 47).
    const constants = { dWD_Si: 0.05 };
    const ratio = solved({ ...given, constants }).values.n / n;
    expect(ratio, JSON.stringify(given)).toBeGreaterThan(1 / within);
    expect(ratio, JSON.stringify(given)).toBeLessThan(within);
  }
});

test("at room temperature nearly all shallow impurities are ionised, however many there are (p. 49)", () => {
  // Acceptors in GaN and both in AlN lie too deep for that.
  const shallow = [
    ...(["Si", "Ge", "GaAs", "GaN"] as const).map((m) => [m, "ND"] as const),
    ...(["Si", "Ge", "GaAs"] as const).map((m) => [m, "NA"] as const),
  ];
  for (const [material, kind] of shallow)
    for (let N = 1e14; N < 1.1e20; N *= 10 ** 0.25) {
      const given = { material, ND: 0, NA: 0, [kind]: N };
      const { case: found, ionised } = solved(given);
      const what = `${material} ${kind} ${N}`;
      expect(ionised, what).toBeGreaterThan(0.87);
      // Of germanium with little doping the notes have intrinsic conduction.
      if (material !== "Ge" || N > 1e15) expect(found, what).toBe("exhaustion");
    }
});

test("without doping it is intrinsic, also where n_i is smaller than any number", () => {
  const given: Given = { material: "AlN", T: 50, ND: 0, NA: 0 };
  const cold = solved({ ...given, constants: { Wg_AlN: 8 } });
  expect(cold.values.ni).toBe(0);
  expect(cold.case).toBe("intrinsic");
  expect(solved({ ...given, ND: 1e16 }).case).toBe("freezeout");
});
