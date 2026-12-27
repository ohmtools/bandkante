import { expect, it } from "vitest";

import { levelsOf } from "./atoms";

const HEIGHT = 150;
const DISTANCES = Array.from({ length: 101 }, (_, i) => i / 100);

const gapAt = (distance: number) => {
  const [upper, lower] = levelsOf(distance, HEIGHT);
  return Math.min(...lower.lines) - Math.max(...upper.lines);
};

it("has two sharp levels far apart, and all lines in the picture at every distance", () => {
  for (const { level, lines } of levelsOf(1, HEIGHT))
    for (const line of lines) expect(line).toBeCloseTo(level);
  for (const line of DISTANCES.flatMap((distance) =>
    levelsOf(distance, HEIGHT).flatMap(({ lines }) => lines),
  )) {
    expect(line).toBeGreaterThan(0);
    expect(line).toBeLessThan(HEIGHT);
  }
});

it("lets the levels of s and p meet on the way before the gap opens (p. 24)", () => {
  expect(Math.min(...DISTANCES.map(gapAt))).toBeCloseTo(0);
  expect(gapAt(0)).toBeGreaterThan(gapAt(0.15));
  expect(gapAt(0.15)).toBeGreaterThan(20);
});

it("calls them levels until they have met, and bands beside the gap", () => {
  const namesAt = (distance: number) =>
    levelsOf(distance, HEIGHT).map(({ name }) => name);
  expect(namesAt(1)).toEqual(["3p", "3s"]);
  expect(namesAt(0.42)).toEqual(["3p", "3s"]);
  expect(namesAt(0.15)).toEqual(["conductionBand", "valenceBand"]);
});
