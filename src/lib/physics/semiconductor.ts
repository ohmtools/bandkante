// Units: cm, s, V, A, eV, K, cm⁻³.
import { cv, type Constants, type Material } from '@/lib/constants'
import { bisect, logAdd } from '@/lib/physics/numeric'

export type Carrier = 'n' | 'p'

/** k·T/q in V, which is also k·T in eV */
export function thermalVoltage(c: Constants, T: number): number {
  return (cv(c, 'k') * T) / cv(c, 'q')
}

export type MaterialState = {
  material: Material
  T: number
  UT: number
  Wg: number
  epsr: number
  NL: number
  NV: number
  /** finite even where n_i itself falls below the smallest number */
  lnNi: number
  ni: number
}

/** p. 34–44 */
export function materialAt(c: Constants, material: Material, T: number): MaterialState {
  const UT = thermalVoltage(c, T)
  const Wg = cv(c, 'Wg', material)
  // no value in the script; AlN is only ever a bar without a depletion zone
  const epsr = material === 'AlN' ? NaN : cv(c, 'epsr', material)
  if (material === 'SiO2') {
    return { material, T, UT, Wg, epsr, NL: 0, NV: 0, lnNi: -Infinity, ni: 0 }
  }
  const f = cv(c, 'match', material)
  const t32 = (T / 300) ** 1.5
  const NL = cv(c, 'NL', material) * f * t32
  const NV = cv(c, 'NV', material) * f * t32
  const lnNi = 0.5 * (Math.log(NL) + Math.log(NV)) - Wg / (2 * UT)
  return { material, T, UT, Wg, epsr, NL, NV, lnNi, ni: Math.exp(lnNi) }
}

/** Densities in equilibrium with n·p = n_i², every impurity ionised */
export function fullIonization(ni: number, ND: number, NA: number): { n: number; p: number } {
  const half = (ND - NA) / 2
  const root = Math.sqrt(half * half + ni * ni)
  if (half >= 0) {
    const n = half + root
    return { n, p: n > 0 ? (ni * ni) / n : 0 }
  }
  const p = -half + root
  return { n: p > 0 ? (ni * ni) / p : 0, p }
}

export type Neutral = {
  /** W_F − W_V in eV */
  eta: number
  n: number
  p: number
  lnN: number
  lnP: number
  NDp: number
  NAm: number
  /** eV from the band edge, narrowed by the doping */
  dWD: number
  dWA: number
}

export function levelDepth(c: Constants, base: 'dWD' | 'dWA', material: Material, N: number): number {
  const d = cv(c, base, material)
  const Nion = cv(c, 'Nion')
  if (N >= Nion) return 0
  return d * (1 - Math.cbrt(N / Nion))
}

/** Fermi level from n + N_A⁻ = p + N_D⁺ (p. 49–53) */
export function neutrality(c: Constants, m: MaterialState, ND: number, NA: number): Neutral {
  if (m.material === 'SiO2') {
    return { eta: m.Wg / 2, n: 0, p: 0, lnN: -Infinity, lnP: -Infinity, NDp: 0, NAm: 0, dWD: 0, dWA: 0 }
  }
  const kT = m.UT
  const dWD = levelDepth(c, 'dWD', m.material, ND)
  const dWA = levelDepth(c, 'dWA', m.material, NA)
  // The bound state fades with its depth: g shrinks along, to 0 at N_ion. Otherwise g·n/N_L would remain just below,
  // and n would jump there (fivefold in GaAs)
  const gD = (cv(c, 'gD') * dWD) / cv(c, 'dWD', m.material)
  const gA = (cv(c, 'gA') * dWA) / cv(c, 'dWA', m.material)
  const lnNL = Math.log(m.NL)
  const lnNV = Math.log(m.NV)
  const lnND = ND > 0 ? Math.log(ND) : -Infinity
  const lnNA = NA > 0 ? Math.log(NA) : -Infinity
  // N_D⁺ = N_D/(1 + g·e^((W_F − W_D)/kT)) with W_D − W_V = W_g − ΔW_D
  const yD = (eta: number) => Math.log(gD) + (eta - (m.Wg - dWD)) / kT
  const yA = (eta: number) => Math.log(gA) + (dWA - eta) / kT
  const lnNDp = (eta: number) => (dWD === 0 ? lnND : lnND - logAdd(0, yD(eta)))
  const lnNAm = (eta: number) => (dWA === 0 ? lnNA : lnNA - logAdd(0, yA(eta)))
  const lnn = (eta: number) => lnNL - (m.Wg - eta) / kT
  const lnp = (eta: number) => lnNV - eta / kT
  let g = (eta: number) => logAdd(lnp(eta), lnNDp(eta)) - logAdd(lnn(eta), lnNAm(eta))
  if (ND > 0 && Math.abs(ND - NA) <= 1e-6 * (ND + NA)) {
    // N_D ≈ N_A: n and p vanish beside the ions, g would be exactly 0 over a wide range. The same with the neutral
    // impurities N⁰ = N − N^±: p + N_A⁰ + (N_D − N_A) = n + N_D⁰. Only here: in freeze-out N⁰ would cancel against N
    const lnND0 = (eta: number) => (dWD === 0 ? -Infinity : lnND + yD(eta) - logAdd(0, yD(eta)))
    const lnNA0 = (eta: number) => (dWA === 0 ? -Infinity : lnNA + yA(eta) - logAdd(0, yA(eta)))
    const dD = Math.log(Math.max(ND - NA, 0))
    const dA = Math.log(Math.max(NA - ND, 0))
    g = (eta) => logAdd(logAdd(lnp(eta), lnNA0(eta)), dD) - logAdd(logAdd(lnn(eta), lnND0(eta)), dA)
  }
  const span = 40 * kT
  const eta = bisect(g, -span, m.Wg + span, 1e-12)
  const ln = lnn(eta)
  const lp = lnp(eta)
  return {
    eta,
    n: Math.exp(ln),
    p: Math.exp(lp),
    lnN: ln,
    lnP: lp,
    NDp: ND > 0 ? Math.exp(lnNDp(eta)) : 0,
    NAm: NA > 0 ? Math.exp(lnNAm(eta)) : 0,
    dWD,
    dWA,
  }
}

/** p. 60–66; N = N_D + N_A */
export function mobility(c: Constants, material: Material, carrier: Carrier, N: number, T: number): number {
  if (material === 'SiO2') return 0
  const s = carrier === 'n' ? 'N' : 'P'
  const max = cv(c, `muMax${s}`, material)
  const min = cv(c, `muMin${s}`, material)
  const ref = cv(c, `Nref${s}`, material)
  const a = cv(c, `a${s}`, material)
  const mu300 = min + (max - min) / (1 + (N / ref) ** a)
  const t = T / 300
  // μ_min above μ_max (changed constants): no impurity scattering instead of a negative μ
  const impurity = Math.max(0, 1 / mu300 - 1 / max)
  const inv = (1 / max) * t ** cv(c, 'expLattice') + impurity * t ** -cv(c, 'expImpurity')
  return 1 / inv
}

export function mobility300(c: Constants, material: Material, carrier: Carrier, N: number): number {
  return mobility(c, material, carrier, N, 300)
}

/** With saturation (p. 72) */
export function driftVelocity(c: Constants, material: Material, carrier: Carrier, mu: number, E: number): number {
  if (material === 'SiO2') return 0
  const vsat = cv(c, 'vsat', material)
  const b = cv(c, carrier === 'n' ? 'bN' : 'bP')
  const v = mu * Math.abs(E)
  return (Math.sign(E) * v) / (1 + (v / vsat) ** b) ** (1 / b)
}

/** τ₀/(1 + N/N_τ), a model value (p. 84–92) */
export function lifetime(c: Constants, tau0: number, N: number): number {
  return tau0 / (1 + N / cv(c, 'Ntau'))
}

/** Einstein relation (p. 79) */
export function diffusionConstant(UT: number, mu: number): number {
  return UT * mu
}

export function diffusionLength(D: number, tau: number): number {
  return Math.sqrt(D * tau)
}

/** U_T·ln(p_p0·n_n0/n_i²) with the majorities of full ionisation (p. 117); `lnNi`, since n_i itself can fall below the
 * smallest number */
export function builtIn(UT: number, NA: number, ND: number, ni: number, lnNi = Math.log(ni)): number {
  const pp = fullIonization(ni, 0, NA).p
  const nn = fullIonization(ni, ND, 0).n
  return UT * (Math.log(pp) + Math.log(nn) - 2 * lnNi)
}

/** U_T·ln(N_A·N_D/n_i²) as in the script, for its check values */
export function builtInSimple(UT: number, NA: number, ND: number, ni: number): number {
  return UT * Math.log((NA * ND) / (ni * ni))
}

/** p. 105–122; the barrier U_D − U is at least 1 mV. NA = 0: Schottky, only the side with ND */
export function depletionWidth(c: Constants, epsr: number, UD: number, U: number, NA: number, ND: number): number {
  const barrier = Math.max(UD - U, 1e-3)
  const inv = (NA > 0 ? 1 / NA : 0) + (ND > 0 ? 1 / ND : 0)
  return Math.sqrt(((2 * cv(c, 'eps0') * epsr) / cv(c, 'q')) * barrier * inv)
}

/** Junction between side a (doping Na, room Wa up to the contact) and side b. A side that reaches its contact ends
 * there: a uniform field (Ea0, Eb0) carries the rest of the voltage, held by a surface charge. Na = 0: Schottky. */
export type Depletion = { w: number; wa: number; wb: number; Ea0: number; Eb0: number; Emax: number; reach: boolean }

export function depletion(c: Constants, epsr: number, UD: number, U: number, Na: number, Nb: number, Wa = Infinity, Wb = Infinity): Depletion {
  const q = cv(c, 'q')
  const eps = cv(c, 'eps0') * epsr
  const b = Math.max(UD - U, 1e-3)
  const k = (2 * eps) / q
  if (!(Na > 0)) {
    const w0 = Math.sqrt((k * b) / Nb)
    if (w0 <= Wb) return { w: w0, wa: 0, wb: w0, Ea0: 0, Eb0: 0, Emax: (q * Nb * w0) / eps, reach: false }
    const Eb0 = b / Wb - (q * Nb * Wb) / (2 * eps)
    return { w: Wb, wa: 0, wb: Wb, Ea0: 0, Eb0, Emax: Eb0 + (q * Nb * Wb) / eps, reach: true }
  }
  const w0 = Math.sqrt(k * b * (1 / Na + 1 / Nb))
  const wa0 = (w0 * Nb) / (Na + Nb)
  const wb0 = (w0 * Na) / (Na + Nb)
  if (wa0 <= Wa && wb0 <= Wb) return { w: w0, wa: wa0, wb: wb0, Ea0: 0, Eb0: 0, Emax: (q * Nb * wb0) / eps, reach: false }
  // one side at its contact: U_D − U = q/ε·(N·w²/2 + N·w·W − N′·W²/2) gives the other width w
  if (wb0 > Wb) {
    const wa = -Wb + Math.sqrt(Wb * Wb + (Nb * Wb * Wb + k * b) / Na)
    if (wa <= Wa) {
      const Emax = (q * Na * wa) / eps
      return { w: wa + Wb, wa, wb: Wb, Ea0: 0, Eb0: Emax - (q * Nb * Wb) / eps, Emax, reach: true }
    }
  } else {
    const wb = -Wa + Math.sqrt(Wa * Wa + (Na * Wa * Wa + k * b) / Nb)
    if (wb <= Wb) {
      const Emax = (q * Nb * wb) / eps
      return { w: Wa + wb, wa: Wa, wb, Ea0: Emax - (q * Na * Wa) / eps, Eb0: 0, Emax, reach: true }
    }
  }
  const Emax = (b + (q * (Na * Wa * Wa + Nb * Wb * Wb)) / (2 * eps)) / (Wa + Wb)
  return { w: Wa + Wb, wa: Wa, wb: Wb, Ea0: Emax - (q * Na * Wa) / eps, Eb0: Emax - (q * Nb * Wb) / eps, Emax, reach: true }
}

/** per area */
export function junctionCapacitance(c: Constants, epsr: number, w: number): number {
  return (cv(c, 'eps0') * epsr) / w
}

export type Breakdown = {
  /** at 300 K and at T, V, absolute */
  U300: number
  U: number
  /** temperature coefficient in 1/K */
  alpha: number
  /** 0: pure Zener effect, 1: pure avalanche */
  avalanche: number
}

/** After Sze */
export function breakdown(c: Constants, Wg: number, NA: number, ND: number, T: number): Breakdown {
  const Neff = (NA * ND) / (NA + ND)
  const U300 =
    cv(c, 'UBR0') * (Wg / cv(c, 'WgBR')) ** cv(c, 'expBRg') * (Neff / cv(c, 'NBR')) ** -cv(c, 'expBRN')
  const a0 = cv(c, 'alphaBR')
  const alpha = Math.max(-a0, a0 * (1 - cv(c, 'UalphaBR') / U300))
  const U = U300 * (1 + alpha * (T - 300))
  const z = cv(c, 'UZener')
  const l = cv(c, 'UAval')
  const avalanche = U300 <= z ? 0 : U300 >= l ? 1 : (U300 - z) / (l - z)
  return { U300, U, alpha, avalanche }
}

/** 1/(1 − (|U|/U_BR)^x_M) */
export function multiplication(c: Constants, U: number, UBR: number, cap = 1e6): number {
  const x = Math.abs(U) / UBR
  if (x <= 0) return 1
  const d = 1 - x ** cv(c, 'expAval')
  return d <= 1 / cap ? cap : 1 / d
}

/** Excess in a region of any length (p. 95–96, 125, 189): c1 at x = 0, c2 at x = w */
export function sinhProfile(c1: number, c2: number, w: number, L: number, x: number): number {
  x = Math.min(Math.max(x, 0), w)
  const r = w / L
  if (r > 20) return c1 * Math.exp(-x / L) + c2 * Math.exp(-(w - x) / L)
  if (r < 1e-6) return c1 + ((c2 - c1) * x) / w
  return (c1 * Math.sinh((w - x) / L) + c2 * Math.sinh(x / L)) / Math.sinh(r)
}

/** −dc/dx at x = 0: the flux towards +x over D */
export function sinhOutflowStart(c1: number, c2: number, w: number, L: number): number {
  const r = w / L
  if (r > 20) return c1 / L
  if (r < 1e-6) return (c1 - c2) / w
  return (c1 / Math.tanh(r) - c2 / Math.sinh(r)) / L
}

/** −dc/dx at x = w */
export function sinhOutflowEnd(c1: number, c2: number, w: number, L: number): number {
  const r = w / L
  if (r > 20) return -c2 / L
  if (r < 1e-6) return (c1 - c2) / w
  return (c1 / Math.sinh(r) - c2 / Math.tanh(r)) / L
}

/** Takes the place of L in short regions (p. 189) */
export function effectiveLength(w: number, L: number): number {
  return w / L > 20 ? L : L * Math.tanh(w / L)
}

/** √(ε·U_T/(q·N)): the edge of a depletion zone is no sharper */
export function debyeLength(c: Constants, epsr: number, UT: number, N: number): number {
  return Math.sqrt((cv(c, 'eps0') * epsr * UT) / (cv(c, 'q') * N))
}

/** Width the minorities diffuse across: w, but at least two Debye lengths, and the zone that frees it keeps one (`room`: W
 * without that zone). With 1/w alone the current of a nearly depleted region would soar and then fall as U rises. */
export function diffusionWidth(w: number, W: number, LD: number, room = W): number {
  return Math.max(Math.min(w, room - LD), Math.min(W, 2 * LD))
}

/** At the edge of the depletion zone for any injection (p. 139): p·n = n_i²·e^(U/U_T) with n = N + p′ */
export function injectedExcess(ni: number, N: number, U: number, UT: number): number {
  const e = Math.exp(Math.min(700, U / UT))
  const s = (x: number) => Math.sqrt((N * N) / 4 + ni * ni * x)
  return (ni * ni * Math.expm1(Math.min(700, U / UT))) / (s(e) + s(1))
}

/** cm; W in eV */
export function wavelength(c: Constants, W: number): number {
  return (cv(c, 'h') * cv(c, 'c')) / (cv(c, 'q') * W)
}
