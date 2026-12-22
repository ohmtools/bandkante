// Computed as an nFET on a p substrate; for the pFET the carriers swap and `sign` mirrors voltages, currents and
// energies. U_GS, U_DS and U_BS are those of the nFET. Currents are per µm of width.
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

export const WIDTH = 1e-4

export type MosfetParams = {
  type: 'nfet' | 'pfet'
  NA: number
  /** channel doping; 0: none */
  NK: number
  dox: number
  L: number
  T: number
  UGS: number
  UDS: number
  UBS: number
  /** place of the cut, share of the channel length */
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

/** by how much the channel doping lowers U_th */
function channelDopingShift(prm: MosfetParams, c: Constants, Cox: number): number {
  return (cv(c, 'q') * prm.NK * cv(c, 'dK')) / Cox
}

function base(prm: MosfetParams, c: Constants): Base {
  const mat = materialAt(c, 'Si', prm.T)
  const m300 = materialAt(c, 'Si', 300)
  const q = cv(c, 'q')
  const Cox = oxideCapacitance(c, prm.dox)
  // with the majorities of full ionisation like U_D (builtIn): in intrinsic silicon (changed constants) φ_b goes to 0
  // instead of below, where √(2φ_b) has no value
  const phiOf = (at: MaterialState) => at.UT * (Math.log(fullIonization(at.ni, 0, prm.NA).p) - at.lnNi)
  const phib = phiOf(mat)
  const phib300 = phiOf(m300)
  const gamma = Math.sqrt(2 * q * cv(c, 'eps0') * mat.epsr * prm.NA) / Cox
  const Ut0 = cv(c, 'PhiMH') + phib300 + gamma * Math.sqrt(2 * phib300) - channelDopingShift(prm, c, Cox)
  const mu0 = prm.type === 'nfet' ? cv(c, 'muChN') : cv(c, 'muChP')
  const muCh = mu0 * (prm.T / 300) ** -cv(c, 'expCh')
  const K = (muCh * Cox * WIDTH) / prm.L
  const lambda = cv(c, 'lambdaL') / prm.L
  const sigma = cv(c, 'sigma0') * Math.exp(-prm.L / cv(c, 'Lsigma'))
  return { mat, UT: mat.UT, Cox, phib, phib300, gamma, Ut0, K, muCh, lambda, sigma, Umin: cv(c, 'Umin') }
}

/** p. 301–304, 321 */
export function thresholdOf(b: Base, c: Constants, T: number, UBS: number, UDS: number): number {
  const s = Math.sqrt(Math.max(2 * b.phib300 - UBS, b.Umin))
  return b.Ut0 + b.gamma * (s - Math.sqrt(2 * b.phib300)) - b.sigma * UDS + cv(c, 'cT') * (T - 300)
}

function slopeFactor(b: Base, c: Constants, UBS: number): number {
  return 1 + b.gamma / (2 * Math.sqrt(Math.max(2 * b.phib300 - UBS, b.Umin))) + cv(c, 'mIf')
}

type Channel = { ID: number; Uth: number; a: number; m: number; UDSsat: number; swapped: boolean }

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

/** I = I_S·(e^((U − I·R_B)/U_T) − 1) */
function substrateDiode(c: Constants, b: Base, prm: MosfetParams, U: number): number {
  const q = cv(c, 'q')
  const minority: Carrier = prm.type === 'nfet' ? 'n' : 'p'
  const Dn = diffusionConstant(b.UT, mobility(c, 'Si', minority, prm.NA, prm.T))
  const ni2 = Math.exp(2 * b.mat.lnNi)
  const IS = (q * cv(c, 'AD') * Dn * ni2) / (prm.NA * Math.sqrt(Dn * cv(c, 'tauB')))
  const RB = cv(c, 'RB')
  if (U <= 0) return IS * Math.expm1(U / b.UT)
  const I = (Uj: number) => IS * Math.expm1(Math.min(700, Uj / b.UT))
  const Uj = bisect((x) => x + RB * I(x) - U, 0, U, 1e-12)
  return I(Uj)
}

/** H(ψ) of the surface charge ("Zusatz MOS" in the script) */
export function hFunction(psi: number, UT: number, twoPhiV: number): number {
  const a = psi + UT * Math.expm1(-psi / UT)
  const ePsi = Math.exp(psi / UT - twoPhiV / UT) - Math.exp(-twoPhiV / UT)
  const bTerm = UT * ePsi - psi * Math.exp(-twoPhiV / UT)
  return Math.max(0, a + bTerm)
}

/** ψ_s from U_GB − U_FB = ψ_s + sgn(ψ_s)·γ·√H(ψ_s) */
export function surfacePotential(UGBmFB: number, gamma: number, UT: number, twoPhiV: number): number {
  const f = (psi: number) => psi + Math.sign(psi) * gamma * Math.sqrt(hFunction(psi, UT, twoPhiV)) - UGBmFB
  return bisect(f, -5, Math.max(5, twoPhiV + 5), 1e-9)
}

export type CrossSection = {
  psis: number
  VCB: number
  state: 'accumulation' | 'flatband' | 'depletion' | 'weak' | 'threshold' | 'strong'
  wd: number
  /** depth y in cm */
  y: Float64Array
  psi: Float64Array
  n: Float64Array
  p: Float64Array
  rho: Float64Array
  /** eV, 0 at W_Fp in the substrate */
  WL: Float64Array
  WV: Float64Array
  WFn: number
  WFgate: number
  Uox: number
}

export type Operating = Pick<MosfetParams, 'T' | 'UGS' | 'UDS' | 'UBS'>

export type MosfetState = {
  params: MosfetParams
  sign: number
  mat: MaterialState
  Cox: number
  CoxTotal: number
  phib: number
  /** the threshold uses it: its temperature dependence is in c_T */
  phib300: number
  /** smallest voltage under a root of the threshold */
  Umin: number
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
  Ich: number
  IBD: number
  IBS: number
  ID: number
  swapped: boolean
  gm: number
  rDS: number
  UFB: number
  Eox: number
  jG: number
  dL: number
  /** per µm of width */
  CGB: number
  CGS: number
  CGD: number
  CDB: number
  Ciss: number
  Crss: number
  Coss: number
  /** along the channel */
  xs: Float64Array
  Ux: Float64Array
  Qx: Float64Array
  psix: Float64Array
  cross: CrossSection | null
  /** the same MOSFET at other voltages and temperature, without profiles: a frame of a process lies between two states */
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
  // flat band voltage: ψ_s = 2φ_b exactly at U_th(U_BS = 0, U_DS = 0)
  const Uth00 = thresholdOf(b, c, T, 0, 0)
  const UFB = Uth00 - 2 * b.phib - b.gamma * Math.sqrt(hFunction(2 * b.phib, b.UT, 2 * b.phib))
  const UGB = prm.UGS - prm.UBS
  // the drain field bends the bands as far as the gate voltage by which it lowers U_th (DIBL); the oxide keeps U_GB
  const Usurf = UGB - UFB + b.sigma * Math.abs(prm.UDS)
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
    // source and drain swapped: U(x) = U_DS + U′(L − x)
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
    psix[i] = surfacePotential(Usurf, b.gamma, b.UT, 2 * b.phib + U - prm.UBS)
  }
  let cross: CrossSection | null = null
  if (!opts.quick) {
    const x = prm.cut * prm.L
    const VCB = UofX(x) - prm.UBS
    cross = crossSection(b, c, prm, UGB, UFB, Usurf, VCB)
  }
  const psiSource = surfacePotential(Usurf, b.gamma, b.UT, 2 * b.phib - prm.UBS + Math.min(prm.UDS, 0))
  const Uox = UGB - UFB - psiSource
  const Eox = Uox / prm.dox
  const jG =
    cv(c, 'jG0') * (Uox / cv(c, 'UG0')) ** 2 * 10 ** (-(prm.dox - cv(c, 'dox0')) / cv(c, 'ddox'))
  // p. 290–296
  const CoxTotal = b.Cox * WIDTH * prm.L
  const Cov = cv(c, 'Cov')
  const aa = ch.a
  const UDSf = Math.abs(prm.UDS)
  let CGB = 0
  let CGSk = 0
  let CGDk = 0
  if (aa <= 0) {
    // C_ox in series with |dQ/dψ| of the holes and the depletion zone: in accumulation C_GB goes to C_ox. Without the
    // electrons of the inversion, whose charge comes from source and drain, not from the substrate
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
  const tauMain = (prm.L * prm.L) / (b.muCh * Math.max(aa, 4 * b.UT))
  const s: MosfetState = {
    params: prm,
    sign: prm.type === 'nfet' ? 1 : -1,
    mat: b.mat,
    Cox: b.Cox,
    CoxTotal,
    phib: b.phib,
    phib300: b.phib300,
    Umin: b.Umin,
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

function crossSection(b: Base, c: Constants, prm: MosfetParams, UGB: number, UFB: number, Usurf: number, VCB: number): CrossSection {
  const q = cv(c, 'q')
  const eps = cv(c, 'eps0') * b.mat.epsr
  const UT = b.UT
  const twoPhiV = 2 * b.phib + VCB
  const psis = surfacePotential(Usurf, b.gamma, UT, twoPhiV)
  let state: CrossSection['state']
  if (psis < -UT) state = 'accumulation'
  else if (Math.abs(psis) <= UT) state = 'flatband'
  else if (psis < b.phib + VCB) state = 'depletion'
  else if (psis < twoPhiV - UT) state = 'weak'
  else if (Math.abs(psis - twoPhiV) <= UT) state = 'threshold'
  else state = 'strong'
  // With 2φ_b + U_CB < 0 (source or drain in forward) the root would be negative, and depth 0 would flatten the bands
  // although ψ_s > 0: at least the depth of U_T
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

function mosfetProfiles(s: MosfetState): Profiles {
  const n = s.xs.length
  const pr = emptyProfiles(n)
  const UT = s.mat.UT
  for (let i = 0; i < n; i++) {
    pr.x[i] = s.xs[i]
    pr.WL[i] = -s.psix[i] + s.mat.Wg - UT * Math.log(s.mat.NV / s.params.NA)
    pr.WV[i] = pr.WL[i] - s.mat.Wg
    // W_F of the substrate is 0, the channel lies U(x) − U_BS above it
    pr.WFn[i] = -(s.Ux[i] - s.params.UBS)
    pr.WFp[i] = 0
    pr.phi[i] = s.Ux[i]
    pr.rho[i] = -s.Qx[i]
    pr.n[i] = s.Qx[i]
    pr.p[i] = 0
  }
  return pr
}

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
  // hot and lightly doped, U_th < 0 even without the channel doping the text means
  const UthUndoped = s.Uth + channelDopingShift(prm, c, s.Cox)
  if (s.Uth < 0 && UthUndoped >= 0) hints.push('depletionType')
  if (s.sigma * Math.abs(prm.UDS) > cv(c, 'thDibl')) hints.push('shortChannel')
  if (prm.UBS !== 0) hints.push('bodyEffect')
  if (Math.abs(s.Eox) > cv(c, 'thEox')) hints.push('oxide')
  if (prm.type === 'pfet') hints.push('pfet')
  if (key === 'triode' || key === 'saturation' || key === 'pinch') {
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

/** Per area over U_GB at U_CB = 0 (p. 290); the default range covers all sliders */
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
