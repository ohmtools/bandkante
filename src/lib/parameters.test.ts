import { expect, it } from "vitest";

import { INITIAL, isSameValue, parametersOf, SIMULATIONS } from "./parameters";

it("starts with a value for every parameter, in the units of the model", () => {
  expect(SIMULATIONS).toEqual(["crystal", "junction", "bipolar", "mosfet"]);
  for (const simulation of SIMULATIONS)
    expect(Object.keys(INITIAL[simulation])).toEqual(parametersOf(simulation));
  expect(INITIAL.junction).toMatchObject({ metal: false, Wn: 0.03, U: 0 });
});

it("takes two values for the same that differ by a rounding only", () => {
  expect(isSameValue(0.65, 0.6500000000000001)).toBe(true);
  expect(isSameValue(0, 1.1e-16)).toBe(true);
  expect(isSameValue(1e18, 1e18 * (1 + 1e-12))).toBe(true);
  expect(isSameValue(0.65, 0.65001)).toBe(false);
  expect(isSameValue("Si", "Ge")).toBe(false);
  expect(isSameValue(false, true)).toBe(false);
});
