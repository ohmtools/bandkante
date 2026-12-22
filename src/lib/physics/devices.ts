import { cv, type Constants } from '@/lib/constants'
import { softplus } from '@/lib/physics/numeric'

/** I = I_s·(e^(U/U_T) − 1) (p. 120–166) */
export function idealDiode(Is: number, U: number, UT: number): number {
  return Is * Math.expm1(U / UT)
}

/** q·D·n₀/L_eff, A/cm² */
export function saturationPart(q: number, D: number, minority0: number, Leff: number): number {
  return (q * D * minority0) / Leff
}

export function diffConductance(I: number, UT: number): number {
  return I / UT
}

export function diffResistance(I: number, UT: number): number {
  return UT / I
}

export function diffusionCapacitance(tau: number, gd: number): number {
  return tau * gd
}

export function diffusionAtFrequency(gd: number, CD: number, tau: number, f: number) {
  const wt = 2 * Math.PI * f * tau
  // √(1 + j·wt) = a + j·b with 2ab = wt, so C_D·2b/wt = C_D/a; b from r − 1 would be mere rounding at small wt
  const r = Math.hypot(1, wt)
  const a = Math.sqrt((r + 1) / 2)
  return { gd: gd * a, CD: CD / a }
}

/** 1/j_s·dj_s/dT = 3/T + W_g/(k·T²) (p. 133), W_g in eV */
export function saturationTempCoefficient(c: Constants, Wg: number, T: number): number {
  const kT2 = ((cv(c, 'k') / cv(c, 'q')) * T) * T
  return 3 / T + Wg / kT2
}

/** j = q·n_i·w/(2τ)·(e^(U/2U_T) − 1) (p. 138, 140) */
export function rlzCurrent(q: number, ni: number, w: number, tau: number, U: number, UT: number): number {
  return ((q * ni * w) / (2 * tau)) * Math.expm1(Math.min(700, U / (2 * UT)))
}

/** j_T = j_P·(U/U_P)·e^(1 − U/U_P) for U > 0 (p. 174) */
export function tunnelCurrent(c: Constants, Neff: number, U: number): { jT: number; jP: number } {
  const jP = cv(c, 'jP0') * Math.exp(-cv(c, 'kTunnel') * (Math.sqrt(cv(c, 'NTunnel') / Neff) - 1))
  const UP = cv(c, 'UP')
  return { jP, jT: U > 0 ? jP * (U / UP) * Math.exp(1 - U / UP) : 0 }
}

/** A**·T²·e^(−Φ_B/U_T) (p. 175–178) */
export function schottkySaturation(Astar: number, T: number, PhiB: number, UT: number): number {
  return Astar * T * T * Math.exp(-PhiB / UT)
}

/** A_V = γ·α_T (p. 192) */
export function currentGain(gamma: number, alphaT: number): number {
  return gamma * alphaT
}

/** B = A_V/(1 − A_V) (p. 198) */
export function betaFromAlpha(A: number): number {
  return A / (1 - A)
}

/** α_T = 1/cosh(w_B/L_n) (p. 191) */
export function transportFactor(wB: number, Ln: number): number {
  return 1 / Math.cosh(Math.min(700, wB / Ln))
}

/** r_BE = U_T/I_B (p. 216) */
export function baseResistance(UT: number, IB: number): number {
  return UT / IB
}

/** 1/B = D_p·w_B·N_B/(D_n·L_p·N_E) + w_B²/(2·L_n²) (p. 205) */
export function betaShortBase(Dp: number, Dn: number, wB: number, Lp: number, Ln: number, NB: number, NE: number): number {
  return 1 / ((Dp * wB * NB) / (Dn * Lp * NE) + (wB * wB) / (2 * Ln * Ln))
}

/** per area (p. 264) */
export function oxideCapacitance(c: Constants, dox: number): number {
  return (cv(c, 'eps0') * cv(c, 'epsr', 'SiO2')) / dox
}

/** Strong inversion only (p. 270–282) */
export function level1(K: number, UGS: number, Uth: number, UDS: number, lambda: number): number {
  const a = UGS - Uth
  if (a <= 0) return 0
  const f = 1 + lambda * UDS
  if (UDS < a) return K * (a * UDS - (UDS * UDS) / 2) * f
  return (K / 2) * a * a * f
}

/** F(u) = 2·m·U_T·ln(1 + e^(u/(2·m·U_T))) */
export function softF(u: number, m: number, UT: number): number {
  const s = 2 * m * UT
  return s * softplus(u / s)
}

/** One continuous expression for all regions, subthreshold included */
export function drainCurrentSmooth(K: number, a: number, UDS: number, m: number, UT: number, lambda: number): number {
  const f1 = softF(a, m, UT)
  const f2 = softF(a - UDS, m, UT)
  return (K / 2) * (f1 * f1 - f2 * f2) * (1 + lambda * UDS)
}

/** v = I/(q·n·A) (p. 75) */
export function carrierVelocity(q: number, I: number, n: number, A: number): number {
  return I / (q * n * A)
}
