// p on the left, n on the right, U > 0 is forward. Currents in A/cm². Depletion approximation and Shockley with
// any widths and strong injection; only series resistance, self-heating and light are solved numerically.
import { cv, type Constants, type Material } from '@/lib/constants'
import { diffusionSteady, makeGrid } from '@/lib/physics/diffusion'
import { rlzCurrent, schottkySaturation, tunnelCurrent } from '@/lib/physics/devices'
import { bisect, expClamp } from '@/lib/physics/numeric'
import {
  breakdown,
  builtIn,
  debyeLength,
  depletion,
  type Depletion,
  diffusionConstant,
  diffusionLength,
  diffusionWidth,
  effectiveLength,
  fullIonization,
  injectedExcess,
  junctionCapacitance,
  lifetime,
  materialAt,
  mobility,
  sinhProfile,
  wavelength,
  type Breakdown,
  type MaterialState,
} from '@/lib/physics/semiconductor'
import { emptyProfiles, type Profiles, type Zone } from '@/lib/sims/common'

/** share of a region's width that stays neutral even when punched through */
const MIN_NEUTRAL = 0.01

export type JunctionParams = {
  material: Material
  NA: number
  ND: number
  /** cm */
  Wp: number
  Wn: number
  tau0: number
  /** metal instead of the p region (Schottky) */
  metal: boolean
  T: number
  U: number
  /** 0 to 1 */
  light: number
  /** eV */
  hnu: number
  /** centre of the light cone, share of the whole length */
  lamp: number
}

export const JUNCTION_INITIAL: JunctionParams = {
  material: 'Si',
  NA: 1e18,
  ND: 4.5e14,
  Wp: 300e-4,
  Wn: 300e-4,
  tau0: 10e-6,
  metal: false,
  T: 300,
  U: 0,
  light: 0,
  hnu: 1.5,
  lamp: 0.5,
}

export type Side = {
  N: number
  major0: number
  minor0: number
  muMinor: number
  muMajor: number
  D: number
  tau: number
  L: number
  wNeutral: number
  /** width the minorities diffuse across (diffusionWidth) */
  wDiff: number
  /** minorities at the edge of the depletion zone */
  excess: number
  /** of the minorities, positive in forward */
  jDiff: number
}

export type JunctionCurrents = {
  /** electrons into the p region, holes into the n region */
  diffP: number
  diffN: number
  /** Schottky: thermionic emission of the electrons over the barrier, else 0 */
  therm: number
  rlz: number
  breakdown: number
  tunnel: number
  photo: number
  total: number
}

export type JunctionState = {
  params: JunctionParams
  mat: MaterialState
  /** n_i at the ambient temperature */
  niAmbient: number
  /** junction temperature with self-heating */
  Tj: number
  runaway: boolean
  UD: number
  /** at the junction, behind the series resistance */
  Uj: number
  /** U_D − U_j, at least 1 mV: Shockley no longer holds beyond */
  barrier: number
  w: number
  wp: number
  wn: number
  Emax: number
  /** punch-through: the depletion zone reaches a contact, where a uniform field (Ep0, En0) carries the rest */
  reach: boolean
  Ep0: number
  En0: number
  Cs: number
  /** saturation current density of the diffusion */
  js: number
  p: Side
  n: Side
  j: JunctionCurrents
  R: number
  br: Breakdown
  Neff: number
  jP: number
  /** per area */
  gd: number
  rd: number
  CD: number
  /** storage time C′_D/g′_d that sets the frequency roll-off: mean of the sides, weighted by their diffusion conductance */
  tauD: number
  lightOn: boolean
  /** share of the length */
  coneHalf: number
  /** open circuit voltage under light, else NaN */
  Uoc: number
  /** cm */
  lambda: number
  tauMain: number
  zones: Zone[]
  profiles: Profiles | null
}

type Env = {
  c: Constants
  prm: JunctionParams
  mat: MaterialState
  q: number
}

export function lightGeneration(c: Constants, prm: JunctionParams, Wg: number) {
  const len = prm.Wp + prm.Wn
  const half = (cv(c, 'coneJunction') * len) / 2
  const center = prm.lamp * len
  const g0 = prm.light > 0 && prm.hnu >= Wg ? cv(c, 'gmaxJunction') * prm.light : 0
  return { g0, from: center - half, to: center + half, at: (x: number) => (Math.abs(x - center) <= half ? g0 : 0) }
}

function sideAt(env: Env, kind: 'p' | 'n', Tm: number, w: number, Uj: number): Side {
  const { c, prm } = env
  const mat = Tm === env.mat.T ? env.mat : materialAt(c, prm.material, Tm)
  const N = kind === 'p' ? prm.NA : prm.ND
  const width = kind === 'p' ? prm.Wp : prm.Wn
  const eq = kind === 'p' ? fullIonization(mat.ni, 0, N) : fullIonization(mat.ni, N, 0)
  const major0 = kind === 'p' ? eq.p : eq.n
  const minor0 = kind === 'p' ? eq.n : eq.p
  const muMinor = mobility(c, prm.material, kind === 'p' ? 'n' : 'p', N, Tm)
  const muMajor = mobility(c, prm.material, kind === 'p' ? 'p' : 'n', N, Tm)
  const D = diffusionConstant(mat.UT, muMinor)
  const tau = lifetime(c, prm.tau0, N)
  const L = diffusionLength(D, tau)
  const wNeutral = Math.max(width - w, MIN_NEUTRAL * width)
  // keeps the current growing with the voltage in strong injection too, where it only rises as e^(U/2U_T)
  const wDiff = diffusionWidth(wNeutral, width, debyeLength(c, mat.epsr, mat.UT, major0))
  const excess = injectedExcess(mat.ni, N, Uj, mat.UT)
  const jDiff = (env.q * D * excess) / effectiveLength(wDiff, L)
  return { N, major0, minor0, muMinor, muMajor, D, tau, L, wNeutral, wDiff, excess, jDiff }
}

type Inner = {
  mat: MaterialState
  UD: number
  w: number
  wp: number
  wn: number
  dep: Depletion
  p: Side
  n: Side
  j: JunctionCurrents
  js: number
  br: Breakdown
  jP: number
}

/** Uj: voltage at the junction, Tm: its temperature */
function currentsAt(env: Env, Uj: number, Tm: number): Inner {
  const { c, prm, q } = env
  const mat = Tm === env.mat.T ? env.mat : materialAt(c, prm.material, Tm)
  const UT = mat.UT
  let UD: number
  if (prm.metal) {
    const n0 = fullIonization(mat.ni, prm.ND, 0).n
    UD = Math.max(cv(c, 'PhiB', prm.material) - UT * Math.log(mat.NL / n0), 1e-3)
  } else UD = builtIn(UT, prm.NA, prm.ND, mat.ni, mat.lnNi)
  const room = 1 - MIN_NEUTRAL
  const dep = prm.metal ? depletion(c, mat.epsr, UD, Uj, 0, prm.ND, 0, room * prm.Wn) : depletion(c, mat.epsr, UD, Uj, prm.NA, prm.ND, room * prm.Wp, room * prm.Wn)
  const { w, wa: wp, wb: wn } = dep
  const env2 = { ...env, mat }
  const p = sideAt(env2, 'p', Tm, wp, Uj)
  const n = sideAt(env2, 'n', Tm, wn, Uj)
  let diffP = 0
  const diffN = n.jDiff
  let js = (q * n.D * n.minor0) / effectiveLength(n.wDiff, n.L)
  let therm = 0
  if (prm.metal) {
    const jsS = schottkySaturation(cv(c, 'Astar', prm.material), Tm, cv(c, 'PhiB', prm.material), UT)
    therm = jsS * Math.expm1(Math.min(700, Uj / UT))
    js += jsS
  } else {
    diffP = p.jDiff
    js += (q * p.D * p.minor0) / effectiveLength(p.wDiff, p.L)
  }
  const tauR = lifetime(c, prm.tau0, prm.metal ? prm.ND : Math.min(prm.NA, prm.ND))
  const rlz = rlzCurrent(q, mat.ni, w, tauR, Uj, UT)
  const NAe = prm.metal ? Infinity : prm.NA
  const Neff = prm.metal ? prm.ND : (prm.NA * prm.ND) / (prm.NA + prm.ND)
  const br = breakdown(c, mat.Wg, NAe === Infinity ? 1e30 : NAe, prm.ND, Tm)
  let jbr = 0
  if (Uj < 0) {
    const base = Math.abs(diffP + diffN + rlz + therm)
    const x = Math.abs(Uj) / br.U
    const d = 1 - x ** cv(c, 'expAval')
    // unbounded at U_BR: the series resistance limits the current. Beyond, the bisection only needs the sign; a smaller
    // bound would itself limit the current in GaAs and GaN (tiny n_i)
    const M1 = d > 0 ? 1 / d - 1 : 1e200
    const aval = M1 * Math.max(base, 1e-30)
    // minus the value at U = 0, else the current would jump there
    const Us = cv(c, 'UsZener')
    const zener = cv(c, 'jZener') * (expClamp((Math.abs(Uj) - br.U) / Us) - Math.exp(-br.U / Us))
    jbr = -(br.avalanche * aval + (1 - br.avalanche) * zener)
  }
  const tun = prm.metal ? { jT: 0, jP: 0 } : tunnelCurrent(c, Neff, Uj)
  const photo = photoCurrent(env2, p, n)
  const total = diffP + diffN + therm + rlz + jbr + tun.jT + photo
  return {
    mat,
    UD,
    w,
    wp,
    wn,
    dep,
    p,
    n,
    js,
    br,
    jP: tun.jP,
    j: { diffP, diffN, therm, rlz, breakdown: jbr, tunnel: tun.jT, photo, total },
  }
}

/** From the left contact, never beyond the contacts */
export function depletionEdges(prm: JunctionParams, p: Side, n: Side): [number, number] {
  return [p.wNeutral, prm.Wp + prm.Wn - n.wNeutral]
}

/** j_ph = −q·∫g·η dx (p. 140, 179): every pair in the depletion zone counts, elsewhere those that reach it */
function photoCurrent(env: Env, p: Side, n: Side): number {
  const { c, prm, q } = env
  const lg = lightGeneration(c, prm, env.mat.Wg)
  if (lg.g0 === 0) return 0
  const [edgeP, edgeN] = depletionEdges(prm, p, n)
  const overlap = (a: number, b: number) => Math.max(0, Math.min(b, lg.to) - Math.max(a, lg.from))
  let collected = overlap(edgeP, edgeN)
  // η(d) = sinh((W′ − d)/L)/sinh(W′/L), integrated over d
  const etaInt = (d1: number, d2: number, Wn: number, L: number) => {
    if (d2 <= d1) return 0
    const r = Wn / L
    if (r > 20) return L * (Math.exp(-d1 / L) - Math.exp(-d2 / L))
    return (L * (Math.cosh((Wn - d1) / L) - Math.cosh((Wn - d2) / L))) / Math.sinh(r)
  }
  if (!prm.metal) {
    const x1 = Math.max(edgeP - p.wNeutral, lg.from)
    const x2 = Math.min(edgeP, lg.to)
    if (x2 > x1) collected += etaInt(edgeP - x2, edgeP - x1, p.wNeutral, p.L)
  }
  const x1 = Math.max(edgeN, lg.from)
  const x2 = Math.min(edgeN + n.wNeutral, lg.to)
  if (x2 > x1) collected += etaInt(x1 - edgeN, x2 - edgeN, n.wNeutral, n.L)
  return -q * lg.g0 * collected
}

function seriesResistance(env: Env, inner: Inner): number {
  const { prm, q } = env
  const res = (s: Side) => {
    const injected = prm.metal ? 0 : Math.max(0, s.excess) * Math.min(1, s.L / s.wNeutral) * 0.5
    const sigma = q * ((s.major0 + injected) * s.muMajor + (s.minor0 + injected) * s.muMinor)
    return s.wNeutral / sigma
  }
  return (prm.metal ? 0 : res(inner.p)) + res(inner.n)
}

/** U = U_j + j·R */
function solveJunction(env: Env, Tm: number): { Uj: number; inner: Inner; R: number } {
  const U = env.prm.U
  const at = (Uj: number) => currentsAt(env, Uj, Tm)
  // pn: R at a reference point just below U_D. Schottky: nothing is injected, R only follows the neutral width at U_j;
  // taken at U it would outgrow the current where a thin region opens, and the characteristic would fall
  const Rref = env.prm.metal ? NaN : seriesResistance(env, at(Math.min(U, 0.9 * builtIn(env.mat.UT, env.prm.NA, env.prm.ND, env.mat.ni, env.mat.lnNi))))
  const Rat = (i: Inner) => (env.prm.metal ? seriesResistance(env, i) : Rref)
  const span = Math.abs(U) + 1
  const f = (Uj: number) => {
    const i = at(Uj)
    return Uj + Rat(i) * i.j.total - U
  }
  let Uj = bisect(f, -span, span, 1e-9)
  let inner = at(Uj)
  let R = Rat(inner)
  // In avalanche the current is so steep in U_j that 1 nV leaves it arbitrary: refine U_j and take the current from
  // the drop across the series resistance
  if (Uj < 0 && inner.br.avalanche > 0 && Math.abs(Uj + R * inner.j.total - U) > 1e-8) {
    Uj = bisect(f, Uj - 2e-9, Uj + 2e-9, 1e-12)
    inner = at(Uj)
    R = Rat(inner)
    const total = (U - Uj) / R
    const j = inner.j
    inner.j = { ...j, breakdown: total - (j.diffP + j.diffN + j.therm + j.rlz + j.tunnel + j.photo), total }
  }
  return { Uj, inner, R }
}

/** `quick`: only currents and case (for the map) */
export function evaluateJunction(
  prm: JunctionParams,
  c: Constants,
  opts: { profiles?: boolean; quick?: boolean } = {},
): JunctionState {
  const mat = materialAt(c, prm.material, prm.T)
  const env: Env = { c, prm, mat, q: cv(c, 'q') }
  let Tj = prm.T
  let runaway = false
  let sol = solveJunction(env, Tj)
  if (prm.U < 0) {
    // T_j = T + R_th·|U·j|
    const Rth = cv(c, 'Rth')
    const dTmax = cv(c, 'dTmax')
    const heat = (Tm: number) => {
      const i = currentsAt(env, prm.U, Tm).j
      return prm.T + Rth * Math.abs(prm.U * (i.diffP + i.diffN + i.therm + i.rlz)) - Tm
    }
    // the first change of sign while warming up is the stable solution
    let lo = prm.T
    const flo = heat(lo)
    let found = flo <= 1e-3
    if (found) Tj = prm.T + Math.max(0, flo)
    if (!found) {
      const steps = 60
      for (let k = 1; k <= steps; k++) {
        const Tm = prm.T + (dTmax * k) / steps
        const fm = heat(Tm)
        if (fm <= 0) {
          Tj = bisect(heat, lo, Tm, 1e-6)
          found = true
          break
        }
        lo = Tm
      }
      if (!found) {
        runaway = true
        Tj = prm.T + dTmax
      }
    }
    if (Tj !== prm.T) sol = solveJunction(env, Tj)
  }
  const { Uj, inner, R } = sol
  const m2 = inner.mat
  const q = env.q
  const Emax = inner.dep.Emax
  const Cs = junctionCapacitance(c, m2.epsr, inner.w)
  const dU = 1e-4
  const jAt = (U: number) => {
    const e2 = { ...env, prm: { ...prm, U } }
    return solveJunction(e2, Tj).inner.j.total
  }
  const j0 = inner.j.total
  const gd = opts.quick ? NaN : (jAt(prm.U + dU) - j0) / dU
  // C_D = τ·g_d per side (p. 154–157); a short region stores only the triangle up to the contact, W′²/(2D) instead of τ
  const UT = m2.UT
  // the derivative of `injectedExcess`: from strong injection on the excess rises only as e^(U/2U_T)
  const dExcess = (s: Side) => ((s.minor0 + s.excess) * (s.major0 + s.excess)) / (s.major0 + s.minor0 + 2 * s.excess) / UT
  const gDiff = (s: Side) => Math.max(0, (q * s.D * dExcess(s)) / effectiveLength(s.wDiff, s.L))
  const tauQ = (s: Side) => s.tau * Math.tanh(s.wDiff / s.L) * Math.tanh(s.wDiff / (2 * s.L))
  const CD = prm.metal ? tauQ(inner.n) * gDiff(inner.n) : tauQ(inner.p) * gDiff(inner.p) + tauQ(inner.n) * gDiff(inner.n)
  const gDiffSum = prm.metal ? gDiff(inner.n) : gDiff(inner.p) + gDiff(inner.n)
  const tauD = gDiffSum > 0 ? CD / gDiffSum : tauQ(inner.n)
  const lightOn = lightGeneration(c, prm, m2.Wg).g0 > 0
  let Uoc = NaN
  if (lightOn && inner.j.photo < 0 && !opts.quick) {
    Uoc = bisect((U) => currentsAt(env, U, prm.T).j.total, 0, junctionMaxU(m2.Wg) * 1.2, 1e-6)
  }
  const tauMain = lifetime(c, prm.tau0, prm.metal ? prm.ND : Math.min(prm.NA, prm.ND))
  const [edgeP, edgeN] = depletionEdges(prm, inner.p, inner.n)
  const zones: Zone[] = [
    { from: 0, to: Math.max(edgeP, inner.p.wNeutral), kind: prm.metal ? 'metal' : 'p', share: 0 },
    { from: edgeP, to: edgeN, kind: 'rlz', share: 0 },
    { from: edgeN, to: prm.Wp + prm.Wn, kind: 'n', share: 0 },
  ]
  const state: JunctionState = {
    params: prm,
    mat: m2,
    niAmbient: mat.ni,
    Tj,
    runaway,
    UD: inner.UD,
    Uj,
    barrier: Math.max(inner.UD - Uj, 1e-3),
    w: inner.w,
    wp: inner.wp,
    wn: inner.wn,
    Emax,
    reach: inner.dep.reach,
    Ep0: inner.dep.Ea0,
    En0: inner.dep.Eb0,
    Cs,
    js: inner.js,
    p: inner.p,
    n: inner.n,
    j: inner.j,
    R,
    br: inner.br,
    Neff: prm.metal ? prm.ND : (prm.NA * prm.ND) / (prm.NA + prm.ND),
    jP: inner.jP,
    gd,
    rd: 1 / gd,
    CD,
    tauD,
    lightOn,
    coneHalf: cv(c, 'coneJunction') / 2,
    Uoc,
    lambda: wavelength(c, m2.Wg),
    tauMain,
    zones,
    profiles: null,
  }
  if (opts.profiles !== false && !opts.quick) state.profiles = junctionProfiles(state, c)
  return state
}

export function junctionMaxU(Wg: number): number {
  return Wg <= 1.2 ? 1 : 1.05 * Wg
}

/** Minorities, steady state, with light */
export function neutralExcess(
  c: Constants,
  s: JunctionState,
  side: 'p' | 'n',
  edgeValue?: number,
): { x: Float64Array; ex: Float64Array } {
  const prm = s.params
  const sd = side === 'p' ? s.p : s.n
  const len = sd.wNeutral
  const lg = lightGeneration(c, prm, s.mat.Wg)
  const x = makeGrid(len, Math.min(sd.L, len))
  const edge = edgeValue ?? sd.excess
  // local coordinate: 0 at the edge of the depletion zone, len at the contact
  const toReal = (xi: number) => (side === 'p' ? len - xi : prm.Wp + prm.Wn - len + xi)
  let ex: Float64Array
  if (lg.g0 > 0) {
    const g = x.map((xi) => lg.at(toReal(xi)))
    ex = diffusionSteady(x, { D: sd.D, v: 0, tau: sd.tau, g }, { kind: 'value', value: edge }, { kind: 'value', value: 0 })
  } else {
    ex = x.map((xi) => sinhProfile(edge, 0, len, sd.L, xi))
  }
  return { x, ex }
}

function junctionProfiles(s: JunctionState, c: Constants): Profiles {
  const prm = s.params
  const per = 160
  const nR = 120
  const total = per * 2 + nR
  const pr = emptyProfiles(total)
  const UT = s.mat.UT
  const q = cv(c, 'q')
  const eps = cv(c, 'eps0') * s.mat.epsr
  const [edgeP, edgeN] = depletionEdges(prm, s.p, s.n)
  const exP = prm.metal ? null : neutralExcess(c, s, 'p')
  const exN = neutralExcess(c, s, 'n')
  const NL = s.mat.NL
  const NV = s.mat.NV
  // W_F = 0 in the neutral p region
  const pp0 = prm.metal ? NV : s.p.major0
  const WVp = -UT * Math.log(NV / pp0)
  const WLp = WVp + s.mat.Wg
  const barrier = Math.max(s.barrier, 1e-3)
  const lnNL = Math.log(NL)
  const lnNV = Math.log(NV)
  const sampleLn = (k: number, x: number, lnN: number, lnP: number, psi: number, E: number, rho: number) => {
    pr.x[k] = x
    pr.n[k] = Math.exp(lnN)
    pr.p[k] = Math.exp(lnP)
    pr.WL[k] = WLp - psi
    pr.WV[k] = WLp - psi - s.mat.Wg
    pr.WFn[k] = pr.WL[k] - UT * (lnNL - lnN)
    pr.WFp[k] = pr.WV[k] + UT * (lnNV - lnP)
    pr.E[k] = E
    pr.phi[k] = psi
    pr.rho[k] = rho
  }
  const sample = (k: number, x: number, n: number, p: number, psi: number, E: number, rho: number) =>
    sampleLn(k, x, Math.log(Math.max(n, 1e-300)), Math.log(Math.max(p, 1e-300)), psi, E, rho)
  // In reverse minor0·e^(U_j/U_T) at the edge, where minor0 + excess would cancel to 0; through ln n_i, since n_i²
  // itself is 0 with k or q at their limits
  const lnMinor = (sd: Side, ex: number) =>
    Math.max(Math.log(Math.max(sd.minor0 + ex, 0)), 2 * s.mat.lnNi - Math.log(sd.major0) + Math.min(0, s.Uj) / UT)
  const WFmetal = WLp - barrier - UT * Math.log(NL / s.n.major0) - s.Uj
  for (let i = 0; i < per; i++) {
    const x = (edgeP * i) / per
    if (exP) {
      const local = edgeP - x
      const ex = interpLocal(exP.x, exP.ex, local)
      sampleLn(i, x, lnMinor(s.p, ex), Math.log(s.p.major0 + ex), 0, 0, 0)
    } else {
      sample(i, x, 0, 0, 0, 0, 0)
      pr.n[i] = 0
      pr.p[i] = 0
      pr.WFn[i] = WFmetal
      pr.WFp[i] = WFmetal
    }
  }
  const nEdgeN = s.n.major0 + s.n.excess
  const pEdgeP = prm.metal ? 0 : s.p.major0 + s.p.excess
  for (let i = 0; i < nR; i++) {
    const x = edgeP + ((edgeN - edgeP) * i) / (nR - 1)
    const xr = x - prm.Wp
    let psi: number
    let E: number
    let rho: number
    if (xr < 0) {
      const d = Math.max(0, xr + s.wp)
      psi = s.Ep0 * d + ((q * prm.NA) / (2 * eps)) * d * d
      E = -(s.Ep0 + ((q * prm.NA) / eps) * d)
      rho = -q * prm.NA
    } else {
      const d = Math.max(0, s.wn - xr)
      psi = barrier - s.En0 * d - ((q * prm.ND) / (2 * eps)) * d * d
      E = -(s.En0 + ((q * prm.ND) / eps) * d)
      rho = q * prm.ND
    }
    const lnN = Math.log(nEdgeN) - (barrier - psi) / UT
    const lnP = prm.metal ? lnMinor(s.n, s.n.excess) + (barrier - psi) / UT : Math.log(pEdgeP) - psi / UT
    sampleLn(per + i, x, lnN, lnP, psi, E, rho)
  }
  for (let i = 0; i < per; i++) {
    const x = edgeN + (s.n.wNeutral * (i + 1)) / per
    // exactly 0 at the contact, even where rounding puts x − edgeN just before it
    const ex = i === per - 1 ? 0 : interpLocal(exN.x, exN.ex, x - edgeN)
    sampleLn(per + nR + i, x, Math.log(s.n.major0 + ex), lnMinor(s.n, ex), barrier, 0, 0)
  }
  pr.blocks = [
    ...(prm.metal ? [] : [{ x0: edgeP, x1: prm.Wp, rho: -q * prm.NA, E0: -s.Ep0, E1: -s.Emax }]),
    { x0: prm.Wp, x1: edgeN, rho: q * prm.ND, E0: -s.Emax, E1: -s.En0 },
  ]
  return pr
}

function interpLocal(xs: Float64Array, ys: Float64Array, x: number): number {
  const n = xs.length
  if (x <= xs[0]) return ys[0]
  if (x >= xs[n - 1]) return ys[n - 1]
  const h = xs[1] - xs[0]
  const i = Math.min(n - 2, Math.floor(x / h))
  const t = (x - xs[i]) / h
  return ys[i] + t * (ys[i + 1] - ys[i])
}

/** Light (direct gap) or heat of the junction, 0 to 1 by the logarithm of the recombining current */
export function glowStrength(s: JunctionState): number {
  const rec = s.j.diffP + s.j.diffN + s.j.rlz
  return s.params.U > 0.08 && rec > 1e-6 ? Math.min(1, Math.log10(rec / 1e-6) / 6) : 0
}

export function detectJunction(s: JunctionState, c: Constants): { case: string; hints: string[] } {
  const prm = s.params
  const U = prm.U
  const thEq = cv(c, 'thEq')
  const minN = prm.metal ? prm.ND : Math.min(prm.NA, prm.ND)
  let key: string
  const forwardOther = s.j.diffP + s.j.diffN + s.j.rlz
  if (s.niAmbient > cv(c, 'thVanish') * minN) key = 'vanish'
  else if (s.runaway) key = 'thermal'
  // just before U_BR, so that the mark on the slider (exactly U_BR) already shows breakdown
  else if (U < -s.br.U * (1 - 1e-4)) key = s.br.avalanche === 0 ? 'zener' : s.br.avalanche === 1 ? 'avalanche' : 'zenerAvalanche'
  else if (s.lightOn && U <= 0) key = 'photodiode'
  else if (s.lightOn && U > 0 && s.j.total < 0) key = 'solar'
  else if (Math.abs(U) <= thEq) key = 'equilibrium'
  else if (U < -thEq) key = 'reverse'
  else if (!prm.metal && s.j.tunnel > forwardOther && s.Neff > cv(c, 'thTunnelN')) key = 'tunnel'
  else if (prm.metal) key = 'schottky'
  else if (s.n.excess > cv(c, 'thStrong') * prm.ND || s.p.excess > cv(c, 'thStrong') * prm.NA) key = 'strong'
  else if (s.j.rlz > s.j.diffP + s.j.diffN) key = 'recombination'
  else key = 'ideal'

  const hints: string[] = []
  if ((key === 'reverse' || key === 'photodiode') && !prm.metal) {
    hints.push(Math.abs(s.j.rlz) > Math.abs(s.j.diffP + s.j.diffN) ? 'reverseGen' : 'reverseDiff')
  }
  if (U > thEq && !prm.metal && !['tunnel'].includes(key)) hints.push(s.mat.material === 'GaAs' || s.mat.material === 'GaN' ? 'led' : 'heat')
  if (!prm.metal) {
    const ratio = prm.NA / prm.ND
    if (ratio >= cv(c, 'thAsym') || 1 / ratio >= cv(c, 'thAsym')) hints.push('asymmetric')
  }
  if (Math.abs(U) > thEq && !prm.metal && (U < 0 || s.CD > s.Cs)) hints.push(U > 0 ? 'capForward' : 'capReverse')
  // the lower doped side carries the current
  const side = prm.metal || prm.ND <= prm.NA ? s.n : s.p
  if (side.wNeutral < cv(c, 'thShort') * side.L) {
    // at the metal the majorities carry the current, whatever the width
    if (!prm.metal) hints.push('shortRegion')
  } else if (side.wNeutral > cv(c, 'thLong') * side.L) hints.push('longRegion')
  if (Math.abs(prm.T - 300) > cv(c, 'thTempDev') && key !== 'thermal') hints.push('temperature')
  return { case: key, hints }
}
