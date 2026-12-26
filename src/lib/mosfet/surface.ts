import { root } from "~/lib/physics";

import type { Surface } from "./state";

/** What decides how the gate bends the bands: U_T and the body factor γ */
export interface Substrate {
  UT: number;
  gamma: number;
}

/** Beyond it the exponentials would overflow; no solution lies there. */
const MOST = 600;
const exp = (exponent: number) => Math.exp(Math.min(exponent, MOST));
const expm1 = (exponent: number) => Math.expm1(Math.min(exponent, MOST));

/**
 * H/U_T at z = ψ/U_T. From z = phi/U_T = (2φ_b + U_CB)/U_T on electrons outnumber the holes of the
 * substrate; ∞ leaves them out.
 */
const field = (z: number, phi: number) =>
  Math.max(0, z + expm1(-z)) +
  (z > 0
    ? exp(z - phi) * Math.max(0, -expm1(-z) - z * exp(-z))
    : exp(-phi) * Math.max(0, expm1(z) - z));

const slopeOfField = (z: number, phi: number) =>
  -expm1(-z) - (z > 0 ? exp(z - phi) * expm1(-z) : -exp(-phi) * expm1(z));

/** The voltage above flat band between gate and substrate that bends the bands by ψ */
export const voltageFor = (
  psi: number,
  phi: number,
  { UT, gamma }: Substrate,
) => psi + Math.sign(psi) * gamma * Math.sqrt(UT * field(psi / UT, phi / UT));

/** ψ_s for a voltage above flat band; the oxide takes the rest. */
export const bendingBy = (voltage: number, phi: number, substrate: Substrate) =>
  root(
    (psi) => voltageFor(psi, phi, substrate) - voltage,
    Math.min(voltage, 0),
    Math.max(voltage, 0),
    1e-10,
  );

/** Of oxide and substrate in series at low frequency, in units of the oxide's */
export function seriesCapacitance(
  psi: number,
  phi: number,
  { UT, gamma }: Substrate,
): number {
  const z = psi / UT;
  const isFlat = Math.abs(z) < 1e-6;
  const share = isFlat
    ? Math.sqrt((1 + exp(-phi / UT)) / 2)
    : Math.abs(slopeOfField(z, phi / UT)) / (2 * Math.sqrt(field(z, phi / UT)));
  const ofSubstrate = (gamma * share) / Math.sqrt(UT);
  return ofSubstrate / (1 + ofSubstrate);
}

/** The state of the surface; phi = 2φ_b + U_CB */
export function surfaceAt(
  psi: number,
  phi: number,
  phib: number,
  UT: number,
): Surface {
  if (psi < -UT) return "accumulation";
  if (psi <= UT) return "flatband";
  if (psi < phi - phib) return "depletion";
  if (psi < phi - UT) return "weak";
  return psi <= phi + UT ? "threshold" : "strong";
}
