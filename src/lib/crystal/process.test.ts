import { describe, expect, test } from "vitest";

import { GUIDE } from "~/lib/guide";
import { settingsWith } from "~/lib/parameters";
import type { SettingsOf } from "~/lib/settings";
import { expectClose, reference } from "../../../test/reference";

import type { CrystalState } from "./state";
import { changed, type Given, solved } from "./testing";

type Change = Partial<SettingsOf["crystal"]>;

const inBar = ({ settings, excess }: CrystalState, shares: readonly number[]) =>
  shares.map((share) => excess(share * settings.length));

const largest = (values: readonly number[]) =>
  Math.max(...values.map(Math.abs));

/** A frame counts more than digits: as far off as nobody sees in the pictures. */
const SEEN = { j: 0.03, mean: 0.065, excess: 0.095 };

describe("reference values", () => {
  interface Expected {
    tau: number;
    duration: number;
    T: number[];
    U: number[];
    j: number[];
    sigma: number[];
    mean: number[];
    excess: number[][];
  }
  const file = reference<
    { before: Given; changes: (Change & { at?: number })[] },
    Expected
  >("time-crystal");
  const { cases } = file;
  const t = file.t as number[];
  const places = file.places as { shares: number[] };

  test.each(cases)("$name", ({ given, expected }) => {
    let shown = solved(given.before);
    let process = changed(shown, {});
    for (const { at, ...change } of given.changes) {
      if (at !== undefined) shown = process.at((at * process.duration) / 6);
      process = changed(shown, change);
    }
    const tau = process.duration / 6;
    expectClose(tau, expected.tau, 1e-4);
    expectClose(process.duration, expected.duration, 1e-4);

    const moments = t.map((inTau) => process.at(inTau * tau));
    const of = (name: "T" | "U") => moments.map((s) => s.settings[name]);
    expectClose(
      { T: of("T"), U: of("U") },
      { T: expected.T, U: expected.U },
      1e-4,
    );
    const values = (name: "j" | "sigma") => moments.map((s) => s.values[name]);
    expectClose(values("j"), expected.j, SEEN.j, 0, "j");
    expectClose(values("sigma"), expected.sigma, SEEN.j, 0, "sigma");
    const means = moments.map((s) => s.values.dnMean);
    expectClose(
      means,
      expected.mean,
      0,
      SEEN.mean * largest(expected.mean),
      "mean",
    );
    expectClose(
      moments.map((state) => inBar(state, places.shares)),
      expected.excess,
      0,
      SEEN.excess * largest(expected.excess.flat()),
      "excess",
    );
  });
});

const EVERY: { name: string; before: Given; change: Change }[] = [
  { name: "light on", before: { U: 1 }, change: { light: 0.5 } },
  { name: "light off", before: { U: 1, light: 0.5 }, change: { light: 0 } },
  {
    name: "all at once",
    before: { U: 5, light: 0.2, T: 250, tau0: 1e-6 },
    change: { U: -3, light: 0.9, lamp: 0.8, T: 420, tau0: 1e-5 },
  },
  {
    name: "without light",
    before: { U: 1 },
    change: { U: 4, T: 500, tau0: 1e-7 },
  },
  {
    name: "p-type GaAs",
    before: { material: "GaAs", ND: 0, NA: 1e15, light: 0.1, hnu: 2, U: 2 },
    change: { hnu: 1, U: 10 },
  },
];
const sharesOfTau = [0, 1e-4, 0.01, 0.1, 0.3, 0.8, 1.5, 3, 5, 5.3, 5.9, 6];

describe.each(EVERY)("$name", ({ before, change }) => {
  const shown = solved(before);
  const process = changed(shown, change);
  const { tau } = process.at(0);
  const at = (inTau: number) => process.at((inTau * process.duration) / 6);
  const places = Array.from(
    { length: 241 },
    (_, i) => (i * shown.settings.length) / 240,
  );
  const picture = ({ values, profile }: CrystalState) => ({
    values,
    profile: profile(places),
  });

  test("begins at what is shown, also in steps back, and ends in the steady state", () => {
    expect(tau).toBe(shown.tau);
    for (const early of [0, -1, -50])
      expect(picture(at(early))).toEqual(picture(shown));
    const end = solved({ ...before, ...change });
    for (const late of [6, 7]) expect(picture(at(late))).toEqual(picture(end));
  });

  test("glides without a jump, at the beginning and at the end, too", () => {
    const j = (inTau: number) => at(inTau).values.j ?? NaN;
    const most = Math.max(...sharesOfTau.map((inTau) => Math.abs(j(inTau))));
    expectClose(j(1e-7), j(0), 0, 1e-4 * most);
    expectClose(j(6 - 1e-7), j(6), 0, 1e-4 * most);
    for (const inTau of sharesOfTau)
      expectClose(j(inTau * 1.0001), j(inTau), 0, 1e-3 * most);
  });

  test("in the middle another change begins where this one is, half the light, too", () => {
    for (const inTau of [0.001, 0.2, 2, 5.5]) {
      const there = at(inTau);
      const next = changed(there, { light: there.settings.light / 2 });
      expect(picture(next.at(0))).toEqual(picture(there));
      const [j, soon] = [there, next.at(1e-9 * next.duration)].map(
        ({ values }) => values.j ?? NaN,
      );
      expectClose(soon, j, 1e-4);
    }
  });

  test("a change of 1 nV on the way changes next to nothing", () => {
    const { U } = { ...shown.settings, ...change };
    for (const inTau of [0.05, 0.5]) {
      const there = at(inTau);
      const touched = changed(there, { ...change, U: U + 1e-9 });
      // A shorter lifetime on the way makes what is left of it shorter, too.
      if (touched.duration < 0.999 * process.duration) continue;
      const js = sharesOfTau.map((later) => [
        at(inTau + later).values.j ?? NaN,
        touched.at((later * process.duration) / 6).values.j ?? NaN,
      ]);
      for (const [alone, disturbed] of js)
        expectClose(disturbed, alone, 0, 0.02 * largest(js.flat()));
    }
  });

  test("n·p, n − p, j and σ fit together at every moment and every place", () => {
    for (const inTau of sharesOfTau) {
      const state = at(inTau);
      const { UT = 0, ni = 0, n: n0 = 0, p: p0 = 0 } = state.values;
      const { n, p, WFn, WFp } = state.profile(places);
      places.forEach((_, i) => {
        const product = 2 * Math.log(ni) + (WFn[i] - WFp[i]) / UT;
        expectClose(Math.log(n[i]) + Math.log(p[i]), product, 1e-9, 1e-6);
        expectClose(n[i] - p[i], n0 - p0, 0, 1e-9 * Math.max(n[i], p[i]));
        expect(Math.min(n[i], p[i])).toBeGreaterThanOrEqual(0);
      });
      const { sigma = 0, E = 0, j, mun = 0 } = state.values;
      if (Math.abs(mun * E) < 0.01 * state.constants.vsat_Si)
        expectClose(j, sigma * E, 0.01);
    }
  });
});

test("a long bar with a short lifetime: a τ after the light went out 1/e of the pairs are left", () => {
  const shown = solved({ length: 0.1, tau0: 1e-8, light: 0.5 });
  const { values } = changed(shown, { light: 0 }).at(shown.tau);
  expectClose(values.dnMean, (shown.values.dnMean ?? 0) / Math.E, 0.02);
});

test("the last pairs fade as they are counted, and another change does not bring them back", () => {
  const shown = solved({ length: 0.1, tau0: 1e-8, light: 0.5 });
  const process = changed(shown, { light: 0 });
  const shares = Array.from({ length: 241 }, (_, i) => i / 240);
  for (const inTau of [4, 5.2, 5.5, 5.8]) {
    const there = process.at((inTau * process.duration) / 6);
    const next = changed(there, { tau0: 1.01e-8 });
    for (const state of [there, next.at(1e-6 * next.duration)]) {
      const pairs = inBar(state, shares);
      const mean = pairs.reduce((sum, one) => sum + one) / 241;
      expectClose(state.values.dnMean, mean, 0.02);
      expectClose(state.excessMax, largest(pairs), 0.02);
      expectClose(pairs, inBar(there, shares), 0.02, 0.01 * largest(pairs));
    }
  }
});

test("0.01 K beside another change is not seen", () => {
  for (const change of [{ U: 3 }, { light: 0.6 }]) {
    const shown = solved({ U: 1, light: 0.2 });
    const [alone, both] = [change, { ...change, T: 300.01 }].map((it) =>
      changed(shown, it),
    );
    for (const inTau of sharesOfTau)
      expectClose(
        both.at(inTau * shown.tau).values.j,
        alone.at(inTau * shown.tau).values.j,
        1e-3,
      );
  }
});

test("finite and never negative from 50 to 600 K in every material, wherever n_i lies", () => {
  for (const material of ["Si", "Ge", "GaAs", "GaN", "AlN", "SiO2"] as const)
    for (const [T, to] of [
      [50, 600],
      [600, 50],
      [50, 50],
    ])
      for (const light of [0, 1]) {
        const shown = solved({ material, T, U: 20, light, hnu: 3.5 });
        const process = changed(shown, { T: to, U: -20, light: 1 - light });
        for (const inTau of sharesOfTau) {
          const { values, profile } = process.at(inTau * shown.tau);
          const { n, p } = profile([0, 0.01, 0.013, 0.02, 0.03]);
          const all = [...Object.values(values), ...n, ...p];
          expect(all.every(Number.isFinite)).toBe(true);
          expect(Math.min(...n, ...p, values.dnMean ?? -1)).not.toBeLessThan(0);
        }
      }
});

describe("the current over time", () => {
  const currentAfter = (before: Given, change: Change) =>
    changed(solved(before), change).current;

  test("while there are pairs, from beginning to end", () => {
    const { x, y } = currentAfter({ U: 1 }, { light: 0.5 })!;
    expect(x[0]).toBe(0);
    expect(x[x.length - 1] / (6 * 9.8039e-6)).toBeGreaterThan(0.99);
    expectClose([y[0], y[y.length - 1]], [61.258, 72.19], 0.001);
  });

  test.each<[string, Given, Change]>([
    ["light on", { U: 1 }, { light: 0.5 }],
    ["more light", { U: 1, light: 0.1 }, { light: 0.5 }],
    ["the lamp moves", { U: 1, light: 0.5, lamp: 0.1 }, { lamp: 0.5 }],
  ])("%s with a shorter lifetime: no peak", (_, before, change) => {
    const { y } = currentAfter(before, { ...change, tau0: 1e-7 })!;
    const [from, to] = [y[0], y[y.length - 1]];
    const beyond = Math.max(...Array.from(y)) - Math.max(from, to);
    expect(beyond).toBeLessThan(0.2 * Math.abs(to - from));
  });

  test("not without pairs or without a voltage", () => {
    expect(currentAfter({ U: 1 }, { U: 2 })).toBeUndefined();
    expect(currentAfter({ U: 1, hnu: 1 }, { light: 0.5 })).toBeUndefined();
    expect(currentAfter({}, { light: 0.5 })).toBeUndefined();
  });
});

test("the guide's step of switching off shows the decay with τ that it speaks of (p. 94)", () => {
  const { before, set } = GUIDE.crystal.find(({ key }) => key === "lightOff")!;
  const shown = solved(settingsWith("crystal", before!));
  const lamp = shown.settings.lamp * shown.settings.length;
  const process = changed(shown, settingsWith("crystal", set));
  const left = process.at(shown.tau).excess(lamp) / shown.excess(lamp);
  expectClose(left, Math.exp(-1), 0.1);
});
