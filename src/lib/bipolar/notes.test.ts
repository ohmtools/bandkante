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
