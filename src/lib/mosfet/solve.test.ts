import { describe, expect, it } from "vitest";

import data from "~/lib/data/constants.json";

import { expectClose, reference } from "../../../test/reference";
import { mosfet } from ".";
import { relativeCapacitance } from "./capacitance";
import type { MosfetState } from "./state";
import { constantsWith, type Given, settingsWith, solved } from "./testing";
import { transistorOf } from "./transistor";

type Changed = { constants?: Record<string, number> };
type Numbers = Record<string, number>;

/** pFETs are given as nFETs in the reference values. */
const asNfet = (state: MosfetState) => {
  const isPfet = state.settings.type === "pfet";
  const sign = isPfet ? -1 : 1;
  const turned = (all: Float64Array) => all.map((value) => sign * value);
  const swapped = <T extends { n: unknown; p: unknown }>(of: T): T =>
    isPfet ? { ...of, n: of.p, p: of.n } : of;
  const bands = (of: { WL: Float64Array; WV: Float64Array }) =>
    isPfet ? { WL: turned(of.WV), WV: turned(of.WL) } : of;
  return { sign, turned, swapped, bands };
};

describe("steady states", () => {
  const { cases } = reference<Given, Numbers & { surface: Numbers }, Changed>(
    "mosfet",
  );

  it.each(cases)("$name", ({ given, constants, expected, tolerance }) => {
    const state = solved(given, constants);
    const { surface, values, across, capacitances, IBS, tau } = state;
    const fet = transistorOf(settingsWith(given), constantsWith(constants));
    const { sign, swapped, bands } = asNfet(state);
    const { gm, markUGS, markUDS, hints, cardHints, limits, ...others } =
      expected;
    expect(mosfet.hints(state)).toEqual(hints);
    expect(mosfet.hintsOnCard(state)).toEqual(cardHints);
    expect(mosfet.limits(state)).toEqual(limits);
    const marks = mosfet
      .marks(state)
      .map(({ parameter, value }) => [parameter, value]);
    expectClose(
      { UDS: null, ...Object.fromEntries(marks) },
      { UGS: markUGS, UDS: markUDS },
      tolerance!,
    );

    const { UCB, wd, ...surfaceThere } = others.surface;
    expectClose(values.gm, gm, 5e-3);
    expectClose(-sign * across.WFn, UCB, tolerance!, 1e-12);
    const { WL, WV } = bands(across.at([0, 0.998 * wd, 1.002 * wd, 1]));
    if (wd) expect([WL[1] < WL[2], WL[2] === WL[3]]).toEqual([true, true]);
    expectClose(
      {
        ...values,
        ...capacitances,
        a: values.a ?? values.aRev,
        case: state.case,
        gamma: values.gammaBody,
        lambda: values.lambdaM,
        sigma: values.sigmaD,
        phib: fet.phib,
        UFB: fet.UFB,
        mu: fet.mu,
        S: state.swing,
        dL: state.pinchedOff,
        IBS,
        tau,
        surface: {
          ...swapped(surface),
          psiS: sign * surface.psi,
          WL: WL[0],
          WV: WV[0],
        },
      },
      { ...others, surface: surfaceThere },
      tolerance!,
    );
  });
});

/** Within `tolerance` of the span of all; the reference has seven digits. */
const expectNear = (
  actual: ArrayLike<number>,
  expected: readonly number[],
  tolerance: number,
  floor = 0,
) => {
  const [least, most] = [Math.min(...expected), Math.max(...expected)];
  const rounding = 5e-7 * Math.max(-least, most);
  const room = Math.max(tolerance * (most - least), rounding, floor);
  expectClose(Array.from(actual), expected, 0, room);
};

type Curves = Record<string, number[]>;

describe("profiles", () => {
  const { cases } = reference<
    Given,
    { along: Curves; down: Curves & Record<"WFn" | "WFgate" | "Uox", number> }
  >("mosfet-profiles");

  it.each(cases)("$name", ({ given, expected, tolerance }) => {
    const state = solved(given);
    const { sign, turned, swapped, bands } = asNfet(state);

    const { x, ...ofChannel } = expected.along;
    const along = state.along(x);
    expectNear(turned(along.U), ofChannel.U, tolerance!);
    expectNear(along.QK, ofChannel.QK, tolerance!);
    expectNear(turned(along.psi), ofChannel.psiS, tolerance!, 1e-9);
    expectNear(bands(state.bandsAlong(x)).WL, ofChannel.WL, tolerance!);

    const { y, n, p, rho, psi, WL, WFn, WFgate, Uox } = expected.down;
    const { across, constants, settings } = state;
    const down = { ...across.at(y), ...bands(across.at(y)) };
    const carriers = swapped(down);
    expectClose(Array.from(carriers.n), n, tolerance!);
    expectClose(Array.from(carriers.p), p, tolerance!);
    const charge = y.map(
      (_, i) => constants.q * (carriers.p[i] - carriers.n[i] - settings.NA),
    );
    expectNear(charge, rho, tolerance!);
    expectNear(down.WL, WL, tolerance!);
    const bulk = bands(across.at([1])).WL[0];
    expectNear(
      down.WL.map((value) => bulk - value),
      psi,
      tolerance!,
    );
    expectClose(
      [sign * across.WFn, sign * across.WFGate, sign * across.Uox],
      [WFn, WFgate, Uox],
      tolerance!,
      1e-6,
    );
    expect(across.WF).toBe(0);
    expect(across.depth).toBeGreaterThanOrEqual(y.at(-1)! * 0.999);
  });
});

describe("C(V)", () => {
  const { cases } = reference<Given, { UGB: number[]; C: number[] }>(
    "mosfet-capacitance",
  );
  it.each(cases)("$name", ({ given, expected, tolerance }) => {
    const fet = transistorOf(settingsWith(given), constantsWith());
    const C = expected.UGB.map((UGB) => relativeCapacitance(fet, UGB));
    expectClose(C, expected.C, tolerance!);
  });
});

describe("the example of the lecture notes", () => {
  const { cases } = reference<Given & { mu?: number }, Numbers>(
    "junction-notes",
  );
  const example = cases.filter(({ given }) => given.dox !== undefined);

  it.each(example)(
    "$name",
    ({ given: { mu = 200, ...given }, expected, tolerance }) => {
      const { dox, L, UGS } = given;
      const state = solved({ dox, L, ...(UGS && { UGS }) }, { muChN: mu });
      const { CoxTotal, ID } = state.values;
      expectClose({ C: CoxTotal, ID }, expected, tolerance!);
    },
  );

  it("a pFET of the same size carries about half the current (cmos_gatter p. 6)", () => {
    const { ID } = solved({ type: "pfet" }).values;
    expectClose(ID / solved().values.ID, 0.5, 0.1);
  });

  it("the whole oxide capacitance lies between gate and bulk in cut-off (p. 292)", () => {
    const { capacitances, values } = solved({ UGS: 0 });
    expectClose(capacitances.CGB, values.CoxTotal, 0.01);
  });

  it("the oxide sees 3.8 MV/cm and leaks about 1 nA/µm² (p. 282)", () => {
    const { Eox, jG } = solved({ UGS: 1, UDS: 0 }).values;
    expectClose(Math.abs(Eox), 3.85e6, 0.03);
    expectClose(Math.abs(jG), 0.1, 0.3);
  });

  it("are two of them", () => {
    expect(example).toHaveLength(2);
  });
});

it("the threshold of a pFET, as shown, falls with a reverse voltage and more doping, rises with |U_DS| and T", () => {
  const given: Given = { type: "pfet", NK: 1e18, L: 1e-5, UGS: 0.3 };
  const shown = (changed: Given = {}) =>
    -solved({ ...given, ...changed }).values.Uth;
  expect(shown()).toBeGreaterThan(0);
  expect(shown({ UBS: -1 })).toBeLessThan(shown());
  expect(shown({ NA: 2e17 })).toBeLessThan(shown());
  expect(shown({ UDS: 2 })).toBeGreaterThan(shown());
  expect(shown({ T: 350 })).toBeGreaterThan(shown());
});

describe("every constant", () => {
  const SETTINGS = (["nfet", "pfet"] as const).flatMap((type) =>
    [
      {},
      { UGS: 3, UDS: 5 },
      { UGS: -3, UDS: 5 },
      { UGS: -3, UDS: 0, UBS: -3 },
      { UGS: 0.2, UDS: -0.5, UBS: 0.1, NK: 1e18, cut: 1 },
      { UGS: 3, UDS: -1, UBS: 0.5, cut: 1 },
      { NA: 1e15, T: 450, dox: 2e-6, L: 5e-6 },
      { NA: 1e18, T: 250, UGS: 0, UDS: 0 },
    ].map((given): Given => ({ ...given, type })),
  );
  const { constants } = data;
  type Name = keyof typeof constants;
  const ofSiliconOrOxide = (Object.keys(constants) as Name[]).filter((key) => {
    const { group, ...entry } = constants[key];
    return "material" in entry
      ? ["Si", "SiO2"].includes(entry.material)
      : ["natural", "transport", "mosfet"].includes(group);
  });

  /** All numbers that a state shows */
  const numbersOf = (state: MosfetState) => {
    const { values, surface, capacitances, across } = state;
    const { depth, WFn, WFGate, Uox } = across;
    const lines = [
      ...Object.values(state.along([0, 0.3, 1])),
      ...Object.values(across.at([0, depth / 9, depth])),
    ];
    return [
      ...Object.values({ ...values, ...capacitances }),
      ...[surface.psi, surface.n, surface.p, state.tau, state.pinchedOff],
      ...[state.swing, state.IBS, depth, WFn, WFGate, Uox],
      ...lines.flatMap((line) => Array.from(line)),
    ];
  };

  it.each(ofSiliconOrOxide)("%s leaves all finite at its limits", (key) => {
    for (const value of [constants[key].min, constants[key].max])
      for (const given of SETTINGS) {
        const state = solved(given, { [key]: value });
        const numbers = numbersOf(state);
        expect(numbers.some(Number.isNaN)).toBe(false);
        if (!mosfet.limits(state).length)
          expect(numbers.every(Number.isFinite)).toBe(true);
      }
  });

  it.each(ofSiliconOrOxide.filter((key) => constants[key].group === "mosfet"))(
    "%s changes something that is shown",
    (key) => {
      const outcome = (changes = {}) =>
        SETTINGS.flatMap((given) => numbersOf(solved(given, changes)));
      const before = outcome();
      const after = outcome({ [key]: constants[key].value * 1.3 });
      const isSeen = after.some(
        (value, i) => Math.abs(value - before[i]) > 1e-3 * Math.abs(before[i]),
      );
      expect(isSeen).toBe(true);
    },
  );
});
