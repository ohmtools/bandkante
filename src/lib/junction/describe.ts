import type { Values } from "~/lib/device";
import { exponentAt, wavelength } from "~/lib/physics";

import { caseOf, givesLight } from "./cases";
import type { Point } from "./model";
import {
  blocksOf,
  type Minorities,
  profileOf,
  regionsOf,
  steadyMinorities,
} from "./profile";
import type { JunctionState } from "./state";
import { type Operation } from "./steady";

/** How strongly the recombination shows: none at 1 µA/cm², all of it six decades above */
function glowOf(U: number, thEq: number, { p, n, jRLZ }: Point) {
  const j = (p?.j ?? 0) + n.j + jRLZ;
  return U > thEq && j > 1e-6 ? Math.min(1, Math.log10(j / 1e-6) / 6) : 0;
}

/** Below it the wavelength is not named. */
const LEAST_GLOW = 0.05;

function colourOf(length: number): JunctionState["colour"] {
  if (length >= 760e-7) return "infrared";
  return length <= 400e-7 ? "ultraviolet" : "visible";
}

/** What the injected minorities do for a small signal: dp′/dU in all, and the time that it takes */
function diffusionOf({ junction, point }: Operation) {
  const { material, p, n } = junction;
  // dp′/dU = p·n/((M₀ + m₀ + 2p′)·U_T): with n_i² apart nothing is lost to rounding, however deep in reverse.
  const pn = Math.exp(2 * material.lnNi + exponentAt(material, point.Uj));
  const parts = [p && point.p && { ...p, ...point.p }, { ...n, ...point.n }]
    .filter((part) => part !== null)
    .map(({ D, L, tau, LEff, diffusing, majority, minority, excess }) => ({
      weight: D / (LEff * (majority + minority + 2 * excess)),
      tau: tau * Math.tanh(diffusing / L) * Math.tanh(diffusing / (2 * L)),
    }));
  const charge = parts.reduce((sum, { weight, tau }) => sum + weight * tau, 0);
  return {
    CD: ((material.q * pn) / material.UT) * charge,
    tau: charge / parts.reduce((sum, { weight }) => sum + weight, 0),
  };
}

export function valuesOf({ junction, point, gd }: Operation, CD: number) {
  const { settings, constants, material, p, n } = junction;
  const { zone } = point;
  const { UT } = material;
  return {
    Tj: material.T,
    UT,
    kT: UT,
    NLT: material.NLT,
    NVT: material.NVT,
    ni: material.ni,
    Uj: point.Uj,
    UD: junction.UD,
    barrier: zone.barrier,
    UBR: junction.breakdown.UBR,
    w: zone.w,
    wp: zone.wa,
    wn: zone.wb,
    Emax: zone.Emax,
    j: point.j,
    jpS: point.n.j,
    jRLZ: point.jRLZ,
    jBR: point.jBR,
    jT: point.jT,
    jph: point.jph,
    nn0: n.majority,
    Dp: n.D,
    Lp: n.L,
    LpEff: point.n.LEff,
    pEdge: point.n.excess,
    ...(p &&
      point.p && {
        pp0: p.majority,
        Dn: p.D,
        Ln: p.L,
        LnEff: point.p.LEff,
        nEdge: point.p.excess,
      }),
    Cs: material.eps / zone.w,
    // In reverse nothing is stored that could flow off.
    CD: settings.U < 0 ? 0 : CD,
    gd,
    rd: 1 / gd,
    lambda: wavelength(material.Wg, constants),
  } satisfies Values;
}

/** The whole state of a junction in its circuit. `minorities`: those on their way during a process */
export function describe(
  operation: Operation,
  minorities?: Minorities,
  isStoring = false,
): JunctionState {
  const { junction, point, R } = operation;
  const { settings, constants, weaker, lit } = junction;
  const { U, metal } = settings;
  const { CD, tau } = diffusionOf(operation);
  const values = valuesOf(operation, CD);
  const glow = glowOf(U, constants.thEq, point);
  const isNamed = glow >= LEAST_GLOW && !metal && givesLight(settings);
  return {
    simulation: "junction",
    settings,
    constants,
    case: caseOf(operation),
    tau: metal ? 0 : weaker.tau,
    values,
    jn: point.p?.j ?? 0,
    jTh: point.jTh,
    R,
    tauD: tau,
    isAtContact: point.zone.isAtContact,
    glow,
    colour: isNamed ? colourOf(values.lambda) : null,
    light: lit,
    isStoring,
    regions: regionsOf(junction, point),
    blocks: blocksOf(junction, point),
    profile: profileOf(
      junction,
      point,
      minorities ?? steadyMinorities(junction, point),
    ),
  };
}
