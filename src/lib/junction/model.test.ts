import { describe, expect, test } from "vitest";

import { CONSTANTS } from "~/lib/constants";
import { excessAlong } from "~/lib/physics";
import { scaleOf } from "~/lib/scales";

import { expectClose } from "../../../test/reference";
import { junctionAt, pointAt } from "./model";
import type { JunctionState } from "./state";
import { constantsOf, type Given, settingsOf, solved } from "./testing";

const MATERIALS = ["Si", "Ge", "GaAs", "GaN"] as const;

const jAt = (given: Given) => solved(given).values.j!;

const partsOf = ({ values, jn, jTh }: JunctionState) => {
  const { jpS, jRLZ, jBR, jT, jph } = values;
  return [jn, jpS!, jTh, jRLZ!, jBR!, jT!, jph!];
};

const evenly = (from: number, to: number, steps: number) =>
  Array.from({ length: steps + 1 }, (_, k) => from + ((to - from) * k) / steps);

describe("beyond the breakdown voltage", () => {
  const DEVICES: Given[] = [
    { ND: 1e17 },
    { material: "Ge", ND: 1e17 },
    { material: "GaAs", ND: 5e17 },
    { material: "GaAs", ND: 5e17, light: 0.6 },
    { material: "GaN", NA: 1e19, ND: 2e18 },
    { metal: true, ND: 1e17 },
    { NA: 1e19, ND: 1e19 },
  ];

  test.each(DEVICES)("the current rises and all of it is told: %o", (given) => {
    const { UBR } = solved(given).values;
    let last = 0;
    for (const U of evenly(-UBR!, -16, 60)) {
      const state = solved({ ...given, U });
      const { j, Uj } = state.values;
      const sum = partsOf(state).reduce((sum, part) => sum + part, 0);
      expect(Math.abs(sum - j!)).toBeLessThanOrEqual(1e-9 * Math.abs(j!));
      expect(Math.abs(Uj! + state.R * j! - U)).toBeLessThan(1e-3);
      expect(Math.abs(j!), `at ${U} V`).toBeGreaterThan(last);
      last = Math.abs(j!);
    }
  });

  test("only the bulk limits it", () => {
    const { values, R } = solved({ ND: 1e17, U: -16 });
    expectClose(values.j, -(16 - values.UBR!) / R, 0.01);
    expectClose(values.gd, 1 / R, 0.01);
    const GaAs = solved({ material: "GaAs", ND: 5e17, U: -16 }).values;
    expectClose(GaAs.Uj, -GaAs.UBR!, 1e-3);
    expect(Math.abs(GaAs.j!)).toBeGreaterThan(1000);
  });
});

describe("around 0 V", () => {
  test.each(["Si", "Ge"] as const)(
    "no jump in heavily doped %s",
    (material) => {
      const given = { material, NA: 1e19, ND: 1e19 };
      const jBR = (U: number) => solved({ ...given, U }).values.jBR!;
      expect(jBR(-1e-6)).toBeLessThan(0);
      expectClose(jBR(-2e-6), 2 * jBR(-1e-6), 0.01);
      const jT = (U: number) => solved({ ...given, U }).values.jT!;
      expectClose(jT(1e-6), -jT(-1e-6), 1e-4);
    },
  );

  test.each(MATERIALS)(
    "%s without light: no current and one level",
    (material) => {
      for (const metal of [false, true])
        for (const T of [50, 100, 300, 600]) {
          const state = solved({ material, metal, T, U: 0 });
          expect(Math.abs(state.values.j!)).toBe(0);
          const x = evenly(0, 0.06, 40);
          const { WFn, WFp } = state.profile(x);
          for (const W of [...WFn, ...WFp])
            expect(Math.abs(W - WFn[0]), `${T} K`).toBeLessThan(1e-9);
        }
    },
  );
});

describe("forward", () => {
  const thin = (["Si", "GaAs"] as const).flatMap((material) =>
    [1e14, 4.5e14].flatMap((ND) =>
      [0.8e-4, 1.2e-4].flatMap((Wn) => [
        { material, ND, Wn, T: 300, metal: false },
        { material, ND, Wn, T: 400, metal: true },
      ]),
    ),
  );
  // So many carriers of its own that little of the junction is left
  const intrinsic = [350, 400, 450].map((T) => ({
    ...{ material: "Ge" as const, NA: 3e16, ND: 1e14 },
    ...{ Wp: 10e-4, Wn: 1e-4, T, metal: false },
  }));
  const all = [...thin, ...intrinsic];
  test.each(all)("the current rises also in thin regions: %o", (given) => {
    const constants = constantsOf(given);
    const { max } = scaleOf("junction", "U", settingsOf(given), constants);
    const to = given.material === "GaAs" ? 1.4 : max;
    let last = 0;
    for (const U of evenly(0.13 * to, to, 130)) {
      const j = jAt({ ...given, U });
      expect(j, `at ${U} V`).toBeGreaterThan(last);
      last = j;
    }
  });

  test("a tunnel diode has a stretch where the current falls", () => {
    const gd = (U: number) => solved({ NA: 1e19, ND: 1e19, U }).values.gd;
    expect(gd(0.05)).toBeGreaterThan(0);
    expect(gd(0.2)).toBeLessThan(0);
    expect(gd(-0.1)).toBeGreaterThan(0);
  });

  test("the tunnel current is nearly over at 0.3 V, and the valley deep (p. 174)", () => {
    const at = (U: number) =>
      solved({ material: "Ge", NA: 1e19, ND: 1e19, U }).values.j!;
    expect(at(0.2) / at(0.1)).toBeLessThan(0.5);
    const valley = Math.min(...[0.25, 0.3, 0.35, 0.4].map(at));
    expect(valley / at(0.1)).toBeLessThan(0.2);
  });
});

describe("self-heating", () => {
  const Ge = { material: "Ge", metal: true } as const;
  test.each<Given>([
    { ...Ge, T: 450, U: -0.05 },
    { ...Ge, T: 450, U: -0.2 },
    { ...Ge, T: 400, U: -0.2 },
    { material: "Ge", T: 400, U: -1 },
    { material: "Ge", T: 400, U: -0.1, light: 1 },
    { material: "Ge", ND: 5e16, U: -16 },
  ])("is that of the current that flows: %o", (given) => {
    const state = solved(given);
    const { T, U } = state.settings;
    const { Rth } = state.constants;
    const { jpS, jRLZ, Tj } = state.values;
    const thermal = state.jn + jpS! + state.jTh + jRLZ!;
    expectClose(Tj! - T, Rth * Math.abs(U * thermal), 1e-6);
  });
});

describe("metal contact", () => {
  const metal = { metal: true, ND: 1e16 };

  test("nothing of the p region is left", () => {
    const j = jAt({ ...metal, U: 0.3 });
    expect(jAt({ ...metal, U: 0.3, NA: 1e15 })).toBe(j);
    expectClose(jAt({ ...metal, U: 0.3, Wp: 1e-3 }), j, 1e-12);
  });

  test("electrons over the barrier carry the current", () => {
    for (const U of evenly(0.1, 0.3, 4)) {
      const { values, jTh } = solved({ ...metal, U });
      expect(jTh / values.j!).toBeGreaterThan(0.99);
      expect(values.jpS! / values.j!).toBeLessThan(1e-3);
    }
  });

  test("its length does not matter", () => {
    const thermal = (Wn: number) => solved({ ...metal, U: -1, Wn }).jTh;
    expectClose(thermal(5e-4), thermal(300e-4), 1e-3);
  });
});

describe("light", () => {
  test("the photocurrent goes with the light", () => {
    const jph = (light: number) => {
      const settings = settingsOf({ light, U: -2 });
      return pointAt(junctionAt(settings, constantsOf({}), 300), -2).jph;
    };
    expect(jph(1)).toBeLessThan(0);
    expectClose(jph(1), 4 * jph(0.25), 1e-12);
  });

  test("a photocurrent that no voltage changes does not hide the slope of the rest", () => {
    // The zone fills both regions, so all pairs are collected.
    const full = { NA: 1e14, ND: 1e14, Wp: 1e-4, Wn: 1e-4, T: 350 };
    for (const material of ["Si", "GaAs"] as const)
      for (const U of [-2, -3, -5]) {
        const given = { ...full, material, U };
        const { gd } = solved({ ...given, light: 1, hnu: 3 }).values;
        expect(gd).toBeGreaterThan(0);
        expectClose(gd, solved(given).values.gd, 1e-3);
      }
  });

  test("photons below the band gap create nothing", () => {
    const dark = solved({ U: -2 }).values;
    const weak = solved({ U: -2, light: 1, hnu: 1.1 }).values;
    expect(weak.jph).toBe(0);
    expect(weak.j).toBe(dark.j);
  });
});

test("carriers too few for any number leave finite results", () => {
  const few = { "c.k": CONSTANTS.k.min, "c.q": CONSTANTS.q.max };
  const state = solved({ ...few, U: 0.5 });
  // Where nothing conducts r_d is endless, and "∞" stands there.
  const { UD, j, ni, rd, ...values } = state.values;
  expect(ni).toBe(0);
  expectClose(UD, 1.12, 0.01);
  expect(j).toBe(0);
  expect(rd).toBe(Infinity);
  for (const [name, value] of Object.entries(values))
    expect(value, name).toSatisfy(Number.isFinite);
});

test("where e^(U/U_T) exceeds every number, the injection grows on", () => {
  const k = CONSTANTS.k.value / 6;
  const cold = (U: number) => solved({ material: "GaN", "c.k": k, U });
  for (const U of [2.9, 2.98, 3.02, 3.1, 3.2]) {
    const [here, further] = [U, U + 0.05].map(cold);
    // Between e^(U/2U_T) of the strong injection and e^(U/U_T)
    const rise = Math.exp(0.05 / here.values.UT!);
    for (const name of ["pEdge", "jpS", "CD"] as const) {
      const found = further.values[name]! / here.values[name]!;
      expect(found, name).toBeGreaterThan(0.99 * Math.sqrt(rise));
      expect(found, name).toBeLessThan(1.01 * rise);
    }
  }
  expect(cold(3.5).case).toBe("strong");
});

describe("depletion zone", () => {
  const DEVICES: Given[] = [
    {},
    { U: -16 },
    { ND: 1e14, Wn: 1e-4, U: -8 },
    { NA: 1e14, ND: 1e14, Wp: 1e-4, Wn: 1e-4, U: -16 },
    { NA: 1e17, ND: 1e17, U: 0.6 },
    { metal: true, U: -5 },
  ];
  test.each(DEVICES)("is as wide as the charge asks for: %o", (given) => {
    const { settings, values, isAtContact } = solved(given);
    const { NA, ND, Wp, Wn, metal } = settings;
    expect(values.w).toBeLessThanOrEqual(Wp + Wn);
    if (!isAtContact && !metal)
      expectClose(values.wp! * NA, values.wn! * ND, 1e-9);
  });

  test("reaches the contact without a step", () => {
    const { wn } = solved({ U: -5 }).values;
    let last = solved({ U: -5, Wn: 1.05 * wn! }).values;
    for (let width = 1.05; width > 0.95; width *= 0.999) {
      const { values } = solved({ U: -5, Wn: width * wn! });
      expectClose(values.w, last.w, 0.01);
      expectClose(values.Emax, last.Emax, 0.01);
      last = values;
    }
  });

  test("keeps a barrier of 1 mV at least", () => {
    const at = junctionAt(settingsOf({}), constantsOf({}), 300);
    for (const Uj of [at.UD - 5e-4, at.UD, at.UD + 0.5])
      expect(pointAt(at, Uj).zone.barrier).toBe(1e-3);
  });
});

describe("diffusion capacitance", () => {
  const strong = { NA: 1e17, ND: 1e15, Wp: 20e-4, Wn: 20e-4 };
  const DEVICES: Given[] = [
    ...[300, 50, 5].map((Wn) => ({ U: 0.4, Wn: Wn * 1e-4 })),
    { U: 0.4, Wp: 1e-5, Wn: 1e-5, NA: 1e17, ND: 1e17 },
    ...[0.3, 0.55, 0.65, 0.8].map((U) => ({ ...strong, U })),
  ];

  test.each(DEVICES)("is the stored charge over the voltage: %o", (given) => {
    const { values } = solved(given);
    const at = junctionAt(settingsOf(given), constantsOf(given), 300);
    const { Uj } = values;
    const here = pointAt(at, Uj!);
    /** ∫ q·p′ dx of both regions, which stay as wide as they are */
    const charge = (Uj: number) => {
      const there = pointAt(at, Uj);
      return (["p", "n"] as const).reduce((sum, side) => {
        const { diffusing } = here[side]!;
        const step = diffusing / 2000;
        const p = evenly(step / 2, diffusing - step / 2, 1999).map((x) =>
          excessAlong(x, there[side]!.excess, 0, diffusing, at[side]!.L),
        );
        return sum + at.material.q * step * p.reduce((a, b) => a + b, 0);
      }, 0);
    };
    const slope = (charge(Uj! + 1e-5) - charge(Uj! - 1e-5)) / 2e-5;
    expectClose(values.CD, slope, 0.05);
  });
});
