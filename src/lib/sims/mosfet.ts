// Simulation 4: MOSFET (Abschnitt 12), nFET oder pFET in Silizium, Anreicherung oder Verarmung je
// nach Kanaldotierung. Gerechnet wird in der Konvention des nFET mit p-Substrat; beim pFET gilt die
// Löcherbeweglichkeit, das Substrat ist n-dotiert und alle Spannungen, Ströme und Energien sind
// gespiegelt. Die Parameter U_GS, U_DS, U_BS stehen wie beim nFET. Ströme je µm Kanalweite.
import { cv, type Constants } from '@/lib/constants'
import { drainCurrentSmooth, oxideCapacitance, softF } from '@/lib/physics/devices'
import { bisect } from '@/lib/physics/numeric'
import {
  diffusionConstant,
  fullIonization,
  materialAt,
  mobility,
  type Carrier,
  type MaterialState,
} from '@/lib/physics/semiconductor'
import { emptyProfiles, MOS_UBS, MOS_UGS, type Profiles, type Zone } from '@/lib/sims/common'

/** Kanalweite, auf die sich alle Ströme und Kapazitäten beziehen: 1 µm */
export const WIDTH = 1e-4

export type MosfetParams = {
  type: 'nfet' | 'pfet'
  /** Substratdotierung */
  NA: number
  /** Kanaldotierung; 0 heißt „ohne“ (Anreicherungstyp) */
  NK: number
  dox: number
  L: number
  T: number
  UGS: number
  UDS: number
  UBS: number
  /** Ort des senkrechten Schnitts, Anteil der Kanallänge */
  cut: number
}

export const MOSFET_INITIAL: MosfetParams = {
  type: 'nfet',
  NA: 1e17,
  NK: 0,
  dox: 2.6e-7,
  L: 10e-4,
  T: 300,
  UGS: 1,
  UDS: 1,
  UBS: 0,
  cut: 0.5,
}

type Base = {
  mat: MaterialState
  UT: number
  Cox: number
  phib: number
  phib300: number
  gamma: number
  Ut0: number
  K: number
  muCh: number
  lambda: number
  sigma: number
  Umin: number
}

function base(prm: MosfetParams, c: Constants): Base {
  const mat = materialAt(c, 'Si', prm.T)
  const m300 = materialAt(c, 'Si', 300)
  const q = cv(c, 'q')
  const Cox = oxideCapacitance(c, prm.dox)
  // mit den Majoritäten bei vollständiger Ionisation wie U_D (builtIn): bei Eigenleitung (geänderte
  // Konstanten) geht φ_b gegen 0, statt negativ zu werden, √(2φ_b) bliebe sonst ohne Ergebnis
  const phiOf = (at: MaterialState) => at.UT * (Math.log(fullIonization(at.ni, 0, prm.NA).p) - at.lnNi)
  const phib = phiOf(mat)
  const phib300 = phiOf(m300)
  const gamma = Math.sqrt(2 * q * cv(c, 'eps0') * mat.epsr * prm.NA) / Cox
  const Ut0 = cv(c, 'PhiMH') + phib300 + gamma * Math.sqrt(2 * phib300) - (q * prm.NK * cv(c, 'dK')) / Cox
  const mu0 = prm.type === 'nfet' ? cv(c, 'muChN') : cv(c, 'muChP')
  const muCh = mu0 * (prm.T / 300) ** -cv(c, 'expCh')
  const K = (muCh * Cox * WIDTH) / prm.L
  const lambda = cv(c, 'lambdaL') / prm.L
  const sigma = cv(c, 'sigma0') * Math.exp(-prm.L / cv(c, 'Lsigma'))
  return { mat, UT: mat.UT, Cox, phib, phib300, gamma, Ut0, K, muCh, lambda, sigma, Umin: cv(c, 'Umin') }
}

/** Schwellspannung (S. 301–304, 321) */
export function thresholdOf(b: Base, c: Constants, T: number, UBS: number, UDS: number): number {
  const s = Math.sqrt(Math.max(2 * b.phib300 - UBS, b.Umin))
  return b.Ut0 + b.gamma * (s - Math.sqrt(2 * b.phib300)) - b.sigma * UDS + cv(c, 'cT') * (T - 300)
}

function slopeFactor(b: Base, c: Constants, UBS: number): number {
  return 1 + b.gamma / (2 * Math.sqrt(Math.max(2 * b.phib300 - UBS, b.Umin))) + cv(c, 'mIf')
}

type Channel = { ID: number; Uth: number; a: number; m: number; UDSsat: number; swapped: boolean }

/** Kanalstrom in Durchlassrichtung (U_DS ≥ 0) oder mit vertauschten Anschlüssen */
function channel(b: Base, c: Constants, T: number, UGS: number, UDS: number, UBS: number): Channel {
  if (UDS < 0) {
    const r = channel(b, c, T, UGS - UDS, -UDS, UBS - UDS)
    return { ...r, ID: -r.ID, swapped: true }
  }
  const Uth = thresholdOf(b, c, T, UBS, UDS)
  const m = slopeFactor(b, c, UBS)
  const a = UGS - Uth
  const ID = drainCurrentSmooth(b.K, a, UDS, m, b.UT, b.lambda)
  return { ID, Uth, a, m, UDSsat: Math.max(a, 0), swapped: false }
}

/** Strom einer Substratdiode mit Bahnwiderstand: I = I_S·(e^((U − I·R_B)/U_T) − 1) */
function substrateDiode(c: Constants, b: Base, prm: MosfetParams, U: number): number {
  const q = cv(c, 'q')
  const minority: Carrier = prm.type === 'nfet' ? 'n' : 'p'
  const Dn = diffusionConstant(b.UT, mobility(c, 'Si', minority, prm.NA, prm.T))
  const ni2 = Math.exp(2 * b.mat.lnNi)
  const IS = (q * cv(c, 'AD') * Dn * ni2) / (prm.NA * Math.sqrt(Dn * cv(c, 'tauB')))
  const RB = cv(c, 'RB')
  if (U <= 0) return IS * Math.expm1(U / b.UT)
  // Bisektion über die Spannung am Übergang: eine feste Toleranz im Strom (I_S ≈ 10⁻²⁰ A) wäre
  // viel zu grob. U_j + R_B·I(U_j) = U steigt monoton in U_j.
  const I = (Uj: number) => IS * Math.expm1(Math.min(700, Uj / b.UT))
  const Uj = bisect((x) => x + RB * I(x) - U, 0, U, 1e-12)
  return I(Uj)
}

/** Funktion H(ψ) der Oberflächenladung (Zusatz MOS), ohne Überlauf */
export function hFunction(psi: number, UT: number, twoPhiV: number): number {
  const a = psi + UT * Math.expm1(-psi / UT)
  const ePsi = Math.exp(psi / UT - twoPhiV / UT) - Math.exp(-twoPhiV / UT)
  const bTerm = UT * ePsi - psi * Math.exp(-twoPhiV / UT)
  return Math.max(0, a + bTerm)
}

/** Oberflächenpotential ψ_s aus U_GB − U_FB = ψ_s + sgn(ψ_s)·γ·√H(ψ_s), durch Bisektion */
export function surfacePotential(UGBmFB: number, gamma: number, UT: number, twoPhiV: number): number {
  const f = (psi: number) => psi + Math.sign(psi) * gamma * Math.sqrt(hFunction(psi, UT, twoPhiV)) - UGBmFB
  return bisect(f, -5, Math.max(5, twoPhiV + 5), 1e-9)
}

export type CrossSection = {
  psis: number
  VCB: number
  state: 'accumulation' | 'flatband' | 'depletion' | 'weak' | 'threshold' | 'strong'
  wd: number
  /** Tiefe y in cm, ψ(y), n(y), p(y), Ladung */
  y: Float64Array
  psi: Float64Array
  n: Float64Array
  p: Float64Array
  rho: Float64Array
  /** Energien an der Stelle (W_Fp im Substrat = 0) */
  WL: Float64Array
  WV: Float64Array
  WFn: number
  WFgate: number
  Uox: number
}

/** Was am Bauelement von außen anliegt */
export type Operating = Pick<MosfetParams, 'T' | 'UGS' | 'UDS' | 'UBS'>

export type MosfetState = {
  params: MosfetParams
  sign: number
  mat: MaterialState
  Cox: number
  CoxTotal: number
  phib: number
  /** φ_b bei 300 K: damit rechnet die Schwelle, die Temperatur steckt in c_T */
  phib300: number
  gamma: number
  Ut0: number
  Uth: number
  a: number
  m: number
  S: number
  K: number
  muCh: number
  lambda: number
  sigma: number
  UDSsat: number
  /** Kanalstrom, Substratdioden, Strom am Drain */
  Ich: number
  IBD: number
  IBS: number
  ID: number
  swapped: boolean
  gm: number
  rDS: number
  UFB: number
  /** Feld im Oxid an der Source, Gatestromdichte */
  Eox: number
  jG: number
  dL: number
  /** Kapazitäten je µm Weite */
  CGB: number
  CGS: number
  CGD: number
  CDB: number
  Ciss: number
  Crss: number
  Coss: number
  /** Kanal längs x: U(x), Q_K(x), ψ_s(x) */
  xs: Float64Array
  Ux: Float64Array
  Qx: Float64Array
  psix: Float64Array
  cross: CrossSection | null
  /**
   * Derselbe MOSFET mit anderen Spannungen und anderer Temperatur, ohne Profile: das gezeigte Bild eines
   * Vorgangs liegt zwischen zwei Zuständen, Querschnitt und Abschnürung werden dafür neu gerechnet
   */
  at: (v: Operating) => MosfetState
  tauMain: number
  zones: Zone[]
  profiles: Profiles | null
}

export function evaluateMosfet(
  prm: MosfetParams,
  c: Constants,
  opts: { profiles?: boolean; quick?: boolean } = {},
): MosfetState {
  const b = base(prm, c)
  const q = cv(c, 'q')
  const eps = cv(c, 'eps0') * b.mat.epsr
  const T = prm.T
  const ch = channel(b, c, T, prm.UGS, prm.UDS, prm.UBS)
  const IBD = substrateDiode(c, b, prm, prm.UBS - prm.UDS)
  const IBS = substrateDiode(c, b, prm, prm.UBS)
  const ID = ch.ID - IBD
  const d = 1e-4
  const gm = (channel(b, c, T, prm.UGS + d, prm.UDS, prm.UBS).ID - ch.ID) / d
  const gds = (channel(b, c, T, prm.UGS, prm.UDS + d, prm.UBS).ID - ch.ID) / d
  const UthFwd = thresholdOf(b, c, T, prm.UBS, Math.max(prm.UDS, 0))
  // Flachbandspannung: ψ_s = 2φ_b genau bei U_th(U_BS = 0, U_DS = 0)
  const Uth00 = thresholdOf(b, c, T, 0, 0)
  const UFB = Uth00 - 2 * b.phib - b.gamma * Math.sqrt(hFunction(2 * b.phib, b.UT, 2 * b.phib))
  const UGB = prm.UGS - prm.UBS
  // Kanal längs x (für die Profile)
  const nx = opts.quick || opts.profiles === false ? 0 : 61
  const xs = new Float64Array(nx)
  const Ux = new Float64Array(nx)
  const Qx = new Float64Array(nx)
  const psix = new Float64Array(nx)
  const aEff = (a: number) => softF(a, ch.m, b.UT)
  const UofX = (x: number): number => {
    const fwd = (a: number, UDS: number, xx: number) => {
      const ae = aEff(a)
      const sat = ae
      if (UDS <= sat) return ae - Math.sqrt(Math.max(0, ae * ae - (xx / prm.L) * (2 * ae * UDS - UDS * UDS)))
      const dL = Math.min(prm.L / 2, prm.L * b.lambda * (UDS - sat))
      const Le = prm.L - dL
      if (xx <= Le) return ae - Math.sqrt(Math.max(0, ae * ae - (xx / Le) * (2 * ae * sat - sat * sat)))
      return sat + ((UDS - sat) * (xx - Le)) / dL
    }
    if (prm.UDS >= 0) return fwd(ch.a, prm.UDS, x)
    // vertauscht: U(x) = U_DS + U′(L − x)
    return prm.UDS + fwd(ch.a, -prm.UDS, prm.L - x)
  }
  const sat = aEff(ch.a)
  const dL = prm.UDS > sat ? Math.min(prm.L / 2, prm.L * b.lambda * (prm.UDS - sat)) : 0
  for (let i = 0; i < nx; i++) {
    const x = (prm.L * i) / (nx - 1)
    xs[i] = x
    const U = UofX(x)
    Ux[i] = U
    const ref = prm.UDS >= 0 ? 0 : prm.UDS
    Qx[i] = b.Cox * Math.max(0, aEff(ch.a) - (U - ref))
    psix[i] = surfacePotential(UGB - UFB, b.gamma, b.UT, 2 * b.phib + U - prm.UBS)
  }
  // Querschnitt am Schnitt
  let cross: CrossSection | null = null
  if (!opts.quick) {
    const x = prm.cut * prm.L
    const VCB = UofX(x) - prm.UBS
    cross = crossSection(b, c, prm, UGB, UFB, VCB)
  }
  const psiSource = surfacePotential(UGB - UFB, b.gamma, b.UT, 2 * b.phib - prm.UBS)
  const Uox = UGB - UFB - psiSource
  const Eox = Uox / prm.dox
  const jG =
    cv(c, 'jG0') * (Uox / cv(c, 'UG0')) ** 2 * 10 ** (-(prm.dox - cv(c, 'dox0')) / cv(c, 'ddox'))
  // Kapazitäten je µm Weite (S. 290–296)
  const CoxTotal = b.Cox * WIDTH * prm.L
  const Cov = cv(c, 'Cov')
  const aa = ch.a
  const UDSf = Math.abs(prm.UDS)
  let CGB = 0
  let CGSk = 0
  let CGDk = 0
  if (aa <= 0) {
    // C_ox in Reihe mit der Kapazität des Substrats |dQ/dψ| aus den Löchern und der Verarmungszone:
    // in der Akkumulation geht C_GB gegen C_ox. Ohne die Elektronen der Inversion: ihre Ladung kommt
    // aus Source und Drain, nicht aus dem Substrat.
    const x = psiSource / b.UT
    const slope = Math.abs(x) < 1e-3 ? Math.SQRT1_2 : Math.abs(Math.expm1(-x)) / (2 * Math.sqrt(x + Math.expm1(-x)))
    const Csub = ((b.gamma * CoxTotal) / Math.sqrt(b.UT)) * slope
    CGB = (CoxTotal * Csub) / (CoxTotal + Csub)
  } else if (UDSf < aa) {
    const den = 2 * aa - UDSf
    CGSk = (2 / 3) * CoxTotal * (1 - ((aa - UDSf) / den) ** 2)
    CGDk = (2 / 3) * CoxTotal * (1 - (aa / den) ** 2)
  } else {
    CGSk = (2 / 3) * CoxTotal
  }
  if (prm.UDS < 0) [CGSk, CGDk] = [CGDk, CGSk]
  const CGS = CGSk + Cov
  const CGD = CGDk + Cov
  const UDw = b.UT * (Math.log(cv(c, 'Nwell')) + Math.log(prm.NA) - 2 * b.mat.lnNi)
  const wDrain = Math.sqrt((2 * eps * Math.max(UDw + prm.UDS - prm.UBS, b.Umin)) / (q * prm.NA))
  const CDB = (eps * cv(c, 'AD')) / wDrain
  // Laufzeit durch den Kanal; unter der Schwelle mit einer kleinen Übersteuerung, damit Änderungen
  // gleiten statt zu springen
  const tauMain = (prm.L * prm.L) / (b.muCh * Math.max(aa, 4 * b.UT))
  const s: MosfetState = {
    params: prm,
    sign: prm.type === 'nfet' ? 1 : -1,
    mat: b.mat,
    Cox: b.Cox,
    CoxTotal,
    phib: b.phib,
    phib300: b.phib300,
    gamma: b.gamma,
    Ut0: b.Ut0,
    Uth: ch.swapped ? UthFwd : ch.Uth,
    a: ch.a,
    m: ch.m,
    S: ch.m * b.UT * Math.LN10,
    K: b.K,
    muCh: b.muCh,
    lambda: b.lambda,
    sigma: b.sigma,
    UDSsat: ch.UDSsat,
    Ich: ch.ID,
    IBD,
    IBS,
    ID,
    swapped: ch.swapped,
    gm,
    rDS: gds > 0 ? 1 / gds : Infinity,
    UFB,
    Eox,
    jG,
    dL,
    CGB,
    CGS,
    CGD,
    CDB,
    Ciss: CGS + CGD,
    Crss: CGD,
    Coss: CDB + CGD,
    xs,
    Ux,
    Qx,
    psix,
    cross,
    at: ({ T, UGS, UDS, UBS }) =>
      T === prm.T && UGS === prm.UGS && UDS === prm.UDS && UBS === prm.UBS ? s : evaluateMosfet({ ...prm, T, UGS, UDS, UBS }, c, { profiles: false }),
    tauMain,
    zones: [
      { from: 0, to: 0.25, kind: 'n', share: 0.25 },
      { from: 0.25, to: 0.75, kind: 'p', share: 0.5 },
      { from: 0.75, to: 1, kind: 'n', share: 0.25 },
    ],
    profiles: null,
  }
  if (opts.profiles !== false && !opts.quick) s.profiles = mosfetProfiles(s)
  return s
}

function crossSection(b: Base, c: Constants, prm: MosfetParams, UGB: number, UFB: number, VCB: number): CrossSection {
  const q = cv(c, 'q')
  const eps = cv(c, 'eps0') * b.mat.epsr
  const UT = b.UT
  const twoPhiV = 2 * b.phib + VCB
  const psis = surfacePotential(UGB - UFB, b.gamma, UT, twoPhiV)
  let state: CrossSection['state']
  if (psis < -UT) state = 'accumulation'
  else if (Math.abs(psis) <= UT) state = 'flatband'
  else if (psis < b.phib + VCB) state = 'depletion'
  else if (psis < twoPhiV - UT) state = 'weak'
  else if (Math.abs(psis - twoPhiV) <= UT) state = 'threshold'
  else state = 'strong'
  // Bei 2φ_b + U_CB < 0 (Source oder Drain in Durchlass) bliebe die Wurzel negativ; mit Tiefe 0 wären
  // die Bänder flach, obwohl ψ_s > 0 ist: mindestens die Tiefe zu U_T
  const psiLim = Math.min(psis, Math.max(twoPhiV, UT))
  const wd = psis > 0 ? Math.sqrt((2 * eps * psiLim) / (q * prm.NA)) : 0
  const LD = Math.sqrt((eps * UT) / (q * prm.NA))
  const depth = Math.max(3 * Math.max(wd, 1e-6), 6 * LD, 0.3e-4)
  const ny = 160
  const y = new Float64Array(ny)
  const psi = new Float64Array(ny)
  const n = new Float64Array(ny)
  const p = new Float64Array(ny)
  const rho = new Float64Array(ny)
  const WL = new Float64Array(ny)
  const WV = new Float64Array(ny)
  const NV = b.mat.NV
  const ni2ln = 2 * b.mat.lnNi
  const WVbulk = -UT * Math.log(NV / prm.NA)
  for (let i = 0; i < ny; i++) {
    const yy = (depth * i) / (ny - 1)
    y[i] = yy
    const ps = psis > 0 ? (yy < wd ? psis * (1 - yy / wd) ** 2 : 0) : psis * Math.exp(-yy / LD)
    psi[i] = ps
    p[i] = prm.NA * Math.exp(-ps / UT)
    n[i] = Math.exp(ni2ln - Math.log(prm.NA) + (ps - VCB) / UT)
    rho[i] = q * (p[i] - n[i] - prm.NA)
    WV[i] = WVbulk - ps
    WL[i] = WV[i] + b.mat.Wg
  }
  return {
    psis,
    VCB,
    state,
    wd,
    y,
    psi,
    n,
    p,
    rho,
    WL,
    WV,
    WFn: -VCB,
    WFgate: -UGB,
    Uox: UGB - UFB - psis,
  }
}

/** Profile entlang der Oberfläche (für Bauelement und Linse „Längs“) */
function mosfetProfiles(s: MosfetState): Profiles {
  const n = s.xs.length
  const pr = emptyProfiles(n)
  const UT = s.mat.UT
  for (let i = 0; i < n; i++) {
    pr.x[i] = s.xs[i]
    pr.WL[i] = -s.psix[i] + s.mat.Wg - UT * Math.log(s.mat.NV / s.params.NA)
    pr.WV[i] = pr.WL[i] - s.mat.Wg
    // gegenüber dem Substrat (W_F = 0) liegt der Kanal um U(x) − U_BS, wie im Querschnitt
    pr.WFn[i] = -(s.Ux[i] - s.params.UBS)
    pr.WFp[i] = 0
    pr.phi[i] = s.Ux[i]
    pr.rho[i] = -s.Qx[i]
    pr.n[i] = s.Qx[i]
    pr.p[i] = 0
  }
  return pr
}

/** Fälle (Abschnitt 12, „Fälle“) und Hinweise */
export function detectMosfet(s: MosfetState, c: Constants): { case: string; hints: string[] } {
  const prm = s.params
  const a = s.a
  let key: string
  if (prm.UBS - prm.UDS > cv(c, 'thSubDiode')) key = 'subDiode'
  else if (a <= 0) key = 'cutoff'
  else if (prm.UDS < 0) key = 'swapped'
  else if (prm.UDS >= cv(c, 'thPinchLo') * a && prm.UDS <= cv(c, 'thPinchHi') * a) key = 'pinch'
  else if (prm.UDS < a) key = 'triode'
  else key = 'saturation'
  const hints: string[] = []
  // U_th < 0 gibt es auch heiß und schwach dotiert; der Text meint die Kanaldotierung
  if (prm.NK > 0 && s.Uth < 0) hints.push('depletionType')
  if (s.sigma * Math.abs(prm.UDS) > cv(c, 'thDibl')) hints.push('shortChannel')
  if (prm.UBS !== 0) hints.push('bodyEffect')
  if (Math.abs(s.Eox) > cv(c, 'thEox')) hints.push('oxide')
  if (prm.type === 'pfet') hints.push('pfet')
  if (key === 'triode' || key === 'saturation' || key === 'pinch') {
    // Temperatur-Kreuzungspunkt: I_D ändert sich kaum mit T
    const d = 5
    const up = evaluateMosfet({ ...prm, T: prm.T + d }, c, { quick: true }).Ich
    const dn = evaluateMosfet({ ...prm, T: prm.T - d }, c, { quick: true }).Ich
    const rel = Math.abs((up - dn) / (2 * d * s.Ich))
    if (rel < cv(c, 'thTempCross')) hints.push('tempCross')
    hints.push('interface')
  }
  if (prm.NA >= cv(c, 'thSubHi') || prm.NA <= cv(c, 'thSubLo')) hints.push('substrate')
  if (s.cross && prm.cut > cv(c, 'thCutDrain') && prm.UDS > cv(c, 'thQuasiU') && a > 0) hints.push('quasiFermi')
  return { case: key, hints }
}

/**
 * C(V): Kapazität über U_GB bei U_CB = 0, je Fläche (S. 290). Der Bereich deckt alle Regler ab
 * (U_GS −3…3 V, U_BS −3…0,5 V: U_GB −3,5…6 V).
 */
export function capacitanceCurve(prm: MosfetParams, c: Constants, n = 160, Umin = MOS_UGS.min - MOS_UBS.max, Umax = MOS_UGS.max - MOS_UBS.min) {
  const b = base(prm, c)
  const UT = b.UT
  const twoPhi = 2 * b.phib
  const Uth00 = thresholdOf(b, c, prm.T, 0, 0)
  const UFB = Uth00 - twoPhi - b.gamma * Math.sqrt(hFunction(twoPhi, UT, twoPhi))
  const out: { U: number; C: number }[] = []
  for (let i = 0; i < n; i++) {
    const U = Umin + ((Umax - Umin) * i) / (n - 1)
    const psi = surfacePotential(U - UFB, b.gamma, UT, twoPhi)
    const h = 1e-4
    const Q = (ps: number) => -Math.sign(ps) * b.gamma * b.Cox * Math.sqrt(hFunction(ps, UT, twoPhi))
    const Cs = Math.abs((Q(psi + h) - Q(psi - h)) / (2 * h))
    out.push({ U, C: Cs > 0 ? (b.Cox * Cs) / (b.Cox + Cs) : b.Cox })
  }
  return { points: out, Cox: b.Cox }
}
