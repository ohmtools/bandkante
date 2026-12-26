import { expect, test } from "vitest";

import { afterKey } from "~/lib/scales";
import { SLOW_STEPS, STEP_SIZES } from "~/lib/time";

import { scaleOfSteps } from "./step-scale";

const sizes = scaleOfSteps(STEP_SIZES);
const slow = scaleOfSteps(SLOW_STEPS, { isReversed: true });

test("every place takes the nearest step, and each step has its own place", () => {
  expect(STEP_SIZES.map((size) => sizes.valueAt(sizes.shareOf(size)))).toEqual([
    ...STEP_SIZES,
  ]);
  expect(sizes.valueAt(0.08)).toBe(0.01);
  expect(sizes.valueAt(0.09)).toBe(0.02);
});

test("a typed value stands between two steps by its logarithm, beyond the ends at them", () => {
  const [first, second] = [0.1, 0.2].map(sizes.shareOf);
  expect(sizes.shareOf(Math.sqrt(0.1 * 0.2))).toBeCloseTo(
    (first + second) / 2,
    12,
  );
  expect(sizes.shareOf(1e-4)).toBe(0);
  expect(sizes.shareOf(9)).toBe(1);
});

test("slower motion is further to the left", () => {
  expect(slow.valueAt(0)).toBe(SLOW_STEPS.at(-1));
  expect(slow.valueAt(1)).toBe(1);
  const places = SLOW_STEPS.map(slow.shareOf);
  expect(places).toEqual(places.toSorted((one, other) => other - one));
  const [one, two] = [1, 2].map(slow.shareOf);
  expect(slow.shareOf(Math.SQRT2)).toBeCloseTo((one + two) / 2, 12);
});

test("keys take step by step, and a typed value is no stop of theirs", () => {
  const press = (key: string, value: number) =>
    afterKey(slow, key, value, value);
  expect(press("ArrowRight", 5e4)).toBe(2e4);
  expect(press("ArrowLeft", 5e4)).toBe(1e5);
  expect(press("ArrowLeft", 3e4)).toBe(5e4);
  expect(press("ArrowRight", 3e4)).toBe(2e4);
  expect(press("PageUp", 5e4)).toBe(20);
  expect(press("End", 5e4)).toBe(1);
});
