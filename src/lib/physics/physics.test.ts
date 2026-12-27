import { describe, expect, it } from "vitest";

import { expectClose, reference } from "../../../test/reference";
import { type Constants, DEFAULTS } from "../constants";
import data from "../data/constants.json";
import type { Material } from "../settings";
import {
  breakdown,
  builtInVoltage,
  debyeLength,
  diffusionLength,
  diffusionWidth,
  dopedRegion,
  effectiveDoping,
  effectiveLength,
  excessAlong,
  atEdge,
  excessAtEdge,
  lifetime,
  majorities,
  type MaterialAt,
  materialAt,
  mobility,
  multiplication,
  root,
  slopeAtEnd,
  slopeAtStart,
  velocity,
  wavelength,
  zoneAtMetal,
  zoneBetween,
  zoneCurrent,
} from ".";

type Changed = { constants?: Partial<Constants> };
type Numbers = Record<string, number>;

const { q, eps0 } = DEFAULTS;
const minorities = (N: number, material: MaterialAt) =>
  dopedRegion("n", N, 1, 1, material, DEFAULTS).minority;
const MATERIALS: Material[] = ["Si", "Ge", "GaAs", "GaN", "AlN", "SiO2"];

describe("material and transport", () => {
  const { cases, ...places } = reference<
    { material: Material; T: number },
    Record<string, unknown>,
    Changed
  >("values-material");
  const { N, E } = places as unknown as { N: number[]; E: number[] };

  it.each(cases)("$name", ({ given, constants, expected, tolerance }) => {
    const m = materialAt(given.material, given.T, {
      ...DEFAULTS,
      ...constants,
    });
    const { lnNi, ...others } = expected;
    const EIGHT_DIGITS = 5e-8;
    expectClose(m.lnNi, lnNi, EIGHT_DIGITS, tolerance);
    expectClose(
      {
        UT: m.UT,
        NL: m.NLT,
        NV: m.NVT,
        ni: m.ni,
        mun: N.map((n) => mobility(m.electrons, n)),
        mup: N.map((n) => mobility(m.holes, n)),
        vn: E.map((e) => velocity(m.electrons, mobility(m.electrons, 1e15), e)),
        vp: E.map((e) => velocity(m.holes, mobility(m.holes, 1e15), e)),
      },
      others,
      tolerance!,
    );
  });

  it("the mobility over the doping is that of p. 65 and 74 of the notes", () => {
    const N = [1e15, 1e16, 1e17, 1e18, 1e19, 1e20];
    const { electrons, holes } = materialAt("Si", 300, DEFAULTS);
    const at = (carrier: typeof electrons) =>
      N.map((n) => mobility(carrier, n));
    expectClose(at(electrons), [1400, 1110, 720, 335, 130, 78], 0.08);
    expectClose(at(holes), [480, 450, 355, 205, 97, 50], 0.08);
  });

  it("the mobility of silicon over the temperature is that of p. 66 of the notes", () => {
    const kelvins = [100, 150, 200, 300, 400, 490];
    const at = (N: number) =>
      kelvins.map((T) => mobility(materialAt("Si", T, DEFAULTS).electrons, N));
    for (const [N, onPage] of [
      [1e13, [16700, 7420, 3920, 1470, 680, 410]],
      [1e16, [4870, 3620, 2510, 1240, 670, 410]],
      [1e17, [1690, 1380, 1150, 810, 560, 410]],
      [1e18, [232, 354, 380, 311, 244, 204]],
    ] as const)
      expectClose(at(N), onPage, 0.2);
  });

  it("only with much doping is the mobility highest at a temperature between, near 200 K (p. 66)", () => {
    const kelvins = Array.from({ length: 41 }, (_, i) => 100 + 10 * i);
    const highestAt = (N: number) => {
      const all = kelvins.map((T) =>
        mobility(materialAt("Si", T, DEFAULTS).electrons, N),
      );
      return kelvins[all.indexOf(Math.max(...all))];
    };
    expect([1e13, 1e16, 1e17].map(highestAt)).toEqual([100, 100, 100]);
    expect(highestAt(1e18)).toBeGreaterThan(170);
    expect(highestAt(1e18)).toBeLessThan(250);
  });

  it("electrons are more mobile than holes in silicon, however much it is doped (p. 63)", () => {
    const { electrons, holes } = materialAt("Si", 300, DEFAULTS);
    for (const N of [1e14, 1e16, 1e18, 1e19, 5e19, 1e20])
      expect(mobility(electrons, N), `${N}`).toBeGreaterThan(
        mobility(holes, N),
      );
  });

  it("the electrons of GaAs are fastest at about 3 kV/cm, 2·10⁷ cm/s, and get slower beyond (p. 72)", () => {
    const { electrons } = materialAt("GaAs", 300, DEFAULTS);
    const at = (E: number) => velocity(electrons, mobility(electrons, 1e10), E);
    const onPage = [
      [150, 1.24e6],
      [300, 2.45e6],
      [500, 4.04e6],
      [1500, 1.26e7],
      [2000, 1.61e7],
      [2500, 1.83e7],
      [3000, 1.98e7],
      [4000, 1.94e7],
      [5000, 1.79e7],
      [1.5e4, 1.17e7],
      [3e4, 9.7e6],
      [5e4, 8.3e6],
      [7e4, 7.8e6],
      [1e5, 6.9e6],
      [1.5e5, 6.7e6],
    ];
    expectClose(
      onPage.map(([E]) => at(E)),
      onPage.map(([, v]) => v),
      0.12,
    );
    expect(at(1e5)).toBeLessThan(at(3e3) / 2);
    expect(at(-3e3)).toBe(-at(3e3));
    for (const E of [1e-300, 1e200]) expect(at(E)).toBeGreaterThan(0);
  });

  it("an insulator has no carriers, and none that move", () => {
    const m = materialAt("SiO2", 300, DEFAULTS);
    expect(m.ni).toBe(0);
    expect(mobility(m.electrons, 1e16)).toBe(0);
    expect(velocity(m.holes, 0, 1e5)).toBe(0);
  });
});

/** Everything one of these cases may ask for, by its name in the reference */
function resultsOf(
  given: Numbers & { material?: Material },
  constants: Constants,
) {
  const { material = "Si", T = 300 } = given;
  const m = {
    ...materialAt(material, T, constants),
    ...("ni" in given && { ni: given.ni, lnNi: Math.log(given.ni) }),
    ...("UT" in given && { UT: given.UT }),
    ...("epsr" in given && { eps: eps0 * given.epsr }),
  };
  const { NA = 0, ND = 0, N = 0, U = 0, w = 0, L = 1, tau = 1 } = given;
  const net = Math.abs(ND - NA);
  const [most, least] = [majorities(net, m.ni), minorities(net, m)];
  const zone = () => {
    const b = { N: given.Nb, room: given.Wb };
    const found = given.Na
      ? zoneBetween(m, given.barrier, { N: given.Na, room: given.Wa }, b)
      : zoneAtMetal(m, given.barrier, b);
    return { ...found, reach: found.isAtContact };
  };
  const { c1, c2 } = given;
  return {
    ni: m.ni,
    UT: m.UT,
    n: ND >= NA ? most : least,
    p: ND >= NA ? least : most,
    UD: builtInVoltage(m, NA, ND),
    mun: mobility(m.electrons, N),
    D: m.UT * given.mu,
    ...("barrier" in given && zone()),
    ...breakdown(m, effectiveDoping(NA, ND), constants),
    M: multiplication(U, given.UBR, constants),
    excess: excessAtEdge(m, N, U),
    c: [0, 0.1, 0.5, 0.9, 1].map((s) => excessAlong(s * w, c1, c2, w, L)),
    slope0: slopeAtStart(c1, c2, w, L),
    slopeW: slopeAtEnd(c1, c2, w, L),
    Leff: effectiveLength(w, L),
    width: diffusionWidth(w, given.W, given.LD, given.room),
    LD: debyeLength(m, N),
    tau: lifetime(given.tau0, N, constants),
    L: diffusionLength(given.D, tau),
    C: m.eps / w,
    lambda: wavelength(given.W, constants),
    jRLZ: zoneCurrent(m, w, tau, U),
  };
}

describe.each(["values-junction", "values-notes"])("%s", (file) => {
  const { cases } = reference<
    Numbers & { material?: Material },
    Record<string, unknown>,
    Changed
  >(file);

  it.each(cases)("$name", ({ given, constants, expected, tolerance }) =>
    expectClose(
      resultsOf(given, { ...DEFAULTS, ...constants }),
      expected,
      tolerance!,
    ),
  );
});

describe("a zone that reaches a contact", () => {
  const m = { eps: 11.9 * eps0, q };
  const a = { N: 1e17, room: 1e-4 };
  /** Voltages at which first b, then a is depleted up to its contact */
  const barriers = [2, 20, 60, 100, 150, 300, 1000];

  it("fills up without a jump of width and fields, and holds the whole voltage", () => {
    for (const N of [1e15, 5e16, 1e17, 1e18])
      for (const barrier of barriers) {
        const b = { N, room: 1.3e-4 };
        const zone = zoneBetween(m, barrier, a, b);
        const { wa, wb, Emax, Ea, Eb } = zone;
        expect(((Emax + Ea) * wa + (Emax + Eb) * wb) / 2).toBeCloseTo(
          barrier,
          8,
        );
        expect(wa).toBeLessThanOrEqual(a.room);
        expect(wb).toBeLessThanOrEqual(b.room);
        const mirrored = zoneBetween(m, barrier, b, a);
        expect(mirrored.wa).toBeCloseTo(wb, 12);
        expect(mirrored.Emax / Emax).toBeCloseTo(1, 9);
      }
  });

  it("begins exactly where a free zone ends", () => {
    const b = { N: 1e16, room: Infinity };
    const free = zoneBetween(m, 5, a, b);
    for (const change of [-1e-9, 1e-9]) {
      const room = free.wb * (1 + change);
      const zone = zoneBetween(m, 5, a, { N: b.N, room });
      expect(zone.isAtContact).toBe(change < 0);
      expect(zone.w / free.w).toBeCloseTo(1, 7);
      expect(zone.Emax / free.Emax).toBeCloseTo(1, 7);
      expect(zone.Eb / free.Emax).toBeCloseTo(0, 7);
    }
  });

  it("at a metal, too", () => {
    const free = zoneAtMetal(m, 5, { N: 1e16, room: Infinity });
    const zone = zoneAtMetal(m, 5, { N: 1e16, room: free.w * (1 - 1e-9) });
    expect(zone.isAtContact).toBe(true);
    expect(zone.Emax / free.Emax).toBeCloseTo(1, 7);
    expect(zone.Eb / free.Emax).toBeCloseTo(0, 7);
  });
});

describe("excess in a region", () => {
  it("its slopes are those of the profile, in short and in long regions", () => {
    for (const r of [1e-7, 1e-3, 1, 19.9, 20.1]) {
      const [c1, c2, w, L] = [3, 2, r * 1e-3, 1e-3];
      const h = 1e-5 * Math.min(w, L);
      const c = (x: number) => excessAlong(x, c1, c2, w, L);
      expectClose(slopeAtStart(c1, c2, w, L), (c(0) - c(h)) / h, 1e-3);
      expectClose(slopeAtEnd(c1, c2, w, L), (c(w - h) - c(w)) / h, 1e-3);
    }
  });

  it("follows both laws of the notes: p. 127 below the doping, p. 139 beyond, and bends between them", () => {
    const m = materialAt("Si", 300, DEFAULTS);
    const N = 1e16;
    const ideal = (U: number) => (m.ni ** 2 / N) * Math.expm1(U / m.UT);
    const at = (U: number) => excessAtEdge(m, N, U);
    for (const U of [-1, -0.1, 0.2, 0.5]) expectClose(at(U), ideal(U), 1e-3);
    // A quarter of the doping still is on the ideal characteristic (p. 163, 164).
    const quarter = m.UT * Math.log((N / m.ni) ** 2 / 4);
    expectClose(at(quarter), N / 4, 0.02);
    for (const U of [0.85, 0.9, 1.1])
      expectClose(at(U), m.ni * Math.exp(U / (2 * m.UT)), 0.01);
    const steps = Array.from({ length: 200 }, (_, i) => i / 200);
    const slopes = steps.map((U) => Math.log(at(U + 0.005) / at(U + 1e-4)));
    for (const [i, slope] of slopes.slice(21).entries())
      expect(slope, `${steps[i + 21]}`).toBeLessThan(slopes[i + 20] * 1.0001);
  });

  it("the density and its steepness at the edge fit the excess, whatever the doping", () => {
    for (const material of ["Si", "Ge", "GaAs"] as const)
      for (const T of [250, 300, 500])
        for (const N of [1e13, 1e16, 1e19])
          for (const U of [-0.3, -0.01, 0.01, 0.4, 0.8, 1.2]) {
            const m = materialAt(material, T, DEFAULTS);
            const { excess, lnDensity, steepness } = atEdge(m, N, U);
            const what = `${material} ${T} ${N} ${U}`;
            const all = minorities(N, m) + excess;
            if (U > -0.1) expectClose(Math.exp(lnDensity), all, 1e-6, 0, what);
            const h = 1e-6;
            const slope =
              (excessAtEdge(m, N, U + h) - excessAtEdge(m, N, U - h)) / (2 * h);
            const product = Math.exp(2 * m.lnNi + U / m.UT) / m.UT;
            if (U > -0.1)
              expectClose(steepness * product, slope, 1e-4, 0, what);
          }
  });
});

it("a breakdown voltage never turns its sign", () => {
  const constants = { ...DEFAULTS, alphaBR: 1 };
  for (const T of [250, 300, 450])
    for (const Neff of [1e14, 4.5e17, 1e19]) {
      const { UBR } = breakdown({ T, Wg: 1.12 }, Neff, constants);
      expect(UBR).toBeGreaterThan(0);
    }
});

it("every result is finite with any constant at either of its limits", () => {
  for (const [key, { min, max }] of Object.entries(data.constants))
    for (const value of [min, max])
      for (const material of MATERIALS)
        for (const T of [50, 300, 800]) {
          const constants = { ...DEFAULTS, [key]: value };
          const m = materialAt(material, T, constants);
          const mu = mobility(m.electrons, 1e17) + mobility(m.holes, 1e17);
          const results: unknown[] = [
            m.UT,
            m.ni,
            mu,
            velocity(m.electrons, mobility(m.electrons, 1e13), 2e5),
            velocity(m.holes, mobility(m.holes, 1e13), 2e5),
          ];
          if (m.eps > 0 && m.NLT > 0 && T > 200) {
            const Neff = effectiveDoping(1e14, 1e19);
            const { UBR300, UBR, alpha } = breakdown(m, Neff, constants);
            results.push(
              ...[UBR300, UBR, alpha],
              builtInVoltage(m, 1e14, 1e19),
              excessAtEdge(m, 1e14, 5),
              zoneCurrent(m, 1e-4, 1e-6, 5),
            );
          }
          const wrong = results.filter((result) => !Number.isFinite(result));
          expect(wrong, `${key} ${value} ${material} ${T}`).toEqual([]);
        }
});

describe("one root", () => {
  it.each<[string, (x: number) => number, number, number, number, number]>([
    ["a line", (x) => x - 0.3, 0, 1, 0.3, 6],
    ["a cube", (x) => x ** 3 - 2, 0, 5, Math.cbrt(2), 14],
    ["a diode", (x) => 1e-12 * Math.exp(x / 0.026) - 1, -1, 2, 0.71841, 45],
    ["a step", (x) => (x < 0.7 ? -1 : 1), 0, 1, 0.7, 45],
    ["one without end", (x) => (x < 0.5 ? -Infinity : x), 0, 1, 0.5, 45],
    ["downwards", (x) => Math.cos(x), 3, 0, Math.PI / 2, 12],
  ])("%s", (_, f, from, to, place, most) => {
    let calls = 0;
    const counted = (x: number) => (calls++, f(x));
    expect(root(counted, from, to, 1e-12)).toBeCloseTo(place, 5);
    expect(calls).toBeLessThanOrEqual(most);
  });

  it("is an end that is one, else the end nearer to one", () => {
    expect(root((x) => x, 0, 1, 1e-9)).toBe(0);
    expect(root((x) => x - 1, 0, 1, 1e-9)).toBe(1);
    expect(root((x) => x + 1, 0, 1, 1e-9)).toBe(0);
    expect(root((x) => x - 2, 0, 1, 1e-9)).toBe(1);
  });
});
