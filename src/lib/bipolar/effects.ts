import type { Limit } from "~/lib/device";
import { breakdown, effectiveDoping } from "~/lib/physics";
import { rangeOf } from "~/lib/scales";

import type { OperatingPoint } from "./operate";
import type { BipolarCase, BipolarState } from "./state";
import type { Transistor } from "./transistor";

/** The first that applies; U_BC at the terminals decides, but the avalanche feels the junction. */
export function caseOf(
  { constants: { thEqBip }, UBR }: Transistor,
  { UBE, UCE, UjBE, isPunched }: OperatingPoint,
): BipolarCase {
  const UBC = UBE - UCE;
  if (isPunched) return "punch";
  if (UCE - UjBE > UBR) return "avalanche";
  if (Math.max(Math.abs(UBE), Math.abs(UBC)) <= thEqBip) return "equilibrium";
  if (UBE > 0) return UBC < 0 ? "active" : "saturation";
  return UBC > 0 ? "inverse" : "cutoff";
}

type Parts = Pick<OperatingPoint, "jpE" | "jRLZ" | "jnE" | "jnC">;

/** The base current that the emitter causes, without avalanche and leakage of the collector */
export const baseCurrent = ({ jpE, jRLZ, jnE, jnC }: Parts) =>
  jpE + jRLZ + jnE - jnC;

export function hints(state: BipolarState): readonly string[] {
  const { settings, constants, case: shown, values, jInjected } = state;
  const { NE, NB, NC, T, type } = settings;
  const { wB = 0, Ln = 0, nEdge = 0 } = values;
  const { jnE = 0, jnC = 0, jpE = 0, jRLZ = 0 } = values;
  const isActive = shown === "active";
  const isForward = isActive || shown === "saturation";
  const jBase = baseCurrent({ jpE, jRLZ, jnE, jnC });
  const isLow = jRLZ > constants.thBLow * jBase;

  const all: [hint: string, holds: boolean][] = [
    ["lowCurrent", isActive && isLow],
    ["highCurrent", isActive && !isLow && nEdge > constants.thStrong * NB],
    ["earlyStrong", isActive && NB <= NC],
    ["shortBase", isForward && wB < constants.thShortBase * Ln],
    ["longBase", isForward && wB > constants.thLongBase * Ln],
    // A short emitter and strong injection lower the same share, whatever the doping is.
    [
      "emitterDoping",
      isForward &&
        NE < constants.thAsym * NB &&
        jInjected < constants.thGamma * (jInjected + jpE),
    ],
    ["earlyWeak", isActive && NB > NC],
    [
      "baseLifetime",
      isActive && 1 - 1 / Math.cosh(wB / Ln) > constants.thBaseLoss,
    ],
    ["temperature", Math.abs(T - 300) > constants.thTempDev],
    ["profileEnds", isForward || shown === "cutoff" || shown === "inverse"],
    ["pnp", type === "pnp"],
  ];
  return all.filter(([, holds]) => holds).map(([hint]) => hint);
}

/** They hold for whole ranges of settings and say little about this one. */
const GENERAL = ["shortBase", "longBase", "earlyWeak", "profileEnds"];

export function hintsOnCard(state: BipolarState): readonly string[] {
  const all = hints(state);
  const isGeneral = (hint: string) => GENERAL.includes(hint);
  return [
    ...all.filter((hint) => !isGeneral(hint)),
    ...all.filter(isGeneral),
  ].slice(0, 2);
}

export function limits(state: BipolarState): readonly Limit[] {
  const { settings, constants, values } = state;
  const { NE, NB, NC, T, UBE, UCE } = settings;
  const currents = [values.jE, values.jB, values.jC] as number[];
  if (!currents.every(Number.isFinite)) return ["solver"];

  const breakdownOf = (NA: number, ND: number) =>
    breakdown({ T, Wg: constants.Wg_Si }, effectiveDoping(NA, ND), constants);
  const { min, max } = rangeOf("bipolar", "UCE", settings, constants);
  const all: [limit: Limit, holds: boolean][] = [
    ["current", currents.some((j) => Math.abs(j) > constants.jMax)],
    ["punch", state.case === "punch"],
    ["doping", NE < NB],
    ["zener", breakdownOf(NB, NC).avalanche === 0],
    ["breakdown", UBE < 0 && -UBE > breakdownOf(NB, NE).UBR],
    ["range", UCE < min - 1e-9 || UCE > max + 1e-9],
  ];
  return all.filter(([, holds]) => holds).map(([limit]) => limit);
}
