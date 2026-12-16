// Simulation 3: Bipolartransistor (Abschnitt 11), npn oder pnp in Silizium. Gerechnet wird immer
// in der Konvention des npn; beim pnp sind Elektronen und Löcher (samt μ, D, L) getauscht und alle
// Spannungen, Ströme und Energien gespiegelt. Die Parameter U_BE und U_CE stehen deshalb so, wie
// sie beim npn wären; die Oberfläche zeigt beim pnp die gespiegelten Werte.
import { cv, type Constants } from '@/lib/constants'
import { rlzCurrent } from '@/lib/physics/devices'
import {
  breakdown,
  builtIn,
  depletionWidth,
  diffusionConstant,
  diffusionLength,
  effectiveLength,
  fullIonization,
  injectedExcess,
  lifetime,
  materialAt,
  mobility,
  multiplication,
  sinhProfile,
  type Carrier,
  type MaterialState,
} from '@/lib/physics/semiconductor'
import { emptyProfiles, type Profiles, type Zone } from '@/lib/sims/common'

export type BipolarParams = {
  type: 'npn' | 'pnp'
  NE: number
  WE: number
  NB: number
  WB: number
  NC: number
  WC: number
  tau0: number
  T: number
  /** in der Konvention des npn */
  UBE: number
  UCE: number
}

export const BIPOLAR_INITIAL: BipolarParams = {
  type: 'npn',
  NE: 1e19,
  WE: 1e-4,
  NB: 1e17,
  WB: 1e-4,
  NC: 3e15,
  WC: 10e-4,
  tau0: 1e-6,
  T: 300,
  UBE: 0.65,
  UCE: 5,
}

export type BipolarCurrents = {
  nE: number
  nC: number
  pE: number
  pC: number
  rek: number
  genBC: number
  /** Anteil der Lawine (M − 1)·j_nC und Strom über die Bahnwiderstände (Lawine, Durchgriff) */
  aval: number
  extra: number
  E: number
  B: number
  C: number
}

export type BipolarState = {
  params: BipolarParams
  mat: MaterialState
  /** +1 für npn, −1 für pnp: Vorzeichen der Spannungen und Ströme an den Klemmen */
  sign: number
  UBC: number
  UCB: number
  UD_BE: number
  UD_BC: number
  wBE: number
  wBC: number
  /** Anteile der RLZ in Emitter, Basis, Kollektor */
  eBE: number
  bBE: number
  bBC: number
  cBC: number
  wB: number
  wE: number
  wC: number
  punch: boolean
  /** Basis: Minoritäten (Elektronen beim npn) */
  DB: number
  tauB: number
  LB: number
  np0: number
  exE: number
  exC: number
  DE: number
  LE: number
  pnE0: number
  DC: number
  LC: number
  pnC0: number
  j: BipolarCurrents
  M: number
  br: { U: number; avalanche: number }
  Upt: number
  gamma: number
  alphaT: number
  AV: number
  B: number
  /** Näherung für kurze Basis */
  Bshort: number
  gm: number
  rBE: number
  beta: number
  Uea: number
  rCE: number
  CD: number
  CSBE: number
  CSBC: number
  fbeta: number
  fT: number
  transit: number
  tauMain: number
  zones: Zone[]
  profiles: Profiles | null
}

type Core = Omit<
  BipolarState,
  'gm' | 'rBE' | 'beta' | 'Uea' | 'rCE' | 'CD' | 'CSBE' | 'CSBC' | 'fbeta' | 'fT' | 'profiles' | 'zones' | 'tauMain' | 'Bshort' | 'transit'
>

/** Glattes Minimum von U und U_D (Knie über U_T/4): unterhalb gleich U, darüber knapp unter U_D */
function softBelow(U: number, UD: number, UT: number): number {
  const k = UT / 4
  const d = (UD - U) / k
  return d > 40 ? U : UD - k * Math.log1p(Math.exp(d))
}

function core(prm: BipolarParams, c: Constants): Core {
  const mat = materialAt(c, 'Si', prm.T)
  const UT = mat.UT
  const q = cv(c, 'q')
  const eps = cv(c, 'eps0') * mat.epsr
  const npn = prm.type === 'npn'
  const bCar: Carrier = npn ? 'n' : 'p'
  const eCar: Carrier = npn ? 'p' : 'n'
  const { UBE, UCE } = prm
  const UBC = UBE - UCE
  const UD_BE = builtIn(UT, prm.NE, prm.NB, mat.ni)
  const UD_BC = builtIn(UT, prm.NB, prm.NC, mat.ni)
  const wBE = depletionWidth(c, mat.epsr, UD_BE, UBE, prm.NE, prm.NB)
  const wBC = depletionWidth(c, mat.epsr, UD_BC, UBC, prm.NB, prm.NC)
  const eBE = (wBE * prm.NB) / (prm.NE + prm.NB)
  const bBE = (wBE * prm.NE) / (prm.NE + prm.NB)
  const bBC = (wBC * prm.NC) / (prm.NB + prm.NC)
  const cBC = (wBC * prm.NB) / (prm.NB + prm.NC)
  const wBraw = prm.WB - bBE - bBC
  const punch = wBraw <= 0
  // ohne Basis rechnet die sinh-Lösung mit einem Rest, der Strom kommt dann aus dem Durchgriff
  const wB = Math.max(wBraw, 1e-4 * prm.WB)
  const wE = Math.max(prm.WE - eBE, 0.01 * prm.WE)
  const wC = Math.max(prm.WC - cBC, 0.01 * prm.WC)
  // Basis
  const muB = mobility(c, 'Si', bCar, prm.NB, prm.T)
  const DB = diffusionConstant(UT, muB)
  const tauB = lifetime(c, prm.tau0, prm.NB)
  const LB = diffusionLength(DB, tauB)
  const np0 = fullIonization(mat.ni, 0, prm.NB).n
  // Durchlass über die Diffusionsspannung hinaus (U_CE = −2 V gibt U_BC ≈ 2,7 V): die Übergänge
  // bleiben knapp unter U_D, der Rest fällt an den Bahngebieten ab (unten). Ohne das wüchsen die
  // Ströme mit e^(U/U_T) auf 10³⁴ A/cm².
  const UjBE = softBelow(UBE, UD_BE, UT)
  const UjBC = softBelow(UBC, UD_BC, UT)
  const exE = injectedExcess(mat.ni, prm.NB, UjBE, UT)
  const exC = injectedExcess(mat.ni, prm.NB, UjBC, UT)
  const r = wB / LB
  const coth = r > 20 ? 1 : 1 / Math.tanh(r)
  const csch = r > 20 ? 0 : 1 / Math.sinh(r)
  const nE = ((q * DB) / LB) * (exE * coth - exC * csch)
  const nC = ((q * DB) / LB) * (exE * csch - exC * coth)
  // j_nE − j_nC ohne Differenz fast gleicher Zahlen
  const recombBase = ((q * DB) / LB) * (exE + exC) * Math.tanh(Math.min(r / 2, 350))
  // Emitter mit Verengung der Bandlücke
  const muE = mobility(c, 'Si', eCar, prm.NE, prm.T)
  const DE = diffusionConstant(UT, muE)
  const LE = diffusionLength(DE, lifetime(c, prm.tau0, prm.NE))
  const NBGN = cv(c, 'NBGN')
  const dWg = prm.NE > NBGN ? cv(c, 'dWgBGN') * Math.log(prm.NE / NBGN) : 0
  const pnE0 = fullIonization(mat.ni, prm.NE, 0).p * Math.exp(dWg / UT)
  const pE = ((q * DE * pnE0) / effectiveLength(wE, LE)) * Math.expm1(Math.min(700, UjBE / UT))
  // Kollektor
  const muC = mobility(c, 'Si', eCar, prm.NC, prm.T)
  const DC = diffusionConstant(UT, muC)
  const LC = diffusionLength(DC, lifetime(c, prm.tau0, prm.NC))
  const pnC0 = fullIonization(mat.ni, prm.NC, 0).p
  const pC = ((q * DC * pnC0) / effectiveLength(wC, LC)) * Math.expm1(Math.min(700, UjBC / UT))
  const rek = rlzCurrent(q, mat.ni, wBE, lifetime(c, prm.tau0, Math.min(prm.NE, prm.NB)), UjBE, UT)
  const genBC = rlzCurrent(q, mat.ni, wBC, lifetime(c, prm.tau0, Math.min(prm.NB, prm.NC)), UjBC, UT)
  // Lawine in der BC-RLZ
  const UCB = -UBC
  const brk = breakdown(c, mat.Wg, prm.NB, prm.NC, prm.T)
  const M = UCB > 0 ? multiplication(c, UCB, brk.U, 1e3) : 1
  // Durchgriff: die Spannung, bei der w_B = 0 wird
  const wBCpt = Math.max(prm.WB - bBE, 0) * ((prm.NB + prm.NC) / prm.NC)
  const Upt = (wBCpt * wBCpt) / (((2 * eps) / q) * (1 / prm.NB + 1 / prm.NC)) - UD_BC
  // Bahnwiderstände begrenzen den Strom jenseits von Lawine und Durchgriff
  const rho = (N: number, mu: number) => 1 / (q * N * mu)
  const Rbulk =
    rho(prm.NE, mobility(c, 'Si', bCar, prm.NE, prm.T)) * wE +
    rho(prm.NC, mobility(c, 'Si', bCar, prm.NC, prm.T)) * wC +
    rho(prm.NB, mobility(c, 'Si', eCar, prm.NB, prm.T)) * Math.max(wB, 0.1 * prm.WB)
  const pt = Math.max(0, UCB - Upt)
  const av = Math.max(0, UCB - brk.U * 0.999)
  const extraPt = pt / Rbulk
  const extraAv = av / Rbulk
  // Durchlass jenseits von U_D über die Bahnwiderstände
  const fwdBE = (UBE - UjBE) / Rbulk
  const fwdBC = (UBC - UjBC) / Rbulk
  const aval = (M - 1) * nC + extraAv
  const E = nE + pE + rek + extraPt + fwdBE
  const C = M * nC - pC - genBC + extraPt + extraAv - fwdBC
  const B = pE + rek + recombBase + pC + genBC - (M - 1) * nC - extraAv + fwdBE + fwdBC
  const gamma = nE / E
  const alphaT = nE !== 0 ? nC / nE : 0
  return {
    params: prm,
    mat,
    sign: npn ? 1 : -1,
    UBC,
    UCB,
    UD_BE,
    UD_BC,
    wBE,
    wBC,
    eBE,
    bBE,
    bBC,
    cBC,
    wB: punch ? 0 : wB,
    wE,
    wC,
    punch,
    DB,
    tauB,
    LB,
    np0,
    exE,
    exC,
    DE,
    LE,
    pnE0,
    DC,
    LC,
    pnC0,
    j: { nE, nC, pE, pC, rek, genBC, aval, extra: extraPt + extraAv, E, B, C },
    M,
    br: { U: brk.U, avalanche: brk.avalanche },
    Upt,
    gamma,
    alphaT,
    AV: gamma * alphaT,
    B: C / B,
  }
}

export function evaluateBipolar(
  prm: BipolarParams,
  c: Constants,
  opts: { profiles?: boolean; quick?: boolean } = {},
): BipolarState {
  const k = core(prm, c)
  const UT = k.mat.UT
  const eps = cv(c, 'eps0') * k.mat.epsr
  let gm = NaN
  let rBE = NaN
  let beta = NaN
  let Uea = NaN
  if (!opts.quick) {
    const d = 1e-4
    const up = core({ ...prm, UBE: prm.UBE + d, UCE: prm.UCE + d }, c)
    gm = (up.j.C - k.j.C) / d
    rBE = d / (up.j.B - k.j.B)
    beta = (up.j.C - k.j.C) / (up.j.B - k.j.B)
    const dv = 0.01
    const c2 = core({ ...prm, UCE: prm.UCE + dv }, c)
    const slope = (c2.j.C - k.j.C) / dv
    Uea = slope > 0 ? k.j.C / slope - prm.UCE : Infinity
  }
  const CSBE = eps / k.wBE
  const CSBC = eps / k.wBC
  const CD = Number.isFinite(gm) ? (gm * k.wB * k.wB) / (2 * k.DB) : NaN
  const Ctot = CD + CSBE + CSBC
  const fbeta = 1 / (2 * Math.PI * rBE * Ctot)
  const fT = beta * fbeta
  // Laufzeit durch die Basis und die halbe BC-RLZ (dort mit Sättigungsgeschwindigkeit)
  const transit = k.wB ** 2 / (2 * k.DB) + k.wBC / (2 * cv(c, 'vsat', 'Si'))
  const saturated = prm.UBE > 0 && k.UBC >= 0
  const tauMain = saturated ? k.tauB : transit
  const npn = prm.type === 'npn'
  // Näherung für kurze Basis (S. 205), mit den Weiten der neutralen Gebiete
  const Bshort = 1 / ((k.DE * k.wB * prm.NB) / (k.DB * effectiveLength(k.wE, k.LE) * prm.NE) + (k.wB * k.wB) / (2 * k.LB * k.LB))
  // Ränder der RLZ nie über die Kontakte hinaus: Emitter und Kollektor behalten ihren neutralen Rest
  const e0 = k.wE
  const c0 = prm.WE + prm.WB + prm.WC - k.wC
  const zones: Zone[] = [
    { from: 0, to: e0, kind: npn ? 'n' : 'p', share: 0 },
    { from: e0, to: prm.WE + k.bBE, kind: 'rlz', share: 0 },
    { from: prm.WE + k.bBE, to: prm.WE + prm.WB - k.bBC, kind: npn ? 'p' : 'n', share: 0 },
    { from: prm.WE + prm.WB - k.bBC, to: c0, kind: 'rlz', share: 0 },
    { from: c0, to: prm.WE + prm.WB + prm.WC, kind: npn ? 'n' : 'p', share: 0 },
  ]
  const s: BipolarState = {
    ...k,
    gm,
    rBE,
    beta,
    Uea,
    rCE: Uea / k.j.C,
    CD,
    CSBE,
    CSBC,
    fbeta,
    fT,
    transit,
    tauMain,
    Bshort,
    zones,
    profiles: null,
  }
  void UT
  if (opts.profiles !== false && !opts.quick) s.profiles = bipolarProfiles(s, c)
  return s
}

/** Profile in der Konvention des npn, beim pnp gespiegelt */
function bipolarProfiles(s: BipolarState, c: Constants): Profiles {
  const prm = s.params
  const mat = s.mat
  const UT = mat.UT
  const q = cv(c, 'q')
  const eps = cv(c, 'eps0') * mat.epsr
  const NL = mat.NL
  const NV = mat.NV
  const nE0 = fullIonization(mat.ni, prm.NE, 0).n
  const pB0 = fullIonization(mat.ni, 0, prm.NB).p
  const nC0 = fullIonization(mat.ni, prm.NC, 0).n
  const pnE0plain = fullIonization(mat.ni, prm.NE, 0).p
  const VBE = Math.max(s.UD_BE - prm.UBE, 1e-3)
  const VBC = Math.max(s.UD_BC - s.UBC, 1e-3)
  const xa = s.wE
  const xj1 = prm.WE
  const xb = prm.WE + s.bBE
  const xa2 = prm.WE + prm.WB - s.bBC
  const xj2 = prm.WE + prm.WB
  const xend = prm.WE + prm.WB + prm.WC
  const xb2 = xend - s.wC
  const punch = s.punch
  // Bandverbiegung b(x) in V (Energie der Elektronen über dem Emitter)
  const bAt = (x: number): { b: number; E: number; rho: number } => {
    if (x < xa) return { b: 0, E: 0, rho: 0 }
    if (x < xj1) {
      const d = x - xa
      return { b: ((q * prm.NE) / (2 * eps)) * d * d, E: ((q * prm.NE) / eps) * d, rho: q * prm.NE }
    }
    if (x < xb) {
      const d = xb - x
      return { b: VBE - ((q * prm.NB) / (2 * eps)) * d * d, E: ((q * prm.NB) / eps) * d, rho: -q * prm.NB }
    }
    if (x < xa2) return { b: VBE, E: 0, rho: 0 }
    if (x < xj2) {
      const d = x - xa2
      return { b: VBE - ((q * prm.NB) / (2 * eps)) * d * d, E: -((q * prm.NB) / eps) * d, rho: -q * prm.NB }
    }
    if (x < xb2) {
      const d = xb2 - x
      return { b: VBE - VBC + ((q * prm.NC) / (2 * eps)) * d * d, E: -((q * prm.NC) / eps) * d, rho: q * prm.NC }
    }
    return { b: VBE - VBC, E: 0, rho: 0 }
  }
  const nBE = 120
  const pts: number[] = []
  const seg = (a: number, b: number, k: number) => {
    for (let i = 0; i < k; i++) pts.push(a + ((b - a) * i) / k)
  }
  seg(0, xa, 80)
  seg(xa, xb, 40)
  if (!punch) seg(xb, xa2, nBE)
  seg(punch ? xb : xa2, xb2, 50)
  seg(xb2, xend, 100)
  pts.push(xend)
  const pr = emptyProfiles(pts.length)
  const WLE = UT * Math.log(NL / nE0)
  const exEdgeE = pnE0plain * Math.expm1(Math.min(700, prm.UBE / UT))
  const exEdgeC = s.pnC0 * Math.expm1(Math.min(700, s.UBC / UT))
  const pBedge = pB0 + s.exE
  const pBedge2 = pB0 + s.exC
  pts.forEach((x, i) => {
    const { b, E, rho } = bAt(x)
    let n: number
    let p: number
    if (x < xa) {
      const ex = sinhProfile(exEdgeE, 0, s.wE, s.LE, xa - x)
      n = nE0 + ex
      p = pnE0plain + ex
    } else if (x < xb) {
      n = nE0 * Math.exp(-b / UT)
      p = pBedge * Math.exp(-(VBE - b) / UT)
    } else if (x < xa2 && !punch) {
      const ex = sinhProfile(s.exE, s.exC, s.wB, s.LB, x - xb)
      n = s.np0 + ex
      p = pB0 + ex
    } else if (x < xb2) {
      n = nC0 * Math.exp(-(b - (VBE - VBC)) / UT)
      p = pBedge2 * Math.exp(-(VBE - b) / UT)
    } else {
      const ex = sinhProfile(exEdgeC, 0, s.wC, s.LC, x - xb2)
      n = nC0 + ex
      p = s.pnC0 + ex
    }
    const WL = WLE + b
    const WV = WL - mat.Wg
    pr.x[i] = x
    pr.n[i] = n
    pr.p[i] = p
    pr.WL[i] = WL
    pr.WV[i] = WV
    // als Differenz der Logarithmen: N_L/10⁻³⁰⁰ liefe über
    pr.WFn[i] = WL - UT * (Math.log(NL) - Math.log(Math.max(n, 1e-300)))
    pr.WFp[i] = WV + UT * (Math.log(NV) - Math.log(Math.max(p, 1e-300)))
    pr.E[i] = E
    pr.phi[i] = -b
    pr.rho[i] = rho
  })
  if (prm.type === 'pnp') {
    for (let i = 0; i < pts.length; i++) {
      const [n, p] = [pr.p[i], pr.n[i]]
      pr.n[i] = n
      pr.p[i] = p
      const [WL, WV, WFn, WFp] = [-pr.WV[i], -pr.WL[i], -pr.WFp[i], -pr.WFn[i]]
      pr.WL[i] = WL
      pr.WV[i] = WV
      pr.WFn[i] = WFn
      pr.WFp[i] = WFp
      pr.E[i] = -pr.E[i]
      pr.phi[i] = -pr.phi[i]
      pr.rho[i] = -pr.rho[i]
    }
  }
  return pr
}

/** Fälle (Abschnitt 11, „Fälle“) und Hinweise */
export function detectBipolar(s: BipolarState, c: Constants): { case: string; hints: string[] } {
  const prm = s.params
  const th = cv(c, 'thEqBip')
  let key: string
  if (s.punch) key = 'punch'
  else if (s.UCB > s.br.U) key = 'avalanche'
  else if (Math.abs(prm.UBE) <= th && Math.abs(s.UBC) <= th) key = 'equilibrium'
  else if (prm.UBE > 0 && s.UBC < 0) key = 'active'
  else if (prm.UBE > 0 && s.UBC >= 0) key = 'saturation'
  else if (prm.UBE <= 0 && s.UBC > 0) key = 'inverse'
  else key = 'cutoff'
  const hints: string[] = []
  if (key === 'active' || key === 'saturation') {
    if (s.wB < cv(c, 'thShortBase') * s.LB) hints.push('shortBase')
    else if (s.wB > cv(c, 'thLongBase') * s.LB) hints.push('longBase')
  }
  if (s.gamma < cv(c, 'thGamma') && (key === 'active' || key === 'saturation')) hints.push('emitterDoping')
  if (key === 'active') {
    hints.push(prm.NB <= prm.NC ? 'earlyStrong' : 'earlyWeak')
    // B über I_C an beiden Enden: Rekombination in der BE-RLZ oder starke Injektion
    if (s.j.rek > cv(c, 'thBLow') * s.j.B) hints.push('lowCurrent')
    else if (s.exE > cv(c, 'thStrong') * prm.NB) hints.push('highCurrent')
    if (1 - s.alphaT > cv(c, 'thBaseLoss')) hints.push('baseLifetime')
  }
  if (Math.abs(prm.T - 300) > cv(c, 'thTempDev')) hints.push('temperature')
  if (key === 'active' || key === 'saturation' || key === 'cutoff' || key === 'inverse') hints.push('profileEnds')
  if (prm.type === 'pnp') hints.push('pnp')
  return { case: key, hints }
}
