import { expect, it } from "vitest";

import { DEFAULTS } from "~/lib/constants";
import { INITIAL } from "~/lib/parameters";
import { slopeAtEnd, slopeAtStart } from "~/lib/physics";

import { expectClose, reference } from "../../../test/reference";
import { operate } from "./operate";
import { smallSignalAt } from "./small-signal";
import { solved } from "./testing";
import { transistorOf } from "./transistor";

type Numbers = Record<string, number>;

/** Of a region into whose one end minorities are injected: what arrives at the other */
const alphaT = ({ wB, Ln }: Numbers) => ({
  alphaT: slopeAtEnd(1, 0, wB, Ln) / slopeAtStart(1, 0, wB, Ln),
});

const EQUATIONS: Record<string, (given: Numbers) => Numbers> = {
  "A_V = gamma alpha_T": ({ gamma, alphaT }) => ({ AV: gamma * alphaT }),
  "B = A_V/(1 - A_V)": ({ AV }) => ({ B: AV / (1 - AV) }),
  "r_BE = U_T/I_B": ({ UT, IB }) => ({ rBE: UT / IB }),
  "alpha_T = 1/cosh(w_B/L_n)": alphaT,
  "alpha_T = 1/cosh(w_B/L_n), long base": alphaT,
};

const cases = reference<Numbers, Numbers>("junction-notes").cases.filter(
  ({ name }) => name in EQUATIONS,
);

it("has all equations of the lecture notes", () => {
  expect(cases.map(({ name }) => name)).toEqual(Object.keys(EQUATIONS));
});

it.each(cases)("$name", ({ name, given, expected, tolerance }) => {
  expectClose(EQUATIONS[name](given), expected, tolerance!);
});

it("the transistor holds them where they are meant for, in forward active operation", () => {
  const { UT, jE, jB, jC, B, gamma, alphaT, gm, fT, fbeta } = solved({
    NE: 1e18,
    tau0: 1e-4,
  }).values as Numbers;
  const { AV } = EQUATIONS["A_V = gamma alpha_T"]({ gamma, alphaT });
  expectClose(jC / jE, AV, 1e-4);
  expectClose(B, EQUATIONS["B = A_V/(1 - A_V)"]({ AV }).B, 0.02);
  const { rBE } = EQUATIONS["r_BE = U_T/I_B"]({ UT, IB: jB });
  expectClose(fT / fbeta / gm, rBE, 0.02);
});

it("f_beta comes from r_BE, C_D and C_SBE alone (p. 228)", () => {
  const given = { ...INITIAL.bipolar, UBE: 0.5 };
  const transistor = transistorOf(given, DEFAULTS);
  const point = operate(transistor, given.UBE, given.UCE);
  const { rBE, CD, CsBE, fbeta } = smallSignalAt(transistor, point);
  expectClose(fbeta, 1 / (2 * Math.PI * rBE * (CD + CsBE)), 0.001);
});

it("B follows from doping and widths as on p. 205, up to the recombination in the zone", () => {
  const given = { ...INITIAL.bipolar, UBE: 0.7 };
  const { emitter, base } = transistorOf(given, DEFAULTS);
  const { B, wB } = solved(given).values as Numbers;
  // The emitter is thinner than L_p: its width stands in the place of L_p.
  const intoEmitter =
    (emitter.D * wB * base.N) / (base.D * emitter.width * emitter.N);
  expectClose(1 / B, intoEmitter + wB ** 2 / (2 * base.L ** 2), 0.3);
});

it("B rises by a third from 25 °C to 100 °C, and stays that of p. 205 at 300 K (p. 218)", () => {
  const highest = (T: number, changed = {}) =>
    Math.max(
      ...Array.from({ length: 60 }, (_, i) => {
        const { B = 0 } = solved({ T, UBE: 0.4 + i / 125 }, changed).values;
        return B;
      }),
    );
  expectClose(highest(373.15) / highest(298.15), 445 / 330, 0.05);
  expectClose(highest(300, { dWB: 1e-4 }), highest(300), 1e-9);
});
