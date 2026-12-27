import type { Constants } from "~/lib/constants";

import type { MaterialAt } from "./material";

export interface Breakdown {
  UBR300: number;
  UBR: number;
  /** Temperature coefficient, 1/K */
  alpha: number;
  /** Else it is the Zener effect. */
  isAvalanche: boolean;
}

export const effectiveDoping = (NA: number, ND: number) =>
  (NA * ND) / (NA + ND);

/** The breakdown of a junction with this effective doping, at the temperature of `m` */
export function breakdown(
  { T, Wg }: Pick<MaterialAt, "T" | "Wg">,
  Neff: number,
  constants: Constants,
): Breakdown {
  const { UBR0, WgBR, expBRg, NBR, expBRN } = constants;
  const { UZener, alphaBR } = constants;
  const UBR300 = UBR0 * (Wg / WgBR) ** expBRg * (Neff / NBR) ** -expBRN;
  const alpha = Math.max(-alphaBR, alphaBR * (1 - UZener / UBR300));
  // A coefficient far too large must not turn the sign.
  const UBR = UBR300 * Math.max(0.01, 1 + alpha * (T - 300));
  return { UBR300, UBR, alpha, isAvalanche: UBR300 > UZener };
}

/** By how much the avalanche multiplies a current at the voltage U, of whatever sign; `most` from U_BR on */
export function multiplication(
  U: number,
  UBR: number,
  { expAval }: Constants,
  most = 1e6,
): number {
  const left = 1 - (Math.abs(U) / UBR) ** expAval;
  return left > 0 ? Math.min(1 / left, most) : most;
}
