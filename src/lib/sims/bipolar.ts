// Simulation 3: Bipolartransistor (Abschnitt 11), npn oder pnp in Silizium. Gerechnet wird immer
// in der Konvention des npn; beim pnp sind Elektronen und Löcher (samt μ, D, L) getauscht und alle
// Spannungen, Ströme und Energien gespiegelt. Die Parameter U_BE und U_CE stehen deshalb so, wie
// sie beim npn wären; die Oberfläche zeigt beim pnp die gespiegelten Werte.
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
  /** zwischen den Klemmen */
  UBC: number
  /** Sperrspannung am BC-Übergang: ohne den Teil von U_BE, der an den Bahngebieten abfällt */
  UCB: number
  /**
   * Spannungen an den Übergängen, knapp unter U_D gehalten (der Rest fällt an den Bahngebieten ab);
   * hält U_D den BC-Übergang, sinkt U_jBE mit
   */
  UjBE: number
  UjBC: number
  UD_BE: number
  UD_BC: number
  wBE: number
  wBC: number
  /** Anteile der RLZ in Emitter, Basis, Kollektor */
  eBE: number
  bBE: number
  bBC: number
  cBC: number
  /**
   * Durchgriff durch Emitter oder Kollektor bis an den Kontakt: Betrag des gleichförmigen Felds dort
   * (sonst 0), es hält den Rest der Spannung
   */
  EcE: number
  EcC: number
  wB: number
  /** Weite, über die die Minoritäten durch die Basis diffundieren: w_B, aber nie unter zwei Debye-Längen (diffusionWidth) */
  wDiff: number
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
  const LD = (N: number) => debyeLength(c, mat.epsr, UT, N)
  const npn = prm.type === 'npn'
  const bCar: Carrier = npn ? 'n' : 'p'
  const eCar: Carrier = npn ? 'p' : 'n'
  const { UBE, UCE } = prm
  const UBC = UBE - UCE
  const UD_BE = builtIn(UT, prm.NE, prm.NB, mat.ni, mat.lnNi)
  const UD_BC = builtIn(UT, prm.NB, prm.NC, mat.ni, mat.lnNi)
  // Durchlass über die Diffusionsspannung hinaus (U_CE = −2 V gibt U_BC ≈ 2,7 V): die Übergänge
  // bleiben knapp unter U_D, der Rest fällt an den Bahngebieten ab (unten). Ohne das wüchsen die
  // Ströme mit e^(U/U_T) auf 10³⁴ A/cm².
  const U1 = softBelow(UBE, UD_BE, UT)
  // Was am BE-Übergang nicht ankommt, liegt auch nicht am BC-Übergang: sonst machte jedes weitere mV von
  // U_BE nur die BC-RLZ schmaler, die Basis weiter und j_C kleiner
  const UBCi = U1 - UCE
  const UjBC = softBelow(UBCi, UD_BC, UT)
  // Ebenso umgekehrt: U_jBE − U_jBC bleibt U_CE. Hielte U_D nur den BC-Übergang, injizierte bei U_CE = 0
  // allein der Emitter, und j_C flösse ohne Spannung. Liegt U_jBE 10 U_T unter U_jBC, ist sein Anteil
  // verschwunden; weiter sinkt es nicht, die BE-RLZ des inversen Betriebs folgt U_BE
  const rest = Math.min(UBCi - UjBC, Math.max(0, U1 - UjBC + 10 * UT))
  const UjBE = U1 - rest
  // Emitter und Kollektor behalten 1 % neutralen Rest: reicht die RLZ dorthin (dünn und schwach
  // dotiert, hohe Sperrspannung), endet sie am Kontakt (Durchgriff); die Basis begrenzt unten der
  // Durchgriff der beiden RLZ aufeinander
  const room = 0.99
  const dBE = depletion(c, mat.epsr, UD_BE, Math.min(UBE, UD_BE - 1e-3) - rest, prm.NE, prm.NB, room * prm.WE, Infinity)
  const dBC = depletion(c, mat.epsr, UD_BC, UBCi, prm.NB, prm.NC, Infinity, room * prm.WC)
  const { w: wBE, wa: eBE, wb: bBE } = dBE
  const { w: wBC, wa: bBC, wb: cBC } = dBC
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
  const exE = injectedExcess(mat.ni, prm.NB, UjBE, UT)
  const exC = injectedExcess(mat.ni, prm.NB, UjBC, UT)
  // Kurz vor dem Durchgriff öffnet die BE-RLZ die Basis: der Strom wächst trotzdem mit U_BE
  const wDiff = diffusionWidth(wB, prm.WB, LD(prm.NB), prm.WB - bBC)
  const r = wDiff / LB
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
  // Höchstens die ganze Lücke verschwindet; im Logarithmus, sonst gäbe es mit extremen Konstanten 0·∞
  const dWg = prm.NE > NBGN ? Math.min(cv(c, 'dWgBGN') * Math.log(prm.NE / NBGN), mat.Wg) : 0
  const pnE0 = Math.exp(2 * mat.lnNi - Math.log(fullIonization(mat.ni, prm.NE, 0).n) + dWg / UT)
  const pE = ((q * DE * pnE0) / effectiveLength(diffusionWidth(wE, prm.WE, LD(prm.NE)), LE)) * Math.expm1(Math.min(700, UjBE / UT))
  // Kollektor
  const muC = mobility(c, 'Si', eCar, prm.NC, prm.T)
  const DC = diffusionConstant(UT, muC)
  const LC = diffusionLength(DC, lifetime(c, prm.tau0, prm.NC))
  const pnC0 = fullIonization(mat.ni, prm.NC, 0).p
  const pC = ((q * DC * pnC0) / effectiveLength(diffusionWidth(wC, prm.WC, LD(prm.NC)), LC)) * Math.expm1(Math.min(700, UjBC / UT))
  const rek = rlzCurrent(q, mat.ni, wBE, lifetime(c, prm.tau0, Math.min(prm.NE, prm.NB)), UjBE, UT)
  const genBC = rlzCurrent(q, mat.ni, wBC, lifetime(c, prm.tau0, Math.min(prm.NB, prm.NC)), UjBC, UT)
  // Lawine in der BC-RLZ
  const UCB = -UBCi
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
  // Durchlass jenseits von U_D über die Bahnwiderstände: was an beiden Übergängen nicht ankommt. Der
  // Strom teilt sich im Verhältnis e^(U_j/U_T): bei U_CE = 0 gleich, sonst fast alles zum stärkeren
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
    // U_ea beschreibt nur die schmaler werdende Basis (S. 201–202): also nur aktiv-normal und aus dem
    // Strom durch die Basis, ohne Lawine und Sperrstrom des Kollektors
    const slope = (c2.j.nC - k.j.nC) / dv
    if (prm.UBE > 0 && k.UBC < 0 && !k.punch && !c2.punch && slope > 0) Uea = k.j.nC / slope - prm.UCE
  }
  const CSBE = eps / k.wBE
  const CSBC = eps / k.wBC
  const CD = Number.isFinite(gm) ? (gm * k.wDiff * k.wDiff) / (2 * k.DB) : NaN
  const Ctot = CD + CSBE + CSBC
  const fbeta = 1 / (2 * Math.PI * rBE * Ctot)
  const fT = beta * fbeta
  // Laufzeit durch die Basis und die halbe BC-RLZ (dort mit Sättigungsgeschwindigkeit)
  const transit = k.wDiff ** 2 / (2 * k.DB) + k.wBC / (2 * cv(c, 'vsat', 'Si'))
  const saturated = prm.UBE > 0 && k.UBC >= 0
  const tauMain = saturated ? k.tauB : transit
  const npn = prm.type === 'npn'
  // Näherung für kurze Basis (S. 205), mit den Weiten der neutralen Gebiete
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

/**
 * Ränder der Gebiete über x, immer aufsteigend: die RLZ enden an den neutralen Resten von Emitter und
 * Kollektor (w_E, w_C); reicht die BE-RLZ über die Basis hinaus (Durchgriff), stoßen beide RLZ in
 * einem Punkt aneinander und die Basis hat die Weite 0.
 */
export function bipolarEdges(s: Pick<BipolarState, 'params' | 'wE' | 'wC' | 'bBE' | 'bBC'>): { eEdge: number; bE: number; bC: number; cEdge: number } {
  const prm = s.params
  const eEdge = s.wE
  const cEdge = prm.WE + prm.WB + prm.WC - s.wC
  const bE = Math.min(prm.WE + s.bBE, cEdge)
  const bC = Math.min(Math.max(prm.WE + prm.WB - s.bBC, bE), cEdge)
  return { eEdge, bE, bC, cEdge }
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
  // Die Spannungen an den Übergängen wie bei den Strömen (knapp unter U_D, auch bei U_CE < 0)
  const VBE = Math.max(s.UD_BE - s.UjBE, 1e-3)
  const VBC = Math.max(s.UD_BC - s.UjBC, 1e-3)
  const { eEdge: xa, bE: xb, bC: xa2, cEdge: xb2 } = bipolarEdges(s)
  const xj1 = prm.WE
  const xj2 = prm.WE + prm.WB
  const xend = prm.WE + prm.WB + prm.WC
  const punch = s.punch || xa2 <= xb
  // Bandverbiegung b(x) in V (Energie der Elektronen über dem Emitter)
  const bAt = (x: number): { b: number; E: number; rho: number } => {
    if (x < xa) return { b: 0, E: 0, rho: 0 }
    if (x < xj1) {
      // beim Durchgriff durch den Emitter kommt das gleichförmige Feld am Kontakt dazu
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
      // ebenso durch den Kollektor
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
  // Minoritäten als gewichtete Summe positiver Teile, nie als p₀ + Überschuss: in Sperrrichtung ist
  // der Überschuss fast −p₀, die Differenz würde 0 und W_Fp liefe um viele eV weg
  const eBE = Math.exp(Math.min(700, s.UjBE / UT))
  const eBC = Math.exp(Math.min(700, s.UjBC / UT))
  const unit = (v: number) => Math.min(1, Math.max(0, v))
  const exEdgeE = pnE0plain * Math.expm1(Math.min(700, s.UjBE / UT))
  const exEdgeC = s.pnC0 * Math.expm1(Math.min(700, s.UjBC / UT))
  // Minoritäten der Basis an ihren Rändern: n(n + N_B) = n_i²·e^(U/U_T), ohne Differenz gerechnet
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
    // als Differenz der Logarithmen: N_L/10⁻³⁰⁰ liefe über
    pr.WFn[i] = WL - UT * (Math.log(NL) - Math.log(Math.max(n, 1e-300)))
    pr.WFp[i] = WV + UT * (Math.log(NV) - Math.log(Math.max(p, 1e-300)))
    pr.E[i] = E
    pr.phi[i] = -b
    pr.rho[i] = rho
  })
  // dieselbe Raumladung als Kästen: jeder Abschnitt beginnt mit dem Wert von `bAt`, das Feld läuft
  // darin gerade. Beim Durchgriff kann die BE-RLZ über den BC-Übergang hinausreichen: dann aufsteigend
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
  if (key === 'active') {
    // B über I_C an beiden Enden: Rekombination in der BE-RLZ oder starke Injektion. Zuerst, weil es am
    // Arbeitspunkt liegt. Verglichen mit dem Basisstrom des Emitters: j_B selbst wird in der Lawine und
    // durch den Sperrstrom des Kollektors negativ
    if (s.j.rek > cv(c, 'thBLow') * (s.j.pE + s.j.rek + s.j.nE - s.j.nC)) hints.push('lowCurrent')
    else if (s.exE > cv(c, 'thStrong') * prm.NB) hints.push('highCurrent')
    // ebenso die Ausnahme vor der Regel: die Karte zeigt nur die ersten zwei
    if (prm.NB <= prm.NC) hints.push('earlyStrong')
  }
  if (key === 'active' || key === 'saturation') {
    if (s.wB < cv(c, 'thShortBase') * s.LB) hints.push('shortBase')
    else if (s.wB > cv(c, 'thLongBase') * s.LB) hints.push('longBase')
  }
  // Nur was der Emitter selbst injiziert: γ sinkt auch durch die Rekombination in der BE-RLZ (kleines
  // U_BE) und in der Sättigung, daran ist die Dotierung nicht schuld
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
