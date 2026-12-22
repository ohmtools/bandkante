import { cv, type Constants, type Material } from '@/lib/constants'
import { diffusionSteady, makeGrid } from '@/lib/physics/diffusion'
import { interp } from '@/lib/physics/numeric'
import {
  diffusionConstant,
  diffusionLength,
  driftVelocity,
  lifetime,
  materialAt,
  mobility,
  neutrality,
  type MaterialState,
  type Neutral,
} from '@/lib/physics/semiconductor'
import { emptyProfiles, type Profiles, type Zone } from '@/lib/sims/common'

export type CrystalParams = {
  material: Material
  /** cm⁻³; 0: none */
  ND: number
  NA: number
  /** cm */
  length: number
  tau0: number
  T: number
  U: number
  light: number
  hnu: number
  /** centre of the light cone, share of the length */
  lamp: number
}

export const CRYSTAL_INITIAL: CrystalParams = {
  material: 'Si',
  ND: 1e16,
  NA: 0,
  length: 300e-4,
  tau0: 10e-6,
  T: 300,
  U: 0,
  light: 0,
  hnu: 1.5,
  lamp: 0.5,
}

export type CrystalState = {
  params: CrystalParams
  mat: MaterialState
  eq: Neutral
  /** share of the prevailing impurities */
  ionized: number
  mun: number
  mup: number
  Dn: number
  Dp: number
  tau: number
  /** ambipolar diffusion length */
  L: number
  E: number
  vn: number
  vp: number
  sigma: number
  jDriftN: number
  jDriftP: number
  j: number
  lightOn: boolean
  /** share of the length */
  coneHalf: number
  g0: number
  /** n′ = p′ on the grid */
  grid: Float64Array | null
  excess: Float64Array | null
  maxExcess: number
  meanExcess: number
  /** ambipolar mobility at the excess under light and at the field E */
  muAmbi: number
  q: number
  majority0: number
  minority0: number
  tauMain: number
  zones: Zone[]
  profiles: Profiles | null
}

export function evaluateCrystal(
  prm: CrystalParams,
  c: Constants,
  opts: { profiles?: boolean; quick?: boolean } = {},
): CrystalState {
  const mat = materialAt(c, prm.material, prm.T)
  const eq = neutrality(c, mat, prm.ND, prm.NA)
  const N = prm.ND + prm.NA
  const q = cv(c, 'q')
  const insulator = prm.material === 'SiO2'
  const ionized =
    prm.ND >= prm.NA ? (prm.ND > 0 ? eq.NDp / prm.ND : 1) : prm.NA > 0 ? eq.NAm / prm.NA : 1
  const mun = mobility(c, prm.material, 'n', N, prm.T)
  const mup = mobility(c, prm.material, 'p', N, prm.T)
  const Dn = diffusionConstant(mat.UT, mun)
  const Dp = diffusionConstant(mat.UT, mup)
  const tau = lifetime(c, prm.tau0, N)
  const E = prm.U / prm.length
  const vn = driftVelocity(c, prm.material, 'n', mun, E)
  const vp = driftVelocity(c, prm.material, 'p', mup, E)
  const n0 = eq.n
  const p0 = eq.p
  const jDriftN = q * n0 * vn
  const jDriftP = q * p0 * vp
  const lightOn = !insulator && prm.light > 0 && prm.hnu >= mat.Wg
  const g0 = lightOn ? cv(c, 'gmaxCrystal') * prm.light : 0
  // saturation holds for the excess too: μ = v/E at this field, else it would outrun the v_n and v_p shown beside it
  const mnE = E !== 0 ? Math.abs(vn / E) : mun
  const mpE = E !== 0 ? Math.abs(vp / E) : mup
  const ambi = (ex: number) => {
    const n = n0 + ex
    const p = p0 + ex
    const Da = n + p > 0 ? (n + p) / (n / Dp + p / Dn) : Dp
    const mua = n + p > 0 ? (n - p) / (n / mpE + p / mnE) : 0
    return { Da, mua }
  }
  let grid: Float64Array | null = null
  let excess: Float64Array | null = null
  let maxExcess = 0
  let meanEx = 0
  let a = ambi(0)
  if (lightOn) {
    const half = (cv(c, 'coneCrystal') * prm.length) / 2
    const center = prm.lamp * prm.length
    // D and μ depend on the largest excess: repeat until it settles within 1 % (mostly 2 to 4 rounds, up to 100 with
    // drift in lightly doped material)
    const settle = (ex0: number, gridFor: () => Float64Array) => {
      let x: Float64Array
      let ex: Float64Array
      for (let it = 0; ; it++) {
        a = ambi(ex0)
        x = gridFor()
        const g = x.map((xi) => (Math.abs(xi - center) <= half ? g0 : 0))
        ex = diffusionSteady(x, { D: a.Da, v: a.mua * E, tau, g }, { kind: 'value', value: 0 }, { kind: 'value', value: 0 })
        let mx = 0
        for (const v of ex) mx = Math.max(mx, v)
        const done = Math.abs(mx - ex0) < 0.01 * ex0
        ex0 = mx
        if (done || it >= 100) return { x, ex, max: ex0 }
      }
    }
    // first on a coarse grid: enough for the map and the slider limits (`quick`), and the fine one then needs only a
    // round or two
    const coarse = Float64Array.from({ length: 241 }, (_, i) => (prm.length * i) / 240)
    let sol = settle(g0 * tau, () => coarse)
    if (!opts.quick) {
      sol = settle(sol.max, () => makeGrid(prm.length, Math.min(1 / (1 / diffusionLength(a.Da, tau) + Math.abs(E) / mat.UT), half / 5)))
      grid = sol.x
      excess = sol.ex
    }
    maxExcess = sol.max
    meanEx = mean(sol.x, sol.ex)
  }
  const L = diffusionLength(a.Da, tau)
  const sigma0 = q * (n0 * mun + p0 * mup)
  const sigma = q * ((n0 + meanEx) * mun + (p0 + meanEx) * mup)
  const j = jDriftN + jDriftP + q * meanEx * (vn + vp)
  const majority0 = Math.max(n0, p0)
  const minority0 = Math.min(n0, p0)
  const kind = prm.ND > prm.NA ? 'n' : prm.NA > prm.ND ? 'p' : 'i'
  const state: CrystalState = {
    params: prm,
    mat,
    eq,
    ionized,
    mun,
    mup,
    Dn,
    Dp,
    tau,
    L,
    E,
    vn,
    vp,
    sigma: lightOn ? sigma : sigma0,
    jDriftN,
    jDriftP,
    j,
    lightOn,
    coneHalf: cv(c, 'coneCrystal') / 2,
    g0,
    grid,
    excess,
    maxExcess,
    meanExcess: meanEx,
    muAmbi: a.mua,
    q,
    majority0,
    minority0,
    tauMain: tau,
    zones: [{ from: 0, to: prm.length, kind, share: 1 }],
    profiles: null,
  }
  if (opts.profiles !== false && !opts.quick) state.profiles = crystalProfiles(state)
  return state
}

function mean(x: Float64Array, y: Float64Array): number {
  let s = 0
  for (let i = 0; i < x.length - 1; i++) s += 0.5 * (y[i] + y[i + 1]) * (x[i + 1] - x[i])
  return s / (x[x.length - 1] - x[0])
}

function crystalProfiles(s: CrystalState): Profiles {
  const prm = s.params
  const npts = 400
  const pr = emptyProfiles(npts)
  const UT = s.mat.UT
  const Wg = s.mat.Wg
  // W_V = 0 at the left contact
  for (let i = 0; i < npts; i++) {
    // the last point exactly at the contact, where the excess is 0
    const x = i === npts - 1 ? prm.length : (prm.length * i) / (npts - 1)
    const ex = s.excess && s.grid ? Math.max(0, interp(s.grid, s.excess, x)) : 0
    const n = s.eq.n + ex
    const p = s.eq.p + ex
    const tilt = 0.6 * Wg * Math.tanh(prm.U / 5) * (x / prm.length)
    pr.x[i] = x
    pr.n[i] = n
    pr.p[i] = p
    pr.WV[i] = tilt
    pr.WL[i] = tilt + Wg
    if (prm.material === 'SiO2') {
      pr.WFn[i] = tilt + s.eq.eta
      pr.WFp[i] = tilt + s.eq.eta
    } else {
      pr.WFn[i] = pr.WL[i] - UT * (Math.log(s.mat.NL) - Math.log(Math.max(n, 1e-300)))
      pr.WFp[i] = pr.WV[i] + UT * (Math.log(s.mat.NV) - Math.log(Math.max(p, 1e-300)))
      if (ex === 0) {
        pr.WFn[i] = tilt + s.eq.eta
        pr.WFp[i] = tilt + s.eq.eta
      }
    }
    pr.E[i] = s.E
    pr.phi[i] = -prm.U * (x / prm.length)
    pr.rho[i] = 0
  }
  return pr
}

export function crystalAtT(prm: CrystalParams, c: Constants, T: number) {
  const mat = materialAt(c, prm.material, T)
  const eq = neutrality(c, mat, prm.ND, prm.NA)
  const N = prm.ND + prm.NA
  const q = cv(c, 'q')
  const sigma = q * (eq.n * mobility(c, prm.material, 'n', N, T) + eq.p * mobility(c, prm.material, 'p', N, T))
  return { T, n: eq.n, p: eq.p, ni: mat.ni, sigma, lnN: eq.lnN, lnP: eq.lnP, lnNi: mat.lnNi }
}

export function detectCrystal(s: CrystalState, c: Constants): { case: string; hints: string[] } {
  const prm = s.params
  const ni = s.mat.ni
  const both = prm.ND > 0 && prm.NA > 0
  const diff = Math.abs(prm.ND - prm.NA)
  let eqCase: string
  if (prm.material === 'SiO2') eqCase = 'insulator'
  else if (both && diff < cv(c, 'thCompRel') * (prm.ND + prm.NA) && prm.ND + prm.NA > cv(c, 'thCompNi') * ni)
    eqCase = 'compensation'
  else if (ni > cv(c, 'thIntrinsic') * diff) eqCase = 'intrinsic'
  // n − p = N_D⁺ − N_A⁻ (neutrality): with both dopings the share of ionised donors never falls below N_A/N_D
  else if (Math.abs(s.eq.n - s.eq.p) < cv(c, 'thFreeze') * diff) eqCase = 'freezeout'
  else eqCase = 'exhaustion'

  const hints: string[] = []
  let key = eqCase
  const voltage = Math.abs(prm.U) > 1e-6
  const lightAsked = prm.light > 0
  if (prm.material !== 'SiO2' && (voltage || lightAsked)) {
    if (lightAsked && !s.lightOn) key = 'photonWeak'
    else if (s.lightOn && voltage) key = 'fieldLight'
    else if (s.lightOn) {
      const share = cv(c, 'thInjection')
      if (s.maxExcess >= share * s.majority0) key = 'strongInjection'
      // else the light changes not even the minorities much, as in the intrinsic range
      else if (share * s.maxExcess >= s.minority0) key = 'weakInjection'
    } else {
      key = 'ohm'
      const muE = Math.abs(s.E) * Math.max(s.mun, s.mup)
      if (muE > cv(c, 'thSat') * cv(c, 'vsat', prm.material)) key = 'saturation'
    }
  }
  if (voltage && prm.material !== 'SiO2') hints.push('electronHole')
  if (s.lightOn) {
    const w = prm.length * Math.min(prm.lamp, 1 - prm.lamp)
    if (w < cv(c, 'thShort') * s.L) hints.push('shortSample')
    else if (w > cv(c, 'thLong') * s.L) hints.push('longSample')
    hints.push('lifetime')
  }
  if (prm.material !== 'SiO2' && !s.lightOn && eqCase !== 'intrinsic' && s.minority0 < cv(c, 'thMinor') * ni) hints.push('minorities')
  if (prm.material !== 'SiO2') {
    const dT = 5
    const a = crystalAtT(prm, c, prm.T - dT)
    const b = crystalAtT(prm, c, prm.T + dT)
    hints.push(b.sigma < a.sigma ? 'ptc' : 'ntc')
    const N = prm.ND + prm.NA
    const carrier = s.eq.p * s.mup > s.eq.n * s.mun ? 'p' : 'n'
    if (mobility(c, prm.material, carrier, N, prm.T + dT) > mobility(c, prm.material, carrier, N, prm.T - dT)) hints.push('scattering')
    if (prm.T < cv(c, 'thFermiEdge')) hints.push('fermiEdge')
  }
  return { case: key, hints }
}
