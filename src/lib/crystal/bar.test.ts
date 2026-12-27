import { describe, expect, test } from "vitest";

import { type Constant, CONSTANTS, DEFAULTS } from "~/lib/constants";
import { diffusionAt, evenPlaces } from "~/lib/diffusion";
import { entryOf, INITIAL, parametersOf } from "~/lib/parameters";
import { scaleOf } from "~/lib/scales";
import type { Material, SettingsOf } from "~/lib/settings";
import { expectClose, reference } from "../../../test/reference";

import type { CrystalState } from "./state";
import { type Given, solved } from "./testing";

type Settings = SettingsOf["crystal"];

const MATERIALS: Material[] = ["Si", "Ge", "GaAs", "GaN", "AlN", "SiO2"];
const SLIDERS = parametersOf("crystal").filter(
  (name) => entryOf("crystal", name).scale !== "choice",
);

const sliderAt = (name: (typeof SLIDERS)[number], share: number) =>
  scaleOf("crystal", name, INITIAL.crystal, DEFAULTS).valueAt(share);

const settingsAt = (
  shareOf: (slider: number) => number,
  material: Material,
): Settings => ({
  ...INITIAL.crystal,
  ...Object.fromEntries(
    SLIDERS.map((name, i) => [name, sliderAt(name, shareOf(i))]),
  ),
  material,
});

/** Always the same numbers between 0 and 1 (Park and Miller) */
function randomFrom(seed: number) {
  let state = seed;
  return () => (state = (state * 48271) % 2147483647) / 2147483647;
}

test("bands and densities along the bar", () => {
  interface Expected {
    n: number[];
    p: number[];
    WV: number[];
    WFn: number[];
    WFp: number[];
    E: number;
  }
  const { about, cases } = reference<Given, Expected>("crystal-profiles");
  const shares = JSON.parse(/\[[^\]]+\]/.exec(String(about))![0]) as number[];
  for (const { name, given, expected, tolerance } of cases) {
    const state = solved(given);
    const { length, material } = state.settings;
    const shown = state.profile(shares.map((share) => share * length));
    const { n, p, E, ...levels } = expected;
    expectClose(shown, { n, p }, tolerance!, 0, name);
    expectClose(shown, levels, 0, 1e-3, name);
    const everywhere = (value: number) => shares.map(() => value);
    expectClose(shown.E, everywhere(E), 1e-4, 0, name);
    const gap = shown.WL.map((WL, i) => WL - shown.WV[i]);
    expectClose(gap, everywhere(DEFAULTS[`Wg_${material}`]), 1e-9, 0, name);
  }
});

describe("the excess of the light", () => {
  const random = randomFrom(1);
  const lit = Array.from({ length: 60 }, () => {
    const material = MATERIALS[Math.floor(random() * 4)];
    const settings = settingsAt(random, material);
    return { ...settings, light: 0.01 + 0.99 * settings.light, hnu: 3.5 };
  });
  const slowToAgree: Given[] = [
    {
      material: "GaAs",
      ND: 0,
      NA: 3e13,
      length: 50e-4,
      tau0: 1e-6,
      U: 5,
      light: 0.4,
      hnu: 2,
    },
    { ND: 1e14, U: 5, light: 0.05 },
  ];
  const short = { ND: 0, NA: 1.4e13, length: 1e-4, tau0: 1e-4 };
  const sweptOut: Given[] = [
    { ...short, T: 167, U: -15, light: 1 },
    { ...short, T: 167, U: 15, light: 1, lamp: 0.2 },
    { ...short, material: "GaN", T: 111, U: 14, light: 0.34, hnu: 3.46 },
  ];

  test("solves the equation, with the D and the drift that belong to its greatest value", () => {
    const STEPS = 20_000;
    const places = evenPlaces(1, STEPS + 1);
    const diffuse = diffusionAt(places);
    for (const given of [...slowToAgree, ...sweptOut, ...lit]) {
      const state = solved(given);
      const { length, light } = state.settings;
      const { from, to } = state.light!;
      const { E = 0, dnMean } = state.values;
      const equation = {
        width: length,
        D: state.L ** 2 / state.tau,
        v: state.ambipolar * E,
        tau: state.tau,
        lit: { from, to, g: light * DEFAULTS.gmaxCrystal },
        right: { value: 0 },
      };
      const c = diffuse(equation, places, Infinity).after(0);
      const what = JSON.stringify(state.settings);
      const most = c.reduce((a, b) => Math.max(a, b));
      expectClose(state.excessMax, most, 0.01, 0, what);
      const mean = c.reduce((sum, pairs) => sum + pairs) / STEPS;
      expectClose(dnMean, mean, 0.01, 0, what);
      for (let i = 0; i <= STEPS; i += 500)
        expectClose(
          state.excess(places[i] * length),
          c[i],
          0,
          0.01 * most,
          what,
        );
    }
  });

  test("is 0 at both contacts, never negative and greatest under the light", () => {
    for (const given of lit) {
      const state = solved(given);
      const { length } = state.settings;
      const x = Array.from(evenPlaces(length, 1001));
      const excess = x.map(state.excess);
      expect([excess[0], excess[1000]]).toEqual([0, 0]);
      expect(Math.min(...excess)).toBe(0);
      const most = Math.max(...excess);
      expect(most).toBeLessThanOrEqual(1.000001 * state.excessMax);
      const highest = x[excess.indexOf(most)];
      const step = 1.001 * x[1];
      expect(highest).toBeGreaterThanOrEqual(state.light!.from - step);
      expect(highest).toBeLessThanOrEqual(state.light!.to + step);
    }
  });

  test.each([1e-4, 10e-4, 30e-4])(
    "drifts in a bar of %d cm as fast as the holes beside it, however strong the field",
    (length) => {
      const { ambipolar, values } = solved({ U: 20, light: 0.5, length });
      expectClose(ambipolar * (values.E ?? 0), values.vp, 0.01);
    },
  );

  test("is a weak injection only where it exceeds the minorities tenfold", () => {
    const seen = new Set<string>();
    for (const material of ["Si", "Ge", "GaAs"] as const)
      for (const ND of [0, 1e13, 1e15, 1e17])
        for (let T = 250; T <= 700; T += 50)
          for (const light of [0.01, 0.05, 0.3]) {
            const state = solved({ material, ND, T, light, tau0: 1e-8 });
            seen.add(state.case);
            if (state.case !== "weakInjection") continue;
            const { n = 0, p = 0 } = state.values;
            expect(state.excessMax).toBeGreaterThanOrEqual(10 * Math.min(n, p));
          }
    expect(seen).toContain("weakInjection");
  });
});

describe("freeze-out", () => {
  test.each(["Si", "Ge", "GaAs"] as const)(
    "the density has no jump where the levels merge with the band: %s",
    (material) => {
      const { [`NL_${material}` as const]: NL, NL_Si } = DEFAULTS;
      const Nion = (DEFAULTS.Nion * NL) / NL_Si;
      const nAt = (ND: number) => solved({ material, ND, T: 100 }).values.n;
      expectClose(nAt(Nion * (1 - 1e-9)), nAt(Nion * (1 + 1e-9)) ?? NaN, 0.01);
      expect(solved({ material, ND: Nion }).levels.donor).toBeNull();
    },
  );

  test.each([
    [1e17, 8e16],
    [8e16, 1e17],
  ])("counts carriers, not ions: N_D = %d, N_A = %d", (ND, NA) => {
    const state = solved({ ND, NA, T: 70 });
    const { n = 0, p = 0 } = state.values;
    expect(state.case).toBe("freezeout");
    expect(state.ionised).toBeGreaterThan(0.8);
    expect(Math.abs(n - p)).toBeLessThan(0.4 * Math.abs(ND - NA));
  });

  describe.each(["n", "p"] as const)("%s", (kind) => {
    /** From the band of the majorities to W_F and to the level of their impurities, eV */
    const distances = (material: Material, T: number, others = 0) => {
      const doping =
        kind === "n" ? { ND: 1e16, NA: others } : { ND: others, NA: 1e16 };
      const { values, levels } = solved({ material, T, ...doping });
      return kind === "n"
        ? { WF: values.WLF!, level: levels.donor! }
        : { WF: values.WFV!, level: levels.acceptor! };
    };

    test("at 80 K W_F is farther from the band than the level", () => {
      const { WF, level } = distances("Si", 80);
      expect(WF).toBeGreaterThan(level);
    });

    test.each(["Si", "Ge", "GaAs"] as const)(
      "at 5 K it lies between both, with the other doping on the level: %s",
      (material) => {
        const alone = distances(material, 5);
        expect(alone.WF).toBeGreaterThan(0);
        expect(alone.WF).toBeLessThan(alone.level);
        const both = distances(material, 5, 5e15);
        expectClose(both.WF, both.level, 0.12);
      },
    );
  });
});

test("the bands rise to the right for U > 0, always by less than the gap", () => {
  for (const material of MATERIALS)
    for (const U of [-20, -0.1, 0.1, 20]) {
      const { profile, settings } = solved({ material, U });
      const { WL } = profile([0, settings.length]);
      expect(Math.sign(WL[1] - WL[0])).toBe(Math.sign(U));
      expect(Math.abs(WL[1] - WL[0])).toBeLessThan(DEFAULTS[`Wg_${material}`]);
    }
});

describe("every result is finite", () => {
  function expectFinite({ profile, regions, ...state }: CrystalState) {
    const { values, L, excessMax, ambipolar, ionised, tau, settings } = state;
    const numbers = [
      ...Object.values(values),
      ...[L, excessMax, ambipolar, ionised, tau],
      ...Object.values(profile(evenPlaces(regions[0].to, 7))).flatMap(
        (curve: Float64Array) => Array.from(curve),
      ),
    ];
    if (!numbers.every(Number.isFinite))
      expect.fail(JSON.stringify([settings, values, L, excessMax, ambipolar]));
  }

  test("on every slider, dark and lit, with and without a voltage", () => {
    for (const material of MATERIALS)
      for (const name of SLIDERS)
        for (let step = 0; step <= 60; step++)
          for (const rest of [{}, { U: 7, light: 0.5, hnu: 3.5 }]) {
            const value = { [name]: sliderAt(name, step / 60) };
            expectFinite(solved({ material, ...rest, ...value }));
          }
  });

  test("where every slider is at one of its ends", () => {
    for (const material of MATERIALS)
      for (let ends = 0; ends < 2 ** SLIDERS.length; ends++)
        expectFinite(solved(settingsAt((i) => (ends >> i) & 1, material)));
  });

  test("where the light leaves hardly any pairs in the cold", () => {
    const lit: Given = { material: "GaN", light: 0.5, hnu: 3.5, T: 50 };
    const { profile } = solved({ ...lit, ND: 1e17, tau0: 1e-9, length: 0.05 });
    const { p, WFp } = profile(evenPlaces(0.05, 400));
    expect(Math.min(...p)).toBeLessThan(1e-300);
    expect(Array.from(WFp).filter((W) => !Number.isFinite(W))).toEqual([]);
  });

  test("with every constant at either limit", () => {
    const settings: Given[] = [
      {},
      { U: 20, light: 1, hnu: 3.5, length: 0.1 },
      { ND: 0, NA: 1e13, T: 50, U: -20, light: 0.5, hnu: 3.5, length: 1e-4 },
      { ND: 1e19, NA: 1e19, T: 800, light: 0.01, hnu: 3.5 },
    ];
    for (const key of Object.keys(CONSTANTS) as Constant[]) {
      const { min, max, material = "Si" } = CONSTANTS[key];
      for (const value of [min, max])
        for (const given of settings)
          expectFinite(
            solved({ material, ...given, constants: { [key]: value } }),
          );
    }
  });
});
