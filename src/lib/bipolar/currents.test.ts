import { describe, expect, it } from "vitest";

import { type Constant, CONSTANTS, DEFAULTS } from "~/lib/constants";
import { changeByHand } from "~/lib/limits";
import { INITIAL } from "~/lib/parameters";

import { expectClose } from "../../../test/reference";
import { bipolar } from ".";
import type { BipolarState } from "./state";
import { type Given, solved } from "./testing";

const TYPES = ["npn", "pnp"] as const;

const range = (from: number, to: number, step: number) =>
  Array.from(
    { length: Math.round((to - from) / step) + 1 },
    (_, i) => from + i * step,
  );

const currentsOf = ({ values }: BipolarState) => ({
  jE: values.jE!,
  jB: values.jB!,
  jC: values.jC!,
});

/** Settings all over the sliders, the same in each run */
const ANYWHERE: Given[] = Array.from({ length: 400 }, (_, i) => {
  const share = (k: number) => (0.5 + i * Math.sqrt(k)) % 1;
  const power = (from: number, to: number, k: number) =>
    10 ** (from + (to - from) * share(k));
  return {
    type: TYPES[i % 2],
    NE: power(17, 20, 2),
    WE: power(-5, -1.6, 3),
    NB: power(15, 18, 5),
    WB: power(-5.3, -2.7, 7),
    NC: power(14, 18, 11),
    WC: power(-5, -1.6, 13),
    tau0: power(-8, -4, 17),
    T: 250 + 200 * share(19),
    UBE: i % 4 ? 0.9 * share(23) : -5 * share(23),
    UCE: -2 + 12 * share(29),
  };
});

it("starts as an ordinary transistor", () => {
  const { case: shown, values } = solved();
  expect(shown).toBe("active");
  expectClose(values.wB, 0.9e-4, 0.05);
  expect(values.B).toBeGreaterThan(550);
  expect(values.B).toBeLessThan(650);
});

it("a long base loses the injected carriers the more the shorter they live", () => {
  expectClose(solved({ WB: 20e-4 }).values.alphaT, 0.89, 0.03);
  const short = solved({ WB: 20e-4, tau0: 1e-8 });
  expectClose(short.values.alphaT, 0.0216, 0.05);
});

it("j_E = j_B + j_C, and all that is computed is finite, everywhere", () => {
  for (const given of ANYWHERE) {
    const state = solved(given);
    const { jE, jB, jC } = currentsOf(state);
    const largest = Math.max(...[jE, jB, jC].map(Math.abs));
    expect(Math.abs(jB + jC - jE)).toBeLessThanOrEqual(1e-9 * largest);
    expect(Object.values(state.values).every(Number.isFinite)).toBe(true);
  }
});

describe("j_C rises with U_BE", () => {
  it.each<Given>([
    { NE: 1e18, NB: 1e15, NC: 1e14, UCE: 1 },
    { NE: 1e17, NB: 1e16, NC: 1e14, WB: 0.3e-4, UCE: 10 },
  ])("up to punch-through: %o", (given) => {
    const states = range(0.4, 0.6, 0.005)
      .map((UBE) => solved({ ...given, UBE }))
      .filter((state) => state.case !== "punch");
    expect(states.length).toBeGreaterThan(1);
    for (let i = 1; i < states.length; i++)
      expect(states[i].values.jC).toBeGreaterThan(states[i - 1].values.jC!);
  });

  it.each<Given>([
    { NB: 3e15, NC: 3e15 },
    { type: "pnp", NE: 1e18, NB: 3e15, NC: 1e17, T: 400, UCE: 1 },
  ])("beyond the diffusion voltage, too: %o", (given) => {
    const all = range(0.6, 0.9, 0.005).map((UBE) => solved({ ...given, UBE }));
    for (let i = 1; i < all.length; i++)
      expect(all[i].values.jC).toBeGreaterThan(all[i - 1].values.jC!);
  });
});

describe("over U_CE", () => {
  const COLLECTORS: Given[] = [
    {},
    { WC: 1e-5 },
    { NC: 1e14 },
    { NC: 1e14, WC: 1e-5 },
    { NC: 1e14, WC: 1e-5, T: 450 },
    { NC: 1e14, WC: 1e-5, T: 250 },
  ];
  const settings = TYPES.flatMap((type) =>
    COLLECTORS.map((collector) => ({ type, ...collector })),
  );

  it.each(settings)("j_C never falls: %o", (given) => {
    for (const UBE of range(0.3, 0.9, 0.1)) {
      const room =
        1e-3 * Math.abs(solved({ ...given, UBE, UCE: 1 }).values.jC!);
      let highest = -Infinity;
      for (const UCE of range(-2, 1.5, 0.05)) {
        const { jC } = currentsOf(solved({ ...given, UBE, UCE }));
        expect(jC).toBeGreaterThanOrEqual(highest - room);
        highest = Math.max(highest, jC);
      }
    }
  });

  it.each(settings)("what the limits allow has no gap: %o", (given) => {
    for (const UBE of range(0.3, 0.9, 0.1)) {
      const isAllowed = range(-2, 10, 0.05).map(
        (UCE) => !bipolar.limits(solved({ ...given, UBE, UCE })).length,
      );
      const changes = isAllowed.filter(
        (allowed, i) => i > 0 && allowed !== isAllowed[i - 1],
      );
      expect(changes.length).toBeLessThanOrEqual(isAllowed[0] ? 1 : 2);
    }
  });

  it("n′ at the emitter stays exactly, and j_B never rises", () => {
    let [excess, lowest] = [solved().values.nEdge, Infinity];
    for (const UCE of range(-0.2, 0.6, 0.02)) {
      const { nEdge, jB } = solved({ UCE }).values;
      expect(nEdge).toBe(excess);
      expect(jB).toBeLessThanOrEqual(lowest);
      [excess, lowest] = [nEdge, jB!];
    }
  });
});

it("without a voltage the collector sends more back than arrives, but the emitter injects", () => {
  for (const UBE of range(0.3, 0.9, 0.02)) {
    const { jE, jC } = currentsOf(solved({ UBE, UCE: 0 }));
    expect(jC).toBeLessThan(0);
    expect(jE).toBeGreaterThan(0);
  }
});

it("the voltages of the junctions make up U_CE; what the bulk takes is only missing at the collector", () => {
  for (const type of TYPES)
    for (const UBE of [0, 0.3, 0.65, 0.86, 0.9])
      for (const UCE of range(-2, 2, 0.1)) {
        const { UjBE, UjBC, values } = solved({ type, UBE, UCE });
        const across = UjBE - UjBC;
        if (values.jC! > 0) expect(Math.abs(across - UCE)).toBeLessThan(1e-9);
        else expect(across).toBeGreaterThan(UCE - 1e-9);
        if (UjBC > UjBE + 5 * values.UT!) expect(values.jE).toBeLessThan(0);
      }
});

describe("inverse operation", () => {
  it("the bulk limits the current", () => {
    const state = solved({ UCE: -2 });
    const { jC, jE } = currentsOf(state);
    expect(Math.abs(jC)).toBeLessThan(1e4);
    expect(jE).toBeLessThan(0);
    const usual = solved().values.gm!;
    expect(Math.abs(state.values.gm!)).toBeLessThan(0.05 * usual);
    expect(state.values.fT).toBeUndefined();
  });

  const { k, q } = DEFAULTS;
  it.each([{ k: k / 2 }, { k: 2 * k }, { q: 2 * q }])(
    "j_C keeps falling with other constants, too: %o",
    (changed) => {
      for (const T of [250, 300]) {
        let before = Infinity;
        for (const UCE of range(-0.3, -2, -0.05)) {
          const { jC, gm, UT } = solved({ T, UCE }, changed).values;
          expect(jC).toBeLessThan(before);
          expect(Math.abs(gm!)).toBeLessThan((0.5 * Math.abs(jC!)) / UT!);
          before = jC!;
        }
      }
    },
  );
});

it("an emitter that its zone fills does not let the current of the holes soar", () => {
  const jpE = (UBE: number) =>
    Math.abs(solved({ NE: 1e17, WE: 1e-5, UBE }).values.jpE!);
  expect(jpE(-5)).toBeLessThan(3 * jpE(-0.1));
});

describe("the neutral base", () => {
  it("is exactly what the two zones leave", () => {
    for (const given of ANYWHERE) {
      const { settings, values, case: shown } = solved(given);
      const { wB, bBE, bBC } = values;
      expect(wB).toBe(Math.max(0, settings.WB - bBE! - bBC!));
      expect(shown === "punch").toBe(wB === 0);
    }
  });

  it("is used up where the control stops, and nothing is infinite there or behind it", () => {
    const shown = {
      ...INITIAL.bipolar,
      UBE: 0.6,
      NB: 1e16,
      WB: 0.5e-4,
      UCE: 1,
    };
    const wanted = { ...shown, UCE: 10 };
    const { settings, limit } = changeByHand(
      "bipolar",
      shown,
      wanted,
      DEFAULTS,
    );
    expect(limit).toBe("punch");
    const { wB } = solved(settings).values;
    expect(wB).toBeLessThan(1e-5 * settings.WB);
    for (const UCE of [settings.UCE, settings.UCE + 0.01]) {
      const { values, shares } = solved({ ...settings, UCE });
      const numbers = [values, shares].flatMap(Object.values);
      expect(numbers.every((one) => Number.isFinite(Number(one)))).toBe(true);
    }
  });
});

describe("with any constant at either limit", () => {
  it.each(TYPES)("everything is finite, %s", (type) => {
    for (const key of Object.keys(CONSTANTS) as Constant[])
      for (const value of [CONSTANTS[key].min, CONSTANTS[key].max])
        for (const given of [
          {},
          { UBE: 0.86, UCE: 0 },
          { UBE: 0, UCE: -1 },
          { UBE: 0.9, UCE: -0.5 },
        ]) {
          const state = solved({ type, ...given }, { [key]: value });
          const { values, shares, blocks, regions, profile, tau } = state;
          const end = regions[4].to;
          const numbers = [
            tau,
            ...Object.values(values),
            ...Object.values(shares).map(Number),
            ...blocks.flatMap(({ from, to, ...rest }) => Object.values(rest)),
            ...Object.values(profile(range(0, end, end / 60))).flatMap((line) =>
              Array.from(line),
            ),
          ];
          const bad = numbers.filter((one) => !Number.isFinite(one));
          expect(bad, `${key} = ${value}, ${JSON.stringify(given)}`).toEqual(
            [],
          );
        }
  });

  it("without intrinsic carriers no current flows, and U_D is the band gap", () => {
    const { min } = CONSTANTS.k;
    const { values, UDBE, UDBC } = solved({}, { k: min });
    expect(values.ni).toBe(0);
    for (const UD of [UDBE, UDBC]) expectClose(UD, DEFAULTS.Wg_Si, 0.01);
    for (const j of ["jE", "jB", "jC", "jnE", "jnC", "jpE", "jRLZ"] as const)
      expect(Math.abs(values[j]!)).toBe(0);
  });
});

it("never lets more carriers through the base than the emitter injects", () => {
  const wide = (UBE: number) => solved({ UBE, WB: 20e-4 }).values;
  expect(wide(0.1).alphaT).toBeLessThan(1);
  for (let UBE = 0.001; UBE < 0.9; UBE += 0.01)
    for (const WB of [1e-6, 1e-4, 20e-4]) {
      const { alphaT = 0 } = solved({ UBE, WB }).values;
      expect(alphaT, `U_BE = ${UBE} V`).toBeLessThanOrEqual(1);
    }
});
