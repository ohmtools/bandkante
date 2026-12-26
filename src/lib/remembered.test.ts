import { expect, it, vi } from "vitest";

import { DEFAULTS } from "~/lib/constants";
import { DEVICES, solved } from "~/lib/devices";
import { INITIAL } from "~/lib/parameters";

import { remembered } from "./remembered";

it("computes anew only when a part has changed, and knows the last result alone", () => {
  const compute = vi.fn(({ a, b }: { a: number; b: number }) => a + b);
  const sum = remembered(({ a, b }) => [a, b], compute);
  expect([sum({ a: 1, b: 2 }), sum({ a: 1, b: 2 })]).toEqual([3, 3]);
  expect(compute).toHaveBeenCalledTimes(1);
  expect([sum({ a: 2, b: 2 }), sum({ a: 1, b: 2 })]).toEqual([4, 3]);
  expect(compute).toHaveBeenCalledTimes(3);
});

it.each([
  ["crystal", { U: 3, light: 0.5 }, { ND: 1e14 }],
  ["junction", { U: 0.3 }, { T: 400 }],
] as const)(
  "the marks of the %s are not looked for anew while %o is dragged",
  (simulation, dragged, other) => {
    const { marks } = DEVICES[simulation];
    const marksWith = (given: object) =>
      marks(
        solved(
          simulation,
          { ...INITIAL[simulation], ...given },
          DEFAULTS,
        ) as never,
      );
    const before = marksWith({});
    expect(before.length).toBeGreaterThan(0);
    expect(marksWith(dragged)).toBe(before);
    expect(marksWith(other)).not.toEqual(before);
  },
);
