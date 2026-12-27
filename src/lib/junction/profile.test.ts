import { describe, expect, test } from "vitest";

import { expectClose, reference } from "../../../test/reference";
import type { JunctionState } from "./state";
import { type Given, solved } from "./testing";

type Curves = Record<
  "x" | "n" | "p" | "WL" | "WV" | "WFn" | "WFp" | "E" | "phi" | "rho",
  (number | null)[]
>;

/** x has nine digits, and the zone in the highly doped side is not much wider than the tenth. */
const ROUNDING = 5e-11;

describe("profiles", () => {
  const { cases } = reference<Given, Curves>("junction-profiles");

  test.each(cases)("$name", ({ given, expected, tolerance }) => {
    const { rho, ...curves } = expected;
    const x = expected.x as number[];
    const state = solved(given);
    const at = (shift: number) =>
      state.profile(x.map((place) => place + shift));
    const [before, profile, behind] = [-ROUNDING, 0, ROUNDING].map(at);
    const largest = Math.max(...expected.E.map((E) => Math.abs(E!)));

    for (const name of [
      "n",
      "p",
      "WL",
      "WV",
      "WFn",
      "WFp",
      "E",
      "phi",
    ] as const)
      x.forEach((_, i) => {
        const value = profile[name][i];
        const isDensity = name === "n" || name === "p";
        const floor = name === "E" ? tolerance! * largest : tolerance!;
        const spread = Math.abs(behind[name][i] - before[name][i]) || 0;
        expectClose(
          Number.isNaN(value) ? null : value,
          curves[name][i],
          isDensity ? tolerance! : 0,
          isDensity ? spread : floor + spread,
          `${name} at ${x[i]}`,
        );
      });
    const charge = x.map(
      (place) =>
        state.blocks.find(({ from, to }) => from <= place && place <= to)
          ?.rho ?? 0,
    );
    expectClose(charge, rho, tolerance!, 1e-15, "rho");
  });
});

const evenly = (from: number, to: number, count = 400) =>
  Float64Array.from(
    { length: count },
    (_, i) => from + ((to - from) * i) / (count - 1),
  );

/** All places of the device, close in the zone */
function placesIn({ regions }: JunctionState) {
  const [{ from, to: left }, , { from: right, to }] = regions;
  return Float64Array.from([
    ...evenly(from, left),
    ...evenly(left, right).slice(1, -1),
    ...evenly(right, to),
  ]);
}

const steps = (line: ArrayLike<number>) =>
  Array.from(line, (value, i) => Math.abs(value - line[Math.max(0, i - 1)]));

describe("regions", () => {
  test.each<Given>([
    { U: 0.4 },
    { U: -12, ND: 1e14, Wn: 1e-4 },
    { U: -12, NA: 1e14, ND: 1e14, Wp: 1e-4, Wn: 1e-4 },
    { U: -5, metal: true },
  ])("follow each other around the junction: %o", (given) => {
    const { regions, settings } = solved(given);
    const [left, zone, right] = regions;
    expect(left.from).toBe(0);
    expect(left.to).toBe(zone.from);
    expect(zone.from).toBeLessThanOrEqual(settings.Wp);
    expect(zone.to).toBeGreaterThan(settings.Wp);
    expect(right.from).toBe(zone.to);
    expect(right.to).toBe(settings.Wp + settings.Wn);
  });
});

describe("bands, field and charge", () => {
  const DEVICES: Given[] = [-16, 0, 0.6].flatMap((U): Given[] => [
    { U, NA: 1e19, ND: 1e16 },
    { U, NA: 1e17, ND: 1e17 },
    { U, ND: 1e14, Wn: 1e-4 },
    { U, metal: true },
  ]);

  test.each(DEVICES)("belong together: %o", (given) => {
    const state = solved(given);
    const { values, blocks, isAtContact, settings } = state;
    const x = placesIn(state);
    const { E, WL, phi } = state.profile(x);
    const area = steps(x).reduce(
      (sum, step, i) =>
        sum + (step * Math.abs(E[i] + E[Math.max(0, i - 1)])) / 2,
      0,
    );
    expectClose(area, values.barrier, 0.02);
    expectClose(Math.max(...phi), values.barrier, 1e-9);
    const jumps = steps(WL).filter((step) => !Number.isNaN(step));
    expect(Math.max(...jumps)).toBeLessThan(0.05 * values.barrier!);

    expect(blocks.length).toBe(settings.metal ? 1 : 2);
    const charges = blocks.map(({ from, to, rho }) => rho * (to - from));
    if (!isAtContact && !settings.metal)
      expectClose(charges[0], -charges[1], 1e-6);
    const atJunction = settings.metal
      ? [blocks[0].fieldFrom]
      : [blocks[0].fieldTo, blocks[1].fieldFrom];
    for (const field of atJunction)
      expectClose(Math.abs(field), values.Emax, 1e-9);
  });
});

describe("densities and Fermi levels", () => {
  test.each<Given>([
    { U: 0.45 },
    { U: 1 },
    { U: 1.3, material: "GaAs", NA: 1e18, ND: 1e17 },
  ])("have no step at the edges of the zone: %o", (given) => {
    const { regions, profile } = solved(given);
    const [, { from, to }] = regions;
    for (const edge of [from, to]) {
      const near = 1e-9 * edge;
      const { WFn, WFp, n, p } = profile([edge - near, edge + near]);
      expect(Math.abs(WFn[0] - WFn[1])).toBeLessThan(1e-3);
      expect(Math.abs(WFp[0] - WFp[1])).toBeLessThan(1e-3);
      expectClose(n[0], n[1], 0.05);
      expectClose(p[0], p[1], 0.05);
    }
  });

  test.each([-16, -3, 0.3, 0.45, 0.6, 1])(
    "part by U_j in the zone at %f V",
    (U) => {
      const { regions, profile, values } = solved({ U });
      const [, { from, to }] = regions;
      const { WFn, WFp } = profile([(from + to) / 2]);
      const apart = WFn[0] - WFp[0];
      if (U <= 0.3) expect(apart).toBeCloseTo(values.Uj!, 4);
      // Between the two laws of p. 127 and 139 at most half of U_T more
      expectClose(apart, values.Uj!, 0, values.UT! / 2);
    },
  );

  test.each([-2, 0, 0.3])("end at a metal at %f V", (U) => {
    const { regions, profile, settings } = solved({ metal: true, U });
    const { n, p } = profile(evenly(settings.Wp, regions[1].to, 50));
    n.slice(1).forEach((here, i) => expect(here).toBeGreaterThan(n[i]));
    p.slice(1).forEach((here, i) => expect(here).toBeLessThan(p[i]));
    expect(n[0]).toBeGreaterThan(0);
    const inside = profile(evenly(0, 0.999 * settings.Wp, 20));
    expect(Math.max(...inside.n, ...inside.p)).toBe(0);
    expect([...inside.WL, ...inside.WV].every(Number.isNaN)).toBe(true);
  });
});

test("no rounding at the contact leaves a density without a number", () => {
  for (let k = 0; k < 60; k++) {
    const widths = { Wp: 0.0103 * (1 + k / 97), Wn: 5.6e-4 * (1 + k / 89) };
    const given = { material: "GaN", U: 3.16, NA: 8e14, ND: 7e14 } as const;
    const { settings, profile } = solved({ ...given, ...widths });
    const end = settings.Wp + settings.Wn;
    const { n, p, WFn, WFp } = profile([0, end / 2, end]);
    expect([...n, ...p, ...WFn, ...WFp].every(Number.isFinite)).toBe(true);
  }
});

test("in a GaN diode in strong forward the two Fermi levels meet at both contacts", () => {
  for (const width of [5e-4, 1e-3, 2e-3, 5e-3]) {
    for (const light of [0, 1]) {
      const { WFn, WFp } = solved({
        ...{ material: "GaN", U: 3, Wp: width, Wn: width },
        ...{ light, hnu: 4 },
      }).profile([0, 2 * width]);
      const apart = WFn.map((W, i) => Math.abs(W - WFp[i]));
      expect(Math.max(...apart), `eV, ${width} cm`).toBeLessThan(0.01);
    }
  }
});

test("the barrier Φ_B at a metal is as high at a reverse voltage as at 0 V, also in warm germanium", () => {
  const barrierAt = (U: number) => {
    const { profile, settings } = solved({
      material: "Ge",
      metal: true,
      T: 350,
      U,
    });
    const { WL, WFn } = profile([settings.Wp / 2, settings.Wp]);
    return WL[1] - WFn[0];
  };
  expect(barrierAt(0)).toBeCloseTo(0.5, 3);
  expect(barrierAt(-5)).toBeCloseTo(0.5, 2);
});
