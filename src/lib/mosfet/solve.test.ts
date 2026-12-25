import { describe, expect, it } from "vitest";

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
    expectNear(bands(along).WL, ofChannel.WL, tolerance!);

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
