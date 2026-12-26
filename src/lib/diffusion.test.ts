import { describe, expect, test } from "vitest";

import { expectClose, reference } from "../../test/reference";
import {
  type Diffusion,
  diffusionAt,
  evenPlaces,
  growingPlaces,
  marching,
  type Step,
  stepAfter,
} from "./diffusion";

type Edge = Diffusion["right"];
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

const equationOf = ({
  l,
  g,
  from = 0,
  to = 0,
  ...given
}: Given): Diffusion => ({
  ...given,
  width: l,
  lit: { g, from: from * l, to: to * l },
});

/** The density at the left end that belongs to a flux: it grows evenly with it. */
function densityFor(flux: number, step: Step) {
  const other = 1e15;
  const [none, more] = [step.flux(0), step.flux(other)];
  return ((flux - none) / (more - none)) * other;
}

/** Where all comes to rest: a step without end */
function steady(places: Float64Array, given: Given) {
  const { left } = given;
  const step = diffusionAt(places)(equationOf(given), places, Infinity);
  const density = "value" in left ? left.value : densityFor(left.flux, step);
  return { c: step.after(density), flux: step.flux(density) };
}

/** The same seen from the other end */
const mirrored = ({ left, right, v, from = 0, to = 0, ...given }: Given) => ({
  ...given,
  v: -v,
  left: "flux" in right ? { flux: -right.flux } : right,
  right: "flux" in left ? { flux: -left.flux } : left,
  from: 1 - to,
  to: 1 - from,
});

const largest = (values: ArrayLike<number>) =>
  Math.max(...Array.from(values, Math.abs));

describe("the steady state", () => {
  const { cases } = reference<
    Given,
    { c: number[]; fluxLeft: number; fluxRight: number }
  >("crystal-diffusion");

  test.each(cases)("$name", ({ given, expected, tolerance }) => {
    const places = evenPlaces(1, 1001);
    const { c, flux } = steady(places, given);
    const shown = expected.c.map((_, i) => c[i * 50]);
    expectClose(shown, expected.c, 0, tolerance! * largest(expected.c));
    const { fluxLeft, fluxRight } = expected;
    const room =
      tolerance! *
      Math.max(Math.abs(fluxLeft), Math.abs(fluxRight), given.g * given.l);
    expectClose(flux, fluxLeft, 0, room);
    expectClose(-steady(places, mirrored(given)).flux, fluxRight, 0, room);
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
    const [once, twice] = [2001, 4001].map(
      (count) => steady(evenPlaces(1, count), given).c,
    );
    expect(Math.min(...once)).toBeGreaterThanOrEqual(0);
    const room = 0.01 * largest(once);
    expect(largest(once.map((c, i) => c - twice[2 * i]))).toBeLessThan(room);
  });

  test("what arises leaves at the ends or recombines, wherever the light ends between two places", () => {
    const places = growingPlaces(1, 5e-5, 100);
    const given: Given = {
      D: 12,
      tau: 1e-6,
      v: 3000,
      l: 0.02,
      g: 1e20,
      left: { value: 1e13 },
      right: { value: 0 },
      from: 0.123,
      to: 0.456,
    };
    const { c, flux } = steady(places, given);
    const stored = c.reduce((sum, value, i) => {
      const cell = ((places[i + 1] ?? 1) - (places[i - 1] ?? 0)) / 2;
      return sum + value * cell * given.l;
    }, 0);
    const arisen = given.g * (0.456 - 0.123) * given.l;
    // Between the last two places nothing but this flows.
    const h = (places[99] - places[98]) * given.l;
    const z = (given.v * h) / given.D;
    const last = (given.D / h) * (-z / Math.expm1(-z)) * c[98];
    expectClose(last - flux, arisen - stored / given.tau, 1e-6);
  });
});

describe("in time", () => {
  test("uniform light without contacts: g·τ, and 1/e of it τ after it went out", () => {
    const tau = 1e-6;
    const places = evenPlaces(1, 50);
    const diffuse = diffusionAt(places);
    const dark: Diffusion = { width: 0.03, D: 12, tau, right: { flux: 0 } };
    const closed = { v: 0, l: 0.03, left: { flux: 0 }, right: { flux: 0 } };
    const everywhere = { D: 12, tau, g: 1e20, from: 0, to: 1, ...closed };
    let { c } = steady(places, everywhere);
    expectClose(Array.from(c), Array(50).fill(1e14), 1e-6);
    for (let i = 0; i < 200; i++) {
      const step = diffuse(dark, c, tau / 200);
      c = step.after(densityFor(0, step));
    }
    expectClose(Array.from(c), Array(50).fill(1e14 / Math.E), 0.01);
  });

  test("a step without end from anywhere is the steady state", () => {
    const places = evenPlaces(1, 80);
    const diffuse = diffusionAt(places);
    const equation = { width: 0.01, D: 12, tau: 1e-6, right: { value: 0 } };
    const anywhere = places.map((_, i) => 1e15 * (i % 3));
    const [one, other] = [anywhere, places].map((before) =>
      diffuse(equation, before, Infinity).after(1e14),
    );
    expect(one).toEqual(other);
  });

  test("a step of any length leaves nothing negative", () => {
    const places = growingPlaces(1, 1e-3, 60);
    const diffuse = diffusionAt(places);
    const before = places.map((place) => (place < 0.3 ? 1e15 : 0));
    for (const dt of [1e-15, 1e-9, 1e-6, 1])
      for (const v of [-1e6, 0, 1e6]) {
        const equation = {
          width: 0.01,
          D: 12,
          tau: 1e-6,
          v,
          right: { value: 0 },
        };
        const c = diffuse(equation, before, dt).after(0);
        expect(Math.min(...c)).toBeGreaterThanOrEqual(0);
        expect(Math.max(...c)).toBeLessThan(1e17);
      }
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

  test("a frame of a process takes a handful of steps, its first one some more", () => {
    // The main time lasts 0.1 to 1 s on the screen: a frame is 1/6 to 1/60 of it.
    for (const frame of [1 / 6, 1 / 60]) {
      let steps = 0;
      const march = marching({ t: 0 }, ({ t }) => {
        steps++;
        return { t: t + stepAfter(t, 1) };
      });
      march.around(frame);
      expect(steps).toBeLessThanOrEqual(14);
      let most = 0;
      for (let t = 2 * frame; t < 6; t += frame) {
        const before = steps;
        march.around(t);
        most = Math.max(most, steps - before);
      }
      expect(most).toBeLessThanOrEqual(6);
      expect(steps).toBeLessThanOrEqual(200);
    }
  });
});
