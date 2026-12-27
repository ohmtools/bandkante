import { describe, expect, it, test } from "vitest";

import { DEFAULTS } from "~/lib/constants";
import {
  builtInVoltage,
  diffusionLength,
  dopedRegion,
  injection,
  materialAt,
  zoneBetween,
} from "~/lib/physics";

import { expectClose, reference } from "../../../test/reference";
import { junctionAt, pointAt } from "./model";
import { rootFrom } from "./steady";
import { constantsOf, type Given, settingsOf, solved } from "./testing";

type Numbers = Record<string, number>;

const { eps0 } = DEFAULTS;
const Si = materialAt("Si", 300, DEFAULTS);

const EQUATIONS: Record<string, (given: Numbers) => Numbers> = {
  "I_s = A q D_p p_n0/L_p, D_p = U_T mu_p, L_p = sqrt(D_p tau_p), p_n0 = n_i^2/N_D (Si, 300 K)":
    ({ mup, taup, ND, A }) => {
      const D = Si.UT * mup;
      const L = diffusionLength(D, taup);
      const { minority } = dopedRegion("n", ND, 1, 1, Si, DEFAULTS);
      return { Is: (A * Si.q * D * minority) / L };
    },
  "I = I_s (e^(U/U_T) - 1) (300 K)": ({ Is, U }) => ({
    I: Is * injection(U, Si.UT),
  }),
  "g_d = I/U_T (300 K)": ({ I }) => ({ gd: I / Si.UT }),
  "C_D = tau g_d": ({ tau, gd }) => ({ CD: tau * gd }),
  "r_d = U_T/I": ({ UT, I }) => ({ rd: UT / I }),
  "1/j_s dj_s/dT = 3/T + W_g/(k T^2), in 1/K (the notes write 0.16)": ({
    T,
  }) => {
    const lnOfSquare = (T: number) => 2 * materialAt("Si", T, DEFAULTS).lnNi;
    return { rate: (lnOfSquare(T + 0.01) - lnOfSquare(T - 0.01)) / 0.02 };
  },
  "U_D = U_T ln(N_A N_D/n_i^2) (Si, 300 K)": ({ NA, ND }) => ({
    UD: builtInVoltage(Si, NA, ND),
  }),
  "w = sqrt(2 eps (U_D - U)/q (1/N_A + 1/N_D)) (Si, 300 K)": ({
    epsr,
    NA,
    ND,
    U,
  }) => {
    const eps = epsr * eps0;
    const barrier = builtInVoltage(Si, NA, ND) - U;
    const sideOf = (N: number) => ({ N, room: Infinity });
    return {
      w: zoneBetween({ eps, q: Si.q }, barrier, sideOf(NA), sideOf(ND)).w,
    };
  },
  "C_s = eps A/w": ({ epsr, w, A }) => ({ Cs: (epsr * eps0 * A) / w }),
};

describe("numbers of the lecture notes", () => {
  const cases = reference<Numbers, Numbers>("junction-notes").cases.filter(
    ({ name }) => name in EQUATIONS,
  );

  it("has all equations", () =>
    expect(new Set(cases.map(({ name }) => name))).toEqual(
      new Set(Object.keys(EQUATIONS)),
    ));

  it.each(cases)("$name (p. $page)", ({ name, given, expected, tolerance }) =>
    expectClose(EQUATIONS[name](given), expected, tolerance!),
  );
});

describe("the voltage at which light and diode cancel", () => {
  const { cases } = reference<Given, { Uoc?: number }>("junction");

  test.each(cases.filter(({ expected }) => expected.Uoc !== undefined))(
    "$name",
    ({ given, expected, tolerance }) => {
      const settings = settingsOf(given);
      const at = junctionAt(settings, constantsOf(given), settings.T);
      const Uoc = rootFrom((U) => pointAt(at, U).j, 0, 0.01);
      expectClose(Uoc, expected.Uoc, tolerance!);
      const open = solved({ ...given, U: Uoc }).values;
      expect(Math.abs(open.j!)).toBeLessThan(1e-9 * Math.abs(open.jph!));
    },
  );
});
