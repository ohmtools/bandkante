// Gleichungen der Bauelemente einzeln, so wie das Skript sie schreibt; die Modelle in
// `src/lib/sims/` setzen sie zusammen, die Tests prüfen sie mit den Zahlen des Skripts.
import { cv, type Constants } from '@/lib/constants'
import { softplus } from '@/lib/physics/numeric'

// --- Diode (S. 120–166) -----------------------------------------------------------------------

/** Ideale Kennlinie I = I_s·(e^(U/U_T) − 1) */
export function idealDiode(Is: number, U: number, UT: number): number {
  return Is * Math.expm1(U / UT)
}

/** Sättigungsstromdichte eines Gebiets: q·D·n₀/L_eff */
export function saturationPart(q: number, D: number, minority0: number, Leff: number): number {
  return (q * D * minority0) / Leff
}

/** g_d = I/U_T */
export function diffConductance(I: number, UT: number): number {
  return I / UT
}

/** r_d = U_T/I */
export function diffResistance(I: number, UT: number): number {
  return UT / I
}

/** C_D = τ·g_d */
export function diffusionCapacitance(tau: number, gd: number): number {
  return tau * gd
}

/** g_d(ω) und C_D(ω) mit √(1 + jωτ) (S. 157) */
export function diffusionAtFrequency(gd: number, CD: number, tau: number, f: number) {
  const wt = 2 * Math.PI * f * tau
  // √(1 + j·wt) = a + j·b, dabei 2ab = wt: C_D·2b/wt = C_D/a (r − 1 wäre bei kleinem wt nur Rundung)
  const r = Math.hypot(1, wt)
  const a = Math.sqrt((r + 1) / 2)
  return { gd: gd * a, CD: CD / a }
}

/** 1/j_s·dj_s/dT = 3/T + W_g/(k·T²) (S. 133), W_g in eV */
export function saturationTempCoefficient(c: Constants, Wg: number, T: number): number {
  const kT2 = ((cv(c, 'k') / cv(c, 'q')) * T) * T
  return 3 / T + Wg / kT2
}

/** Rekombination und Generation in der RLZ: j = q·n_i·w/(2τ)·(e^(U/2U_T) − 1) (S. 138, 140) */
export function rlzCurrent(q: number, ni: number, w: number, tau: number, U: number, UT: number): number {
  return ((q * ni * w) / (2 * tau)) * Math.expm1(Math.min(700, U / (2 * UT)))
}

/** Tunnelstrom j_T = j_P·(U/U_P)·e^(1 − U/U_P) für U > 0 (S. 174) */
export function tunnelCurrent(c: Constants, Neff: number, U: number): { jT: number; jP: number } {
  const jP = cv(c, 'jP0') * Math.exp(-cv(c, 'kTunnel') * (Math.sqrt(cv(c, 'NTunnel') / Neff) - 1))
  const UP = cv(c, 'UP')
  return { jP, jT: U > 0 ? jP * (U / UP) * Math.exp(1 - U / UP) : 0 }
}

/** Schottky-Diode: j = A**·T²·e^(−Φ_B/U_T)·(e^(U/U_T) − 1) (S. 175–178) */
export function schottkySaturation(Astar: number, T: number, PhiB: number, UT: number): number {
  return Astar * T * T * Math.exp(-PhiB / UT)
}

// --- Bipolartransistor (S. 185–231) ---------------------------------------------------------

/** A_V = γ·α_T */
export function currentGain(gamma: number, alphaT: number): number {
  return gamma * alphaT
}

/** B = A_V/(1 − A_V) */
export function betaFromAlpha(A: number): number {
  return A / (1 - A)
}

/** α_T = 1/cosh(w_B/L_n) */
export function transportFactor(wB: number, Ln: number): number {
  return 1 / Math.cosh(Math.min(700, wB / Ln))
}

/** r_BE = U_T/I_B */
export function baseResistance(UT: number, IB: number): number {
  return UT / IB
}

/** Näherung für kurze Basis: 1/B = D_p·w_B·N_B/(D_n·L_p·N_E) + w_B²/(2·L_n²) */
export function betaShortBase(Dp: number, Dn: number, wB: number, Lp: number, Ln: number, NB: number, NE: number): number {
  return 1 / ((Dp * wB * NB) / (Dn * Lp * NE) + (wB * wB) / (2 * Ln * Ln))
}

// --- MOSFET (S. 263–321) --------------------------------------------------------------------

/** C′_ox = ε₀·ε_ox/d_ox (je Fläche) */
export function oxideCapacitance(c: Constants, dox: number): number {
  return (cv(c, 'eps0') * cv(c, 'epsr', 'SiO2')) / dox
}

/** Level 1 in starker Inversion (S. 270–282) */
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

/** Der stetige Ausdruck für alle Bereiche samt Unterschwelle */
export function drainCurrentSmooth(K: number, a: number, UDS: number, m: number, UT: number, lambda: number): number {
  const f1 = softF(a, m, UT)
  const f2 = softF(a - UDS, m, UT)
  return (K / 2) * (f1 * f1 - f2 * f2) * (1 + lambda * UDS)
}

/** Geschwindigkeit der Elektronen aus Strom, Dichte und Querschnitt: v = I/(q·n·A) */
export function carrierVelocity(q: number, I: number, n: number, A: number): number {
  return I / (q * n * A)
}
