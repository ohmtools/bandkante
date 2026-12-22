import { cv, type Constants } from '@/lib/constants'
import { boundaryFlux, diffusionStep, gradedGrid, makeGrid, type Boundary, type Transport } from '@/lib/physics/diffusion'
import { interp } from '@/lib/physics/numeric'
import { effectiveLength } from '@/lib/physics/semiconductor'
import { depletionEdges, lightGeneration, neutralExcess, type JunctionState } from '@/lib/sims/junction'
import type { CrystalState } from '@/lib/sims/crystal'

/** points of each stored profile, evenly over its region */
export const SNAP_POINTS = 160

export type Transient = {
  /** s of real time */
  times: Float64Array
  /** A/cm² */
  j: Float64Array
  /** semiconductor bar: conductivity in S/cm */
  sigma?: Float64Array
  /** excess per region, evenly over the neutral width; double precision, since excess and equilibrium can nearly cancel */
  snaps: Record<string, Float64Array[]>
  duration: number
  /** storage time and reverse recovery time, else NaN */
  ts: number
  trr: number
  jR: number
  /** pn junction: voltage at the junction */
  uj?: Float64Array
}

/** Shown state of the process this one replaces; without it the start is the steady state of `from` */
export type TransientStart = { snaps: Record<string, Float64Array>; j: number; sigma?: number; uj?: number }

/** share of the way at time t, exactly 1 at the end */
export function approach(t: number, tau: number, duration: number): number {
  return (1 - Math.exp(-t / tau)) / (1 - Math.exp(-duration / tau))
}

/** Value of an evenly stored profile at the relative position s (0 to 1) */
function sampleRel(a: ArrayLike<number>, s: number): number {
  if (a.length < 2) return a[0] ?? 0
  const pos = Math.min(a.length - 1, Math.max(0, s * (a.length - 1)))
  const i = Math.min(a.length - 2, Math.floor(pos))
  return a[i] + (a[i + 1] - a[i]) * (pos - i)
}

function resample(x: Float64Array, y: ArrayLike<number>, n = SNAP_POINTS): Float64Array {
  const out = new Float64Array(n)
  const L = x[x.length - 1]
  for (let i = 0; i < n; i++) out[i] = interp(x, y, (L * i) / (n - 1))
  // (L·i)/i is not always exactly L: a remainder of the excess just before the contact would be decades above a tiny equilibrium (cold, GaN)
  out[n - 1] = y[y.length - 1]
  return out
}

/** While charge is stored the reverse current stays at j_R = |U|/R_V (p. 165) and both edges follow the same U_j:
 * n′ = n_p0·(e^(U_j/U_T) − 1), p′ = p_n0·(e^(U_j/U_T) − 1). x is 0 at the depletion edge. */
export function junctionTransient(from: JunctionState, to: JunctionState, c: Constants, start?: TransientStart): Transient {
  const q = cv(c, 'q')
  const sides = (to.params.metal ? ['n'] : ['p', 'n']) as ('p' | 'n')[]
  const tauMin = Math.min(...sides.map((s) => to[s].tau))
  const jR = to.params.U < 0 ? Math.abs(to.params.U) / cv(c, 'RV') : 0
  const lg = lightGeneration(c, to.params, to.mat.Wg)
  const [edgeP, edgeN] = depletionEdges(to.params, to.p, to.n)
  const setup = sides.map((side) => {
    const sd = to[side]
    const len = sd.wNeutral
    const x = gradedGrid(len, Math.min(sd.L, len))
    const shown = start?.snaps[side]
    const steady = shown ? null : neutralExcess(c, from, side)
    const c0 = shown
      ? x.map((xi) => sampleRel(shown, xi / len))
      : x.map((xi) => interp(steady!.x, steady!.ex, (xi / len) * steady!.x[steady!.x.length - 1]))
    const toReal = (xi: number) => (side === 'p' ? edgeP - xi : edgeN + xi)
    const g = lg.g0 > 0 ? x.map((xi) => lg.at(toReal(xi))) : null
    const t: Transport = { D: sd.D, v: 0, tau: sd.tau, g }
    // If the depletion zone nearly fills the region, the steady current uses at least two Debye lengths (diffusionWidth); so must the flux at the edge
    const qF = (q * effectiveLength(len, sd.L)) / effectiveLength(sd.wDiff, sd.L)
    return { side, sd, x, c: c0 as Float64Array, t, qF }
  })
  // t_s ≈ τ·ln(1 + j_F/j_R) (p. 133), with j_F = Q/τ when another process is replaced
  const charge = start ? setup.reduce((acc, s) => acc + (q * trapezoid(s.x, s.c)) / s.sd.tau, 0) : 0
  const jF = Math.max(0, start ? Math.max(start.j, charge) : from.j.total)
  const tsEstimate = jR > 0 ? to.tauMain * Math.log1p(jF / jR) : 0
  const duration = 6 * to.tauMain + tsEstimate
  const dt = tauMin / 100
  const steps = Math.min(1500, Math.ceil(duration / dt))
  const dtUse = duration / steps
  // only from forward bias: minorities left over from a higher temperature are no stored charge
  const uj0 = start?.uj ?? from.Uj
  let limited = jR > 0 && uj0 > 0 && setup.some((s) => s.c[0] > 0)
  // not from the neutral regions: depletion zone, breakdown, tunneling, thermionic emission under the metal, and of the light only
  // the part in the depletion zone (the rest is in the transport and arrives as flux at the edge)
  const photoRlz = -q * lg.g0 * Math.max(0, Math.min(edgeN, lg.to) - Math.max(edgeP, lg.from))
  const extra = to.j.rlz + to.j.therm + (lg.g0 > 0 ? photoRlz : 0) + to.j.breakdown + to.j.tunnel
  const times = new Float64Array(steps + 1)
  const jArr = new Float64Array(steps + 1)
  const uj = new Float64Array(steps + 1)
  const snaps: Record<string, Float64Array[]> = {}
  for (const s of setup) snaps[s.side] = [resample(s.x, s.c)]
  jArr[0] = start ? start.j : from.j.total
  uj[0] = uj0
  const UT = to.mat.UT
  let ts = NaN
  let trr = NaN
  const right: Boundary = { kind: 'value', value: 0 }
  // here and below x is the edge value relative to the equilibrium minority, e^(U_j/U_T) − 1
  const xEnd = Math.max(...setup.map((s) => s.sd.excess / s.sd.minor0))
  for (let k = 1; k <= steps; k++) {
    let j = 0
    if (limited) {
      // the solution is linear in the edge value: two steps per side give the U_j with j = −j_R
      const lin = setup.map((s) => {
        const a = diffusionStep(s.x, s.t, { kind: 'value', value: 0 }, right, s.c, dtUse)
        const b = diffusionStep(s.x, s.t, { kind: 'value', value: s.sd.minor0 }, right, s.c, dtUse)
        const Fa = s.qF * boundaryFlux(s.x, s.t, a, 'left', s.c, dtUse)
        const Fb = s.qF * boundaryFlux(s.x, s.t, b, 'left', s.c, dtUse)
        return { a, b, Fa, Fb }
      })
      const A = lin.reduce((acc, l) => acc + l.Fa, 0)
      const B = lin.reduce((acc, l) => acc + (l.Fb - l.Fa), 0)
      let x = B > 0 ? (-jR - A) / B : xEnd
      if (x <= xEnd) {
        x = xEnd
        limited = false
        ts = k * dtUse
      }
      setup.forEach((s, i) => {
        const l = lin[i]
        s.c = l.a.map((va, m) => va + x * (l.b[m] - va))
        j += l.Fa + x * (l.Fb - l.Fa)
        snaps[s.side].push(resample(s.x, s.c))
      })
      uj[k] = limited ? UT * Math.log1p(Math.max(x, -1 + 1e-300)) : to.Uj
    } else {
      for (const s of setup) {
        const prev = s.c
        s.c = diffusionStep(s.x, s.t, { kind: 'value', value: s.sd.excess }, right, prev, dtUse)
        j += s.qF * boundaryFlux(s.x, s.t, s.c, 'left', prev, dtUse)
        snaps[s.side].push(resample(s.x, s.c))
      }
      uj[k] = to.Uj
    }
    times[k] = k * dtUse
    jArr[k] = limited ? -jR + Math.min(0, extra) : j + extra
    if (!Number.isNaN(ts) && Number.isNaN(trr) && Math.abs(jArr[k]) < 0.1 * jR) trr = times[k]
  }
  return { times, j: jArr, snaps, duration, ts, trr, jR, uj }
}

/** Light on or off: ambipolar over the whole bar, c = 0 at both contacts */
export function crystalTransient(from: CrystalState, to: CrystalState, c: Constants, start?: TransientStart): Transient {
  const q = cv(c, 'q')
  const prm = to.params
  const len = prm.length
  const D = (to.L * to.L) / to.tau
  const lit = to.g0 > 0 ? to : from
  const half = (cv(c, 'coneCrystal') * len) / 2
  const shortest = Math.min(1 / (1 / to.L + Math.abs(to.E) / to.mat.UT), half / 5)
  const x = makeGrid(len, Math.max(shortest, (20 * len) / 4000), 400)
  const startX = from.grid
  const startEx = from.excess
  const shown = start?.snaps.bar
  let cur: Float64Array = shown
    ? x.map((xi) => sampleRel(shown, xi / len))
    : startX && startEx
      ? x.map((xi) => interp(startX, startEx, (xi / len) * from.params.length))
      : new Float64Array(x.length)
  const center = prm.lamp * len
  const g = to.g0 > 0 ? x.map((xi) => (Math.abs(xi - center) <= half ? to.g0 : 0)) : null
  const t: Transport = { D, v: lit.muAmbi * to.E, tau: to.tau, g }
  const duration = 6 * to.tau
  const steps = 600
  const dt = duration / steps
  const times = new Float64Array(steps + 1)
  const jArr = new Float64Array(steps + 1)
  const sigma = new Float64Array(steps + 1)
  const snaps: Record<string, Float64Array[]> = { bar: [resample(x, cur)] }
  const mean = (y: Float64Array) => y.reduce((a, b) => a + b, 0) / y.length
  // The excess follows the solution; what else temperature and voltage change (velocity, mobility, current without excess) glides like the frame
  jArr[0] = start ? start.j : from.j
  sigma[0] = start?.sigma ?? from.sigma
  const first = mean(cur)
  // In the middle of another process velocity and mobility are not yet those of `from`: take j/σ as shown, and let the excess
  // carry no more than everything, or j would flow backwards
  const mu0 = Math.min(q * (from.mun + from.mup), first > 0 ? sigma[0] / first : Infinity)
  const v0 = start && sigma[0] > 0 ? (mu0 * jArr[0]) / sigma[0] : q * (from.vn + from.vp)
  const v1 = q * (to.vn + to.vp)
  const mu1 = q * (to.mun + to.mup)
  const dark = { j0: jArr[0] - first * v0, j1: to.jDriftN + to.jDriftP, sigma0: sigma[0] - first * mu0, sigma1: q * (to.eq.n * to.mun + to.eq.p * to.mup) }
  const tau = Math.max(from.tau, to.tau)
  for (let k = 1; k <= steps; k++) {
    cur = diffusionStep(x, t, { kind: 'value', value: 0 }, { kind: 'value', value: 0 }, cur, dt)
    times[k] = k * dt
    const way = approach(times[k], tau, duration)
    const glide = (a: number, b: number) => a + (b - a) * way
    const ex = mean(cur)
    jArr[k] = glide(dark.j0, dark.j1) + ex * glide(v0, v1)
    sigma[k] = glide(dark.sigma0, dark.sigma1) + ex * glide(mu0, mu1)
    snaps.bar.push(resample(x, cur))
  }
  return { times, j: jArr, sigma, snaps, duration, ts: NaN, trr: NaN, jR: 0 }
}

export function snapAt(tr: Transient, key: string, t: number): Float64Array | null {
  const list = tr.snaps[key]
  if (!list || list.length === 0) return null
  const n = tr.times.length
  if (t <= 0) return list[0]
  if (t >= tr.times[n - 1]) return list[n - 1]
  const dt = tr.times[1] - tr.times[0]
  const i = Math.min(n - 2, Math.floor(t / dt))
  const f = (t - tr.times[i]) / dt
  const a = list[i]
  const b = list[i + 1]
  const out = new Float64Array(a.length)
  for (let k = 0; k < a.length; k++) out[k] = a[k] + f * (b[k] - a[k])
  return out
}

function trapezoid(x: ArrayLike<number>, y: ArrayLike<number>): number {
  let sum = 0
  for (let i = 1; i < x.length; i++) sum += 0.5 * (y[i] + y[i - 1]) * (x[i] - x[i - 1])
  return sum
}

/** values that follow the stored solution, not the main time; `undefined` for all others */
export function solvedAt(tr: Transient, key: string, t: number): number | undefined {
  const y = key === 'j' ? tr.j : key === 'sigma' ? tr.sigma : undefined
  return y && interp(tr.times, y, t)
}
