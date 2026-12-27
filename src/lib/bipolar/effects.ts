import type { Limit } from "~/lib/device";
import { holding, onCard } from "~/lib/hints";
import { breakdown, effectiveDoping } from "~/lib/physics";
import { scaleOf } from "~/lib/scales";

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

/** Around its maximum B hardly changes, and nobody sees it fall. */
const CLEAR_LOSS = 0.05;

export function hints(state: BipolarState) {
  const { settings, constants, case: shown, values, jInjected } = state;
  const { NE, NB, NC, T, type } = settings;
  const { wB, Ln, nEdge, jnE, jnC, jpE, jRLZ } = values;
  const isActive = shown === "active";
  const isForward = isActive || shown === "saturation";
  const jBase = jpE + jRLZ + jnE - jnC;
  const isLow = jRLZ > constants.thBLow * jBase;
  // n' grows more slowly than e^(U/U_T) by this share, p' in the emitter does not: so γ sinks (p. 218).
  const slowed = nEdge / (NB + 2 * nEdge);

  return holding({
    lowCurrent: isActive && isLow,
    // B falls as the current grows where the next base current brings less than all before it (p. 218).
    highCurrent:
      isActive &&
      !isLow &&
      state.beta0 < (1 - CLEAR_LOSS) * (values.B ?? 0) &&
      slowed > CLEAR_LOSS,
    earlyStrong: isActive && NB <= NC,
    shortBase: isForward && wB < constants.thShortBase * Ln,
    longBase: isForward && wB > constants.thLongBase * Ln,
    // A short emitter and strong injection lower the same share, whatever the doping is.
    emitterDoping:
      isForward &&
      NE < constants.thAsym * NB &&
      jInjected < constants.thGamma * (jInjected + jpE),
    earlyWeak: isActive && NB > NC && !state.isCollectorFull,
    baseLifetime: isActive && 1 - 1 / Math.cosh(wB / Ln) > constants.thBaseLoss,
    temperature: Math.abs(T - 300) > constants.thTempDev,
    profileEnds: isForward || shown === "cutoff" || shown === "inverse",
    pnp: type === "pnp",
  });
}

export const hintsOnCard = (state: BipolarState) =>
  onCard(hints(state), ["shortBase", "longBase", "earlyWeak", "profileEnds"]);

export function limits(state: BipolarState): readonly Limit[] {
  const { settings, constants, values } = state;
  const { NE, NB, NC, T, UBE, UCE } = settings;
  const currents = [values.jE, values.jB, values.jC];
  if (!currents.every(Number.isFinite)) return ["solver"];

  const breakdownOf = (NA: number, ND: number) =>
    breakdown({ T, Wg: constants.Wg_Si }, effectiveDoping(NA, ND), constants);
  const { min, max } = scaleOf("bipolar", "UCE", settings, constants);
  return holding({
    current: currents.some((j) => Math.abs(j) > constants.jMax),
    punch: state.case === "punch",
    doping: NE < NB,
    zener: !breakdownOf(NB, NC).isAvalanche,
    breakdown: UBE < 0 && -UBE > breakdownOf(NB, NE).UBR,
    range: UCE < min - 1e-9 || UCE > max + 1e-9,
  });
}
