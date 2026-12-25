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
