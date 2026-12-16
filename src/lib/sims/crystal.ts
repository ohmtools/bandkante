// Simulation 1: Halbleiter (Abschnitt 9). Ein Stab mit zwei Kontakten: ohne Spannung und Licht der
// Kristall im Gleichgewicht, mit Spannung oder Licht der Transport. W_F aus der Neutralität, Strom mit
// Sättigung der Driftgeschwindigkeit, der Überschuss unter Licht ambipolar auf dem Gitter.
import { cv, type Constants, type Material } from '@/lib/constants'
import { boundaryFlux, diffusionSteady, makeGrid } from '@/lib/physics/diffusion'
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
  /** Dotierungen; 0 heißt „ohne“ */
  ND: number
  NA: number
  /** Länge des Stabs in cm */
  length: number
  tau0: number
  T: number
  U: number
  light: number
  hnu: number
  /** Mitte des Lichtkegels als Anteil der Länge */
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
  /** Anteil der ionisierten überwiegenden Störstellen */
  ionized: number
  mun: number
  mup: number
  Dn: number
  Dp: number
  tau: number
  /** Diffusionslänge der Minoritäten (ambipolar) */
  L: number
  E: number
  vn: number
  vp: number
  /** Leitfähigkeit im Gleichgewicht und mit dem mittleren Überschuss */
  sigma: number
  /** Feldstrom je Trägerart (über den ganzen Stab gleich) und mittlerer Strom */
  jDriftN: number
  jDriftP: number
  j: number
  /** Licht wirkt */
  lightOn: boolean
  /** halbe Breite des Lichtkegels als Anteil der Länge (b_Licht/2) */
  coneHalf: number
  g0: number
  /** Überschuss n′ = p′ auf dem Gitter */
  grid: Float64Array | null
  excess: Float64Array | null
  maxExcess: number
  /** mittlerer Überschuss über den Stab (Licht) */
  meanExcess: number
  /** ambipolare Beweglichkeit beim Überschuss mit Licht (für den Vorgang) */
  muAmbi: number
  /** Elementarladung aus den Konstanten (für Ströme aus dem Profil) */
  q: number
  /** Diffusionsstrom je Trägerart am Lesekopf wird in der Oberfläche aus dem Profil berechnet */
  majority0: number
  minority0: number
  /** Hauptzeit τ */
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
  // ambipolar (n′ = p′); bei schwacher Injektion die Werte der Minoritäten
  const ambi = (ex: number) => {
    const n = n0 + ex
    const p = p0 + ex
    const Da = n + p > 0 ? (n + p) / (n / Dp + p / Dn) : Dp
    const mua = n + p > 0 ? (n - p) / (n / mup + p / mun) : 0
    return { Da, mua }
  }
  let grid: Float64Array | null = null
  let excess: Float64Array | null = null
  let maxExcess = 0
  let a = ambi(0)
  if (lightOn && !opts.quick) {
    const half = (cv(c, 'coneCrystal') * prm.length) / 2
    const center = prm.lamp * prm.length
    let ex0 = g0 * tau
    for (let it = 0; it < 4; it++) {
      a = ambi(ex0)
      const L = diffusionLength(a.Da, tau)
      const shortest = 1 / (1 / L + Math.abs(E) / mat.UT)
      grid = makeGrid(prm.length, Math.min(shortest, half / 5))
      const g = grid.map((x) => (Math.abs(x - center) <= half ? g0 : 0))
      excess = diffusionSteady(
        grid,
        { D: a.Da, v: a.mua * E, tau, g },
        { kind: 'value', value: 0 },
        { kind: 'value', value: 0 },
      )
      let mx = 0
      for (const v of excess) mx = Math.max(mx, v)
      if (Math.abs(mx - ex0) < 0.01 * ex0) {
        ex0 = mx
        break
      }
      ex0 = mx
    }
    maxExcess = ex0
  } else if (lightOn) {
    // schnell (Landkarte): dieselbe Gleichung auf einem groben Gitter, mit den Kontakten als Senken und
    // dem Ort der Lampe, damit die Landkarte denselben Fall zeigt wie die Werkbank
    const half = (cv(c, 'coneCrystal') * prm.length) / 2
    const center = prm.lamp * prm.length
    const coarse = Float64Array.from({ length: 241 }, (_, i) => (prm.length * i) / 240)
    const g = coarse.map((x) => (Math.abs(x - center) <= half ? g0 : 0))
    let ex0 = g0 * tau
    for (let it = 0; it < 4; it++) {
      a = ambi(ex0)
      const ex = diffusionSteady(coarse, { D: a.Da, v: a.mua * E, tau, g }, { kind: 'value', value: 0 }, { kind: 'value', value: 0 })
      let mx = 0
      for (const v of ex) mx = Math.max(mx, v)
      const done = Math.abs(mx - ex0) < 0.01 * ex0
      ex0 = mx
      if (done) break
    }
    maxExcess = ex0
  }
  const L = diffusionLength(a.Da, tau)
  const meanEx = excess && grid ? mean(grid, excess) : 0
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

/** Diffusionsstrom je Trägerart an der Stelle x aus dem Profil des Überschusses */
export function crystalDiffusion(s: CrystalState, x: number): { jn: number; jp: number } {
  if (!s.grid || !s.excess) return { jn: 0, jp: 0 }
  const q = s.q
  const h = s.params.length / 400
  const d = (interp(s.grid, s.excess, x + h) - interp(s.grid, s.excess, x - h)) / (2 * h)
  // j_n = q·D_n·dn/dx, j_p = −q·D_p·dp/dx
  return { jn: q * s.Dn * d, jp: -q * s.Dp * d }
}

/** Fluss des Überschusses in die beiden Kontakte (für die Teilchen) */
export function crystalContactFlux(s: CrystalState): { left: number; right: number } {
  if (!s.grid || !s.excess) return { left: 0, right: 0 }
  const t = { D: (s.L * s.L) / s.tau, v: 0, tau: s.tau, g: null }
  return { left: -boundaryFlux(s.grid, t, s.excess, 'left'), right: boundaryFlux(s.grid, t, s.excess, 'right') }
}

function crystalProfiles(s: CrystalState): Profiles {
  const prm = s.params
  const npts = 400
  const pr = emptyProfiles(npts)
  const UT = s.mat.UT
  const Wg = s.mat.Wg
  // W_V = 0 am linken Kontakt; mit Spannung neigen sich die Bänder, nicht maßstäblich: höchstens um
  // 0,6·W_g, damit die Bandlücke sichtbar bleibt (bis zu 20 V über dem Stab wären 20 eV)
  for (let i = 0; i < npts; i++) {
    const x = (prm.length * i) / (npts - 1)
    const ex = s.excess && s.grid ? Math.max(0, interp(s.grid, s.excess, x)) : 0
    const n = s.eq.n + ex
    const p = s.eq.p + ex
    // U > 0: der linke Kontakt ist +, das Feld E = U/l zeigt nach rechts, die Energie der Elektronen
    // steigt nach rechts; sie driften bergab nach links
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

/** Dichte über T (für das Diagramm und die Landkarte): n, p, n_i und σ */
export function crystalAtT(prm: CrystalParams, c: Constants, T: number) {
  const mat = materialAt(c, prm.material, T)
  const eq = neutrality(c, mat, prm.ND, prm.NA)
  const N = prm.ND + prm.NA
  const q = cv(c, 'q')
  const sigma = q * (eq.n * mobility(c, prm.material, 'n', N, T) + eq.p * mobility(c, prm.material, 'p', N, T))
  return { T, n: eq.n, p: eq.p, ni: mat.ni, sigma, lnN: eq.lnN, lnP: eq.lnP, lnNi: mat.lnNi }
}

/** Fälle (Abschnitt 9, „Fälle“) und Hinweise */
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
  else if (s.ionized < cv(c, 'thFreeze')) eqCase = 'freezeout'
  else eqCase = 'exhaustion'

  const hints: string[] = []
  let key = eqCase
  const voltage = Math.abs(prm.U) > 1e-6
  const lightAsked = prm.light > 0
  if (prm.material !== 'SiO2' && (voltage || lightAsked)) {
    if (lightAsked && !s.lightOn) key = 'photonWeak'
    else if (s.lightOn && voltage) key = 'fieldLight'
    else if (s.lightOn) {
      key = s.maxExcess >= cv(c, 'thInjection') * s.majority0 ? 'strongInjection' : 'weakInjection'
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
  if (prm.material !== 'SiO2' && eqCase !== 'intrinsic' && s.minority0 < ni) hints.push('minorities')
  // Vorzeichen von dσ/dT und dμ/dT
  if (prm.material !== 'SiO2') {
    const dT = 5
    const a = crystalAtT(prm, c, prm.T - dT)
    const b = crystalAtT(prm, c, prm.T + dT)
    hints.push(b.sigma < a.sigma ? 'ptc' : 'ntc')
    const N = prm.ND + prm.NA
    if (mobility(c, prm.material, 'n', N, prm.T + dT) > mobility(c, prm.material, 'n', N, prm.T - dT)) hints.push('scattering')
    if (prm.T < cv(c, 'thFermiEdge')) hints.push('fermiEdge')
  }
  return { case: key, hints }
}
