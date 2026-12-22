// Computed as an npn; for the pnp the carriers swap and `sign` mirrors voltages, currents and energies.
// U_BE and U_CE are those of the npn.
import { cv, type Constants } from '@/lib/constants'
import { rlzCurrent } from '@/lib/physics/devices'
import {
  breakdown,
  builtIn,
  debyeLength,
  depletion,
  diffusionConstant,
  diffusionLength,
  diffusionWidth,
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
  /** avalanche (M − 1)·j_nC; `extra`: through the series resistance (avalanche, punch-through) */
  aval: number
  extra: number
  E: number
  B: number
  C: number
}

export type BipolarState = {
  params: BipolarParams
  mat: MaterialState
  /** +1 npn, −1 pnp */
  sign: number
  /** between the terminals */
  UBC: number
  /** reverse voltage at the base-collector junction, without the part of U_BE that drops across the bulk */
  UCB: number
  /** at the junctions, held just below U_D; where U_D holds the base-collector one, U_jBE falls with it */
  UjBE: number
  UjBC: number
  UD_BE: number
  UD_BC: number
  wBE: number
  wBC: number
  /** depletion zones: share in emitter, base, collector */
  eBE: number
  bBE: number
  bBC: number
  cBC: number
  /** V/cm, uniform field at the contact when emitter or collector are punched through, else 0 */
  EcE: number
  EcC: number
  wB: number
  /** width the minorities diffuse across the base (diffusionWidth) */
  wDiff: number
  wE: number
  wC: number
  punch: boolean
  /** minorities of the base */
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

/** Smooth minimum of U and U_D */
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
  const LD = (N: number) => debyeLength(c, mat.epsr, UT, N)
  const npn = prm.type === 'npn'
  const bCar: Carrier = npn ? 'n' : 'p'
  const eCar: Carrier = npn ? 'p' : 'n'
  const { UBE, UCE } = prm
  const UBC = UBE - UCE
  const UD_BE = builtIn(UT, prm.NE, prm.NB, mat.ni, mat.lnNi)
  const UD_BC = builtIn(UT, prm.NB, prm.NC, mat.ni, mat.lnNi)
  const U1 = softBelow(UBE, UD_BE, UT)
  // what does not reach the base-emitter junction is missing at the base-collector one too, else more U_BE would only
  // widen the base and lower j_C
  const UBCi = U1 - UCE
  const UjBC = softBelow(UBCi, UD_BC, UT)
  // and U_jBE − U_jBC stays U_CE, else j_C would flow at U_CE = 0. U_jBE stops 10 U_T below U_jBC, where its share is
  // gone: in inverse operation its depletion zone follows U_BE
  const rest = Math.min(UBCi - UjBC, Math.max(0, U1 - UjBC + 10 * UT))
  const UjBE = U1 - rest
  const room = 0.99
  const dBE = depletion(c, mat.epsr, UD_BE, Math.min(UBE, UD_BE - 1e-3) - rest, prm.NE, prm.NB, room * prm.WE, Infinity)
  const dBC = depletion(c, mat.epsr, UD_BC, UBCi, prm.NB, prm.NC, Infinity, room * prm.WC)
  const { w: wBE, wa: eBE, wb: bBE } = dBE
  const { w: wBC, wa: bBC, wb: cBC } = dBC
  const wBraw = prm.WB - bBE - bBC
  const punch = wBraw <= 0
  const wB = Math.max(wBraw, 1e-4 * prm.WB)
  const wE = Math.max(prm.WE - eBE, 0.01 * prm.WE)
  const wC = Math.max(prm.WC - cBC, 0.01 * prm.WC)
  const muB = mobility(c, 'Si', bCar, prm.NB, prm.T)
  const DB = diffusionConstant(UT, muB)
  const tauB = lifetime(c, prm.tau0, prm.NB)
  const LB = diffusionLength(DB, tauB)
  const np0 = fullIonization(mat.ni, 0, prm.NB).n
  const exE = injectedExcess(mat.ni, prm.NB, UjBE, UT)
  const exC = injectedExcess(mat.ni, prm.NB, UjBC, UT)
  // just before punch-through the base-emitter zone opens the base, and the current must still grow with U_BE
  const wDiff = diffusionWidth(wB, prm.WB, LD(prm.NB), prm.WB - bBC)
  const r = wDiff / LB
  const coth = r > 20 ? 1 : 1 / Math.tanh(r)
  const csch = r > 20 ? 0 : 1 / Math.sinh(r)
  const nE = ((q * DB) / LB) * (exE * coth - exC * csch)
  const nC = ((q * DB) / LB) * (exE * csch - exC * coth)
  // nE − nC, in a form where nearly equal numbers do not cancel
  const recombBase = ((q * DB) / LB) * (exE + exC) * Math.tanh(Math.min(r / 2, 350))
  const muE = mobility(c, 'Si', eCar, prm.NE, prm.T)
  const DE = diffusionConstant(UT, muE)
  const LE = diffusionLength(DE, lifetime(c, prm.tau0, prm.NE))
  const NBGN = cv(c, 'NBGN')
  // at most the whole gap vanishes; in logarithms, since extreme constants would give 0·∞
  const dWg = prm.NE > NBGN ? Math.min(cv(c, 'dWgBGN') * Math.log(prm.NE / NBGN), mat.Wg) : 0
  const pnE0 = Math.exp(2 * mat.lnNi - Math.log(fullIonization(mat.ni, prm.NE, 0).n) + dWg / UT)
  const pE = ((q * DE * pnE0) / effectiveLength(diffusionWidth(wE, prm.WE, LD(prm.NE)), LE)) * Math.expm1(Math.min(700, UjBE / UT))
  const muC = mobility(c, 'Si', eCar, prm.NC, prm.T)
  const DC = diffusionConstant(UT, muC)
  const LC = diffusionLength(DC, lifetime(c, prm.tau0, prm.NC))
  const pnC0 = fullIonization(mat.ni, prm.NC, 0).p
  const pC = ((q * DC * pnC0) / effectiveLength(diffusionWidth(wC, prm.WC, LD(prm.NC)), LC)) * Math.expm1(Math.min(700, UjBC / UT))
  const rek = rlzCurrent(q, mat.ni, wBE, lifetime(c, prm.tau0, Math.min(prm.NE, prm.NB)), UjBE, UT)
  const genBC = rlzCurrent(q, mat.ni, wBC, lifetime(c, prm.tau0, Math.min(prm.NB, prm.NC)), UjBC, UT)
  const UCB = -UBCi
  const brk = breakdown(c, mat.Wg, prm.NB, prm.NC, prm.T)
  const M = UCB > 0 ? multiplication(c, UCB, brk.U, 1e3) : 1
  // punch-through: the voltage where w_B becomes 0
  const wBCpt = Math.max(prm.WB - bBE, 0) * ((prm.NB + prm.NC) / prm.NC)
  const Upt = (wBCpt * wBCpt) / (((2 * eps) / q) * (1 / prm.NB + 1 / prm.NC)) - UD_BC
  const rho = (N: number, mu: number) => 1 / (q * N * mu)
  const Rbulk =
    rho(prm.NE, mobility(c, 'Si', bCar, prm.NE, prm.T)) * wE +
    rho(prm.NC, mobility(c, 'Si', bCar, prm.NC, prm.T)) * wC +
    rho(prm.NB, mobility(c, 'Si', eCar, prm.NB, prm.T)) * Math.max(wB, 0.1 * prm.WB)
  const pt = Math.max(0, UCB - Upt)
  const av = Math.max(0, UCB - brk.U * 0.999)
  const extraPt = pt / Rbulk
  const extraAv = av / Rbulk
  // forward beyond U_D through the bulk resistances; the current splits as e^(U_j/U_T): evenly at U_CE = 0, else nearly
  // all to the stronger junction
  const lead = (UBE - U1 + (UBCi - UjBC)) / Rbulk
  const fwdBE = lead / (1 + Math.exp((UjBC - UjBE) / UT))
  const fwdBC = lead / (1 + Math.exp((UjBE - UjBC) / UT))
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
    UjBE,
    UjBC,
    UD_BE,
    UD_BC,
    wBE,
    wBC,
    eBE,
    bBE,
    bBC,
    cBC,
    EcE: dBE.Ea0,
    EcC: dBC.Eb0,
    wB: punch ? 0 : wB,
    wDiff,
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
    // U_ea only describes the narrowing base (p. 201–202): from the current through the base, without avalanche and
    // leakage of the collector
    const slope = (c2.j.nC - k.j.nC) / dv
    if (prm.UBE > 0 && k.UBC < 0 && !k.punch && !c2.punch && slope > 0) Uea = k.j.nC / slope - prm.UCE
  }
  const CSBE = eps / k.wBE
  const CSBC = eps / k.wBC
  const CD = Number.isFinite(gm) ? (gm * k.wDiff * k.wDiff) / (2 * k.DB) : NaN
  const Ctot = CD + CSBE + CSBC
  const fbeta = 1 / (2 * Math.PI * rBE * Ctot)
  const fT = beta * fbeta
  // half of the base-collector zone counts, crossed at saturation velocity
  const transit = k.wDiff ** 2 / (2 * k.DB) + k.wBC / (2 * cv(c, 'vsat', 'Si'))
  const saturated = prm.UBE > 0 && k.UBC >= 0
  const tauMain = saturated ? k.tauB : transit
  const npn = prm.type === 'npn'
  // p. 205, with the neutral widths
  const Bshort = 1 / ((k.DE * k.wB * prm.NB) / (k.DB * effectiveLength(k.wE, k.LE) * prm.NE) + (k.wB * k.wB) / (2 * k.LB * k.LB))
  const g = bipolarEdges(k)
  const zones: Zone[] = [
    { from: 0, to: g.eEdge, kind: npn ? 'n' : 'p', share: 0 },
    { from: g.eEdge, to: g.bE, kind: 'rlz', share: 0 },
    { from: g.bE, to: g.bC, kind: npn ? 'p' : 'n', share: 0 },
    { from: g.bC, to: g.cEdge, kind: 'rlz', share: 0 },
    { from: g.cEdge, to: prm.WE + prm.WB + prm.WC, kind: npn ? 'n' : 'p', share: 0 },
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

export function bipolarEdges(s: Pick<BipolarState, 'params' | 'wE' | 'wC' | 'bBE' | 'bBC'>): { eEdge: number; bE: number; bC: number; cEdge: number } {
  const prm = s.params
  const eEdge = s.wE
  const cEdge = prm.WE + prm.WB + prm.WC - s.wC
  const bE = Math.min(prm.WE + s.bBE, cEdge)
  const bC = Math.min(Math.max(prm.WE + prm.WB - s.bBC, bE), cEdge)
  return { eEdge, bE, bC, cEdge }
}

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
  const VBE = Math.max(s.UD_BE - s.UjBE, 1e-3)
  const VBC = Math.max(s.UD_BC - s.UjBC, 1e-3)
  const { eEdge: xa, bE: xb, bC: xa2, cEdge: xb2 } = bipolarEdges(s)
  const xj1 = prm.WE
  const xj2 = prm.WE + prm.WB
  const xend = prm.WE + prm.WB + prm.WC
  const punch = s.punch || xa2 <= xb
  // b(x) in V: energy of the electrons above the emitter
  const bAt = (x: number): { b: number; E: number; rho: number } => {
    if (x < xa) return { b: 0, E: 0, rho: 0 }
    if (x < xj1) {
      const d = x - xa
      return { b: s.EcE * d + ((q * prm.NE) / (2 * eps)) * d * d, E: s.EcE + ((q * prm.NE) / eps) * d, rho: q * prm.NE }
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
      return { b: VBE - VBC + s.EcC * d + ((q * prm.NC) / (2 * eps)) * d * d, E: -(s.EcC + ((q * prm.NC) / eps) * d), rho: q * prm.NC }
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
  const eBE = Math.exp(Math.min(700, s.UjBE / UT))
  const eBC = Math.exp(Math.min(700, s.UjBC / UT))
  const unit = (v: number) => Math.min(1, Math.max(0, v))
  const exEdgeE = pnE0plain * Math.expm1(Math.min(700, s.UjBE / UT))
  const exEdgeC = s.pnC0 * Math.expm1(Math.min(700, s.UjBC / UT))
  // n·(n + N_B) = n_i²·e^(U/U_T)
  const edgeMinor = (e: number) => (mat.ni * mat.ni * e) / (prm.NB / 2 + Math.sqrt((prm.NB * prm.NB) / 4 + mat.ni * mat.ni * e))
  const nBedgeE = edgeMinor(eBE)
  const nBedgeC = edgeMinor(eBC)
  const pBedge = pB0 + s.exE
  const pBedge2 = pB0 + s.exC
  pts.forEach((x, i) => {
    const { b, E, rho } = bAt(x)
    let n: number
    let p: number
    if (x < xa) {
      const sv = unit(sinhProfile(1, 0, s.wE, s.LE, xa - x))
      n = nE0 + exEdgeE * sv
      p = pnE0plain * (1 - sv + sv * eBE)
    } else if (x < xb) {
      n = nE0 * Math.exp(-b / UT)
      p = pBedge * Math.exp(-(VBE - b) / UT)
    } else if (x < xa2 && !punch) {
      const d = x - xb
      const sE = unit(sinhProfile(1, 0, s.wB, s.LB, d))
      const sC = unit(sinhProfile(0, 1, s.wB, s.LB, d))
      n = s.np0 * Math.max(0, 1 - sE - sC) + nBedgeE * sE + nBedgeC * sC
      p = pB0 + sinhProfile(s.exE, s.exC, s.wB, s.LB, d)
    } else if (x < xb2) {
      n = nC0 * Math.exp(-(b - (VBE - VBC)) / UT)
      p = pBedge2 * Math.exp(-(VBE - b) / UT)
    } else {
      const sv = unit(sinhProfile(1, 0, s.wC, s.LC, x - xb2))
      n = nC0 + exEdgeC * sv
      p = s.pnC0 * (1 - sv + sv * eBC)
    }
    const WL = WLE + b
    const WV = WL - mat.Wg
    pr.x[i] = x
    pr.n[i] = n
    pr.p[i] = p
    pr.WL[i] = WL
    pr.WV[i] = WV
    pr.WFn[i] = WL - UT * (Math.log(NL) - Math.log(Math.max(n, 1e-300)))
    pr.WFp[i] = WV + UT * (Math.log(NV) - Math.log(Math.max(p, 1e-300)))
    pr.E[i] = E
    pr.phi[i] = -b
    pr.rho[i] = rho
  })
  // `bAt` gives the start of each section. In punch-through the base-emitter zone can reach past the base-collector
  // junction, so x0 is the largest bound so far
  const bounds = [xa, xj1, xb, xa2, xj2, xb2]
  pr.blocks = bounds.slice(1).flatMap((x1, i) => {
    const x0 = Math.max(...bounds.slice(0, i + 1))
    if (!(x1 > x0)) return []
    const { E, rho } = bAt(x0)
    return rho === 0 ? [] : [{ x0, x1, rho, E0: E, E1: E + (rho / eps) * (x1 - x0) }]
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
    pr.blocks = pr.blocks.map((b) => ({ ...b, rho: -b.rho, E0: -b.E0, E1: -b.E1 }))
  }
  return pr
}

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
  if (key === 'active') {
    // first, since they concern the operating point; against the base current of the emitter, since avalanche and
    // leakage of the collector make j_B negative
    if (s.j.rek > cv(c, 'thBLow') * (s.j.pE + s.j.rek + s.j.nE - s.j.nC)) hints.push('lowCurrent')
    else if (s.exE > cv(c, 'thStrong') * prm.NB) hints.push('highCurrent')
    // the exception before the rule: the card shows only the first two
    if (prm.NB <= prm.NC) hints.push('earlyStrong')
  }
  if (key === 'active' || key === 'saturation') {
    if (s.wB < cv(c, 'thShortBase') * s.LB) hints.push('shortBase')
    else if (s.wB > cv(c, 'thLongBase') * s.LB) hints.push('longBase')
  }
  // only what the emitter itself injects: recombination (small U_BE) and saturation lower γ too, which is not the
  // fault of the doping
  const inj = (cv(c, 'q') * s.DB * s.exE) / effectiveLength(s.wDiff, s.LB)
  if (inj < cv(c, 'thGamma') * (inj + s.j.pE) && (key === 'active' || key === 'saturation')) hints.push('emitterDoping')
  if (key === 'active') {
    if (prm.NB > prm.NC) hints.push('earlyWeak')
    if (1 - s.alphaT > cv(c, 'thBaseLoss')) hints.push('baseLifetime')
  }
  if (Math.abs(prm.T - 300) > cv(c, 'thTempDev')) hints.push('temperature')
  if (key === 'active' || key === 'saturation' || key === 'cutoff' || key === 'inverse') hints.push('profileEnds')
  if (prm.type === 'pnp') hints.push('pnp')
  return { case: key, hints }
}
