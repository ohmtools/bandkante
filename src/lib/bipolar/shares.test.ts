import { expect, it } from "vitest";

import { expectClose } from "../../../test/reference";
import { type Given, solved } from "./testing";

const sharesOf = (given: Given = {}) => solved(given).shares;

it("name the current that rules", () => {
  expect(sharesOf().injected).toBeGreaterThan(0.9);
  const { injected, other } = sharesOf({ UBE: 0 });
  expect(other).toBeGreaterThan(0.99);
  expect(injected).toBeLessThan(0.01);
  const inverse = sharesOf({ UBE: 0, UCE: -0.65 });
  expect(inverse.isInverse).toBe(true);
  expect(inverse.back).toBeGreaterThan(inverse.injected);
});

it("are as large as each other where the currents are: without a voltage the collector sends all back", () => {
  const { injected, other } = sharesOf({ UBE: 0.86, UCE: 0 });
  expectClose(other, injected, 0.1);
});

it("lie between nothing and all", () => {
  for (const type of ["npn", "pnp"] as const)
    for (let UBE = -5; UBE <= 0.9; UBE += 0.1)
      for (const UCE of [-2, -0.65, 0, 0.1, 1, 5, 10]) {
        const { injected, back, recombined, other } = sharesOf({
          type,
          UBE,
          UCE,
        });
        for (const share of [injected, back, recombined, other]) {
          expect(share).toBeGreaterThanOrEqual(0);
          expect(share).toBeLessThanOrEqual(1);
        }
      }
});

it("the base current is not drawn smaller than it is where recombination in the zone carries it (p. 218)", () => {
  const { shares, values } = solved({ UBE: 0.3 });
  const { injected, back, recombined } = shares;
  const ofBase = (back + recombined) / (injected + back + recombined);
  expect(ofBase).toBeGreaterThan((0.8 * values.jB!) / values.jE!);
});
