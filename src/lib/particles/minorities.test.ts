import { describe, expect, it } from "vitest";

import { minoritiesFrom } from "./minorities";

const CELLS = 200;
const cells = (density: (share: number) => number) =>
  Array.from({ length: CELLS }, (_, i) => density((i + 0.5) / CELLS));
const MAJORITIES = cells(() => 1e16);

describe("minorities of a region", () => {
  it("that fall linearly to 0 stand the closer the more there are", () => {
    const triangle = minoritiesFrom(
      cells((share) => 1e14 * (1 - share)),
      MAJORITIES,
      1e-4,
    );
    expect(triangle.amount).toBeCloseTo(0.5e10, -5);
    expect(triangle.ratio).toBeCloseTo(0.005, 9);
    expect(triangle.fullness).toBeCloseTo(0.5, 2);
    for (const share of [0, 0.1, 0.36, 0.75, 1])
      expect(triangle.spread(share)).toBeCloseTo(1 - Math.sqrt(1 - share), 2);
  });

  it("that are everywhere as many stand evenly", () => {
    const { fullness, spread } = minoritiesFrom(
      cells(() => 3),
      MAJORITIES,
      1,
    );
    expect(fullness).toBeCloseTo(1, 9);
    for (const share of [0, 0.3, 1]) expect(spread(share)).toBeCloseTo(share);
  });

  it("without any there is no ratio and no place but an even one", () => {
    const none = minoritiesFrom(
      cells(() => 0),
      cells(() => 0),
      1,
    );
    expect(none).toMatchObject({ amount: 0, ratio: 0, fullness: 1 });
    expect(none.spread(0.3)).toBe(0.3);
  });
});
