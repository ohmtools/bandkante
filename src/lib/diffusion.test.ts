import { describe, expect, test } from "vitest";

import { expectClose, reference } from "../../test/reference";
import {
  diffuse,
  type Diffusion,
  type Edge,
  evenPlaces,
  growingPlaces,
  marching,
  sharesWithin,
  steady,
  stepAfter,
} from "./diffusion";

interface Given {
  D: number;
  tau: number;
  v: number;
  l: number;
  g: number;
  left: Edge;
  right: Edge;
  from?: number;
  to?: number;
}

const equationOf = (
  { D, tau, v, l, g, left, right, from = 0, to = 0 }: Given,
  x: Float64Array,
): Diffusion => ({
  D,
  tau,
  v,
  g: sharesWithin(x, from * l, to * l).map((share) => share * g),
  left,
  right,
});

const largest = (values: ArrayLike<number>) =>
  Math.max(...Array.from(values, Math.abs));

describe("the steady state", () => {
  const { cases } = reference<
    Given,
    { c: number[]; fluxLeft: number; fluxRight: number }
  >("crystal-diffusion");

  test.each(cases)("$name", ({ given, expected, tolerance }) => {
    const x = evenPlaces(given.l, 1001);
    const { c, fluxLeft, fluxRight } = steady(x, equationOf(given, x));
    const shown = expected.c.map((_, i) => c[i * 50]);
    expectClose(shown, expected.c, 0, tolerance! * largest(expected.c));
    const flux = Math.max(
      Math.abs(expected.fluxLeft),
      Math.abs(expected.fluxRight),
      given.g * given.l,
    );
    expectClose(fluxLeft, expected.fluxLeft, 0, tolerance! * flux);
    expectClose(fluxRight, expected.fluxRight, 0, tolerance! * flux);
  });

  test("strong drift gives nothing negative, and twice the places the same", () => {
    const given: Given = {
      D: 10,
      tau: 1e-8,
      v: 80_000,
      l: 0.1,
      g: 1e20,
      left: { value: 0 },
      right: { value: 0 },
      from: 0.4,
      to: 0.6,
    };
    const [once, twice] = [2001, 4001].map((count) => {
      const x = evenPlaces(given.l, count);
      return steady(x, equationOf(given, x)).c;
    });
    expect(Math.min(...once)).toBeGreaterThanOrEqual(0);
    const room = 0.01 * largest(once);
    expect(largest(once.map((c, i) => c - twice[2 * i]))).toBeLessThan(room);
  });

  test("what arises leaves at the ends or recombines", () => {
    const x = growingPlaces(0.02, 1e-6, 100);
    const equation = {
      D: 12,
      tau: 1e-6,
      v: 3000,
      g: x.map((place) => 1e20 * place),
      left: { value: 1e13 },
      right: { value: 0 },
    };
    const { c, fluxLeft, fluxRight } = steady(x, equation);
    const over = (values: Float64Array) =>
      values.reduce((sum, value, i) => {
        const cell = ((x[i + 1] ?? 0.02) - (x[i - 1] ?? 0)) / 2;
        return sum + value * cell;
      }, 0);
    expectClose(
      fluxRight - fluxLeft,
      over(equation.g) - over(c) / equation.tau,
      1e-9,
    );
  });
});

describe("in time", () => {
  test("uniform light without contacts: g·τ, and 1/e of it τ after it went out", () => {
    const x = evenPlaces(0.03, 50);
    const tau = 1e-6;
    const dark: Diffusion = {
      D: 12,
      tau,
      left: { flux: 0 },
      right: { flux: 0 },
    };
    let { c } = steady(x, { ...dark, g: x.map(() => 1e20) });
    expectClose(Array.from(c), Array(50).fill(1e14), 1e-6);
    for (let i = 0; i < 200; i++) ({ c } = diffuse(x, dark, c, tau / 200));
    expectClose(Array.from(c), Array(50).fill(1e14 / Math.E), 0.01);
  });

  test("a step without end from anywhere is the steady state", () => {
    const x = evenPlaces(0.01, 80);
    const equation = {
      D: 12,
      tau: 1e-6,
      left: { value: 1e14 },
      right: { value: 0 },
    };
    const anywhere = x.map((_, i) => 1e15 * (i % 3));
    expect(diffuse(x, equation, anywhere, Infinity)).toEqual(
      steady(x, equation),
    );
  });
});

describe("places", () => {
  test.each([
    [0.01, 1e-6],
    [1e-4, 1e-7],
    [1e-4, 1e-4],
  ])("grow over %d cm from a first step of %d cm", (width, first) => {
    const x = growingPlaces(width, first, 100);
    const steps = Array.from(x.slice(1), (place, i) => place - x[i]);
    expect(x[0]).toBe(0);
    expect(x[99]).toBe(width);
    expectClose(steps[0], Math.min(first, width / 99), 1e-6);
    expect(Math.min(...steps)).toBeGreaterThan(0.999999 * steps[0]);
    expectClose(steps[98] / steps[97], steps[1] / steps[0], 1e-6);
  });

  test("a cell that is lit in part counts by its share", () => {
    const x = evenPlaces(1, 11);
    expectClose(
      Array.from(sharesWithin(x, 0.17, 0.4)),
      [0, 0, 0.8, 1, 0.5, 0, 0, 0, 0, 0, 0],
      1e-9,
      1e-9,
    );
  });
});

describe("marching", () => {
  const counted = () => {
    let count = 0;
    const march = marching({ t: 0, value: 0 }, ({ t }) => {
      count++;
      return { t: t + 1, value: (t + 1) ** 2 };
    });
    return { march, count: () => count };
  };

  test("goes only as far as asked, and back without a step", () => {
    const { march, count } = counted();
    expect(march.around(0)).toMatchObject({ from: { t: 0 }, share: 0 });
    expect(count()).toBe(0);
    march.around(2.5);
    expect(count()).toBe(3);
    march.around(1.2);
    expect(count()).toBe(3);
  });

  test.each([
    [-1, 0, 1, 0],
    [0.25, 0, 1, 0.25],
    [2, 1, 2, 1],
    [6.5, 6, 7, 0.5],
  ])("t = %d lies between %d and %d", (t, from, to, share) => {
    const { march } = counted();
    march.around(7);
    expect(march.around(t)).toMatchObject({ from: { t: from }, share });
    expect(march.around(t).to.t).toBe(to);
  });

  test("until the end: every moment up to there", () => {
    const { march } = counted();
    march.around(9);
    expect(march.until(3).map(({ t }) => t)).toEqual([0, 1, 2, 3]);
  });

  test("steps begin tiny and stay below a hundredth of the main time", () => {
    expect(stepAfter(0, 1e-8, 1e-5)).toBeCloseTo(1e-13, 20);
    expect(stepAfter(1e-6, 1e-8, 1e-5)).toBeCloseTo(2e-8, 15);
    expect(stepAfter(1, 1e-8, 1e-5)).toBeCloseTo(1e-7, 14);
  });
});
