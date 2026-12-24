import { cv, type Constants } from '@/lib/constants'
import { FRAME_POINTS } from '@/lib/frame'
import { boundaryFlux, diffusionStep, gradedGrid, makeGrid, type Boundary, type Transport } from '@/lib/physics/diffusion'
import { clamp, interp } from '@/lib/physics/numeric'
import { diffusionLength, effectiveLength } from '@/lib/physics/semiconductor'
import { depletionEdges, evaluateJunction, lightGeneration, neutralExcess, type JunctionParams, type JunctionState } from '@/lib/sims/junction'
import { evaluateCrystal, type CrystalState } from '@/lib/sims/crystal'

/** points of each stored profile, evenly over its region */
export const SNAP_POINTS = 160
/** the bar fills the picture: on the same grid, or the steep edge of the light cone gets steps on the log scale */
export const BAR_POINTS = FRAME_POINTS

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
  /** pn junction: j without what glides with the temperature, if anything does */
  flow?: Float64Array
}

/** Shown state of the process this one replaces; without it the start is the steady state of `from`. `flow`: its current, which goes on from t */
export type TransientStart = { snaps: Record<string, Float64Array>; j: number; sigma?: number; uj?: number; U?: number; perUT?: number; lnNi?: number; flow?: { t: number; times: Float64Array; j: Float64Array } }

// The solution holds the excess over the final equilibrium minor0, the picture shows it over the gliding one, minor: injection and light
// as a density, a deficit (reverse bias) as a share, or it would exceed what is there and W_F would drop by many eV
export const withExcess = (ex: number, minor: number, minor0: number) => (ex >= 0 ? minor + ex : minor * Math.max(0, 1 + ex / Math.max(minor0, 1e-300)))
export const excessOf = (density: number, minor: number, minor0: number) => (density >= minor ? density - minor : (density / minor - 1) * minor0)
/** the same excess over another equilibrium */
const rebase = (ex: number, minor: number, other: number) => (ex >= 0 ? ex : (ex / minor) * other)

const logDensity = (d: number) => Math.log(Math.max(d, 1e-300))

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

/** temperature of the picture the process starts from */
const shownT = (from: JunctionState | CrystalState, start?: TransientStart) => from.params.T / (start?.perUT ? from.mat.UT * start.perUT : 1)

/** The light acts at once only as far as the current does not pass the one it ends at, or it would overshoot where temperature and light
 * pull in opposite directions; the rest glides */
const shareOfLight = (without: number, withIt: number, end: number) => (withIt === without ? 1 : clamp((end - without) / (withIt - without), 0, 1))

/** Currents not from the neutral regions: depletion zone, breakdown, tunneling, thermionic emission under the metal, and of the light only
 * the part in the depletion zone (the rest is in the transport and arrives as flux at the edge) */
function edgeCurrent(s: JunctionState, c: Constants): number {
  const lg = lightGeneration(c, s.params, s.mat.Wg)
  const [edgeP, edgeN] = depletionEdges(s.params, s.p, s.n)
  const photoRlz = -cv(c, 'q') * lg.g0 * Math.max(0, Math.min(edgeN, lg.to) - Math.max(edgeP, lg.from))
  return s.j.rlz + s.j.therm + (lg.g0 > 0 ? photoRlz : 0) + s.j.breakdown + s.j.tunnel
}

/** Another voltage or light, all else equal. While charge is stored the reverse current stays at j_R = |U|/R_V (p. 165) and both edges follow the same U_j:
 * n′ = n_p0·(e^(U_j/U_T) − 1), p′ = p_n0·(e^(U_j/U_T) − 1). x is 0 at the depletion edge. `steppedAs`: takes the time steps of that
 * solution, so that the two can be subtracted. */
function switchJunction(from: JunctionState, to: JunctionState, c: Constants, start?: TransientStart, steppedAs?: Transient): Transient {
  const q = cv(c, 'q')
  const sides = (to.params.metal ? ['n'] : ['p', 'n']) as ('p' | 'n')[]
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
    const t: Transport = { D: sd.D, v: 0, tau: sd.tau, g: lg.g0 > 0 ? x.map((xi) => lg.at(toReal(xi))) : null }
    // If the depletion zone nearly fills the region, the steady current uses at least two Debye lengths (diffusionWidth); so must the flux at the edge
    const qF = (q * effectiveLength(len, sd.L)) / effectiveLength(sd.wDiff, sd.L)
    return { side, sd, x, c: c0 as Float64Array, t, qF }
  })
  // t_s ≈ τ·ln(1 + j_F/j_R) (p. 133), with j_F = Q/τ when another process is replaced
  const charge = start ? setup.reduce((acc, s) => acc + (q * trapezoid(s.x, s.c)) / s.sd.tau, 0) : 0
  const jF = Math.max(0, start ? Math.max(start.j, charge) : from.j.total)
  const tsEstimate = jR > 0 ? to.tauMain * Math.log1p(jF / jR) : 0
  const duration = steppedAs?.duration ?? 6 * to.tauMain + tsEstimate
  const dt = Math.min(to.tauMain, ...sides.map((s) => to[s].tau)) / 100
  const steps = steppedAs ? steppedAs.times.length - 1 : Math.min(1500, Math.ceil(duration / dt))
  const dtUse = duration / steps
  // only from forward bias: minorities left over from a higher temperature are no stored charge
  const uj0 = start?.uj ?? from.Uj
  let limited = jR > 0 && uj0 > 0 && setup.some((s) => s.c[0] > 0)
  // a trial edge as small as n_p0 would vanish in the rounding of what is stored (GaAs, cold)
  const probe = Math.max(1, ...setup.map((s) => s.c[0] / s.sd.minor0))
  const extra = edgeCurrent(to, c)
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
        const b = diffusionStep(s.x, s.t, { kind: 'value', value: probe * s.sd.minor0 }, right, s.c, dtUse)
        const Fa = s.qF * boundaryFlux(s.x, s.t, a, 'left', s.c, dtUse)
        const Fb = s.qF * boundaryFlux(s.x, s.t, b, 'left', s.c, dtUse)
        return { a, b, Fa, Fb }
      })
      const A = lin.reduce((acc, l) => acc + l.Fa, 0)
      const B = lin.reduce((acc, l) => acc + (l.Fb - l.Fa) / probe, 0)
      let x = B > 0 ? (-jR - A) / B : xEnd
      if (x <= xEnd) {
        x = xEnd
        limited = false
        ts = k * dtUse
      }
      setup.forEach((s, i) => {
        const l = lin[i]
        s.c = l.a.map((va, m) => va + (x / probe) * (l.b[m] - va))
        j += l.Fa + (x / probe) * (l.Fb - l.Fa)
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

/** Voltage, light (in the current: `shareOfLight`) and a shorter lifetime act at once, at the temperature shown at the start; what else
 * changes glides over that solution as the picture does, or the edge would already have the density of the new temperature while the bands
 * are still at the old one. */
export function junctionTransient(from: JunctionState, to: JunctionState, c: Constants, shown?: TransientStart): Transient {
  const { tau0 } = from.params
  if (from.params.T === to.params.T && tau0 === to.params.tau0 && Math.abs((shown?.lnNi ?? from.mat.lnNi) - from.mat.lnNi) < 0.01) return switchJunction(from, to, c, shown)
  const T = shownT(from, shown)
  // at the temperature shown the new voltage must not heat the junction beyond both states, or even into thermal runaway
  const bounded = { ...c, dTmax: clamp(Math.max((from.Tj * T) / from.params.T, to.Tj) - T, 0, cv(c, 'dTmax')) }
  const at = (prm: JunctionParams) => evaluateJunction({ ...prm, T }, bounded, { quick: true })
  const old = at(from.params)
  const mid = at({ ...to.params, tau0 })
  // the picture resolves the edge only coarsely: where it is the steady state `from`, that one is exact
  const near = (a: number | undefined, b: number) => a !== undefined && Math.abs(a - b) <= 1e-6 * Math.abs(b)
  const start = shown && near(shown.j, from.j.total) && near(shown.uj, from.Uj) && near(shown.lnNi, from.mat.lnNi) ? undefined : shown
  const between = (v: number, a: number, b: number) => clamp(v, Math.min(a, b), Math.max(a, b))
  // The new voltage at the old temperature is neither state, so it injects no more than the two; where nothing is injected or stored, the
  // reverse currents follow the smaller equilibrium
  const stored = (['p', 'n'] as const).some((key) => start?.snaps[key]?.some((ex) => ex > to[key].minor0))
  const dark = !stored && [old, mid].every((s) => !s.lightOn && s.params.U <= 0)
  const storage = to.params.U < 0 && (start?.uj ?? from.Uj) > 0
  // A shorter lifetime acts at once: a storage phase would outlast the process at the old one, and light would head for densities neither
  // state has. Unless it would do so itself: the injected current rises while the voltage at the junction still glides
  const beyond = (s: JunctionState) => {
    const share = (key: 'p' | 'n') => effectiveLength(mid[key].wDiff, mid[key].L) / effectiveLength(mid[key].wDiff, s[key].L)
    const v = mid.j.diffP * share('p') + mid.j.diffN * share('n') + s.j.photo
    const [a, b] = [from.j, to.j].map((j) => j.diffP + j.diffN + j.photo)
    return Math.abs(v - between(v, a, b))
  }
  const atOnce = storage || (to.params.tau0 < tau0 && beyond(at(to.params)) <= beyond(mid))
  const own = (s: JunctionState) => s.j.rlz + s.j.therm + s.j.breakdown + s.j.tunnel
  const solve = (s: JunctionState, short = atOnce, steppedAs?: Transient) => {
    const side = (key: 'p' | 'n') => {
      const [at, end] = [s[key], to[key]]
      const unit = dark ? Math.min(at.minor0, end.minor0) : at.minor0
      const profile = start?.snaps[key]?.map((ex) => rebase(ex, end.minor0, unit))
      if (profile && start!.uj! <= 0 && old.Uj <= 0) profile[0] = rebase(old[key].excess, old[key].minor0, unit)
      const first = profile ? rebase(profile[0], unit, at.minor0) : from[key].excess
      const share = (s: JunctionState) => 1 + s[key].excess / s[key].minor0
      // by the ratio, so that without a new voltage the edge keeps the density shown
      const edge = (old.Uj > 0 ? ((at.minor0 + first) * share(s)) / share(old) : at.minor0 * share(s)) - at.minor0
      const excess = edge > 0 ? between(edge, first, end.excess) : rebase(edge, at.minor0, unit)
      const origin = { ...from[key], minor0: unit, excess: rebase(from[key].excess, from[key].minor0, unit) }
      const lifetime = short ? { tau: end.tau, L: diffusionLength(at.D, end.tau) } : {}
      return { minor0: at.minor0, unit, profile, origin, target: { ...at, minor0: unit, excess, ...lifetime } }
    }
    const sides = { p: side('p'), n: side('n') }
    const j = { ...s.j, rlz: between(own(s), own(old), own(to)), therm: 0, breakdown: 0, tunnel: 0 }
    const tr = switchJunction(
      { ...from, p: sides.p.origin, n: sides.n.origin },
      { ...s, params: { ...s.params, U: to.params.U }, p: sides.p.target, n: sides.n.target, j, tauMain: to.tauMain },
      c,
      start && { ...start, snaps: Object.fromEntries(Object.entries(sides).flatMap(([key, s]) => (s.profile ? [[key, s.profile]] : []))) },
      steppedAs,
    )
    return { tr, sides }
  }
  const { tr, sides } = solve(mid)
  const last = tr.times.length - 1
  const tau = Math.max(from.tauMain, to.tauMain)
  const [uj0, uj1] = [tr.uj![0], to.Uj]
  // the way of the picture (zoneProgress): with the voltage at the junction while charge is stored, from there with the main time
  let [reached, since] = [0, 0]
  const way = tr.times.map((t, k) => {
    if (!(t < tr.ts)) return reached + (1 - reached) * approach(t - since, tau, tr.duration - since)
    since = t
    return (reached = clamp((tr.uj![k] - uj0) / (uj1 - uj0), 0, 1))
  })
  let flow = tr.j
  const inStorage = from.params.U < 0 && (start?.uj ?? 0) > 0
  if (!storage && !inStorage) {
    // The densities of a picture that glides with the temperature carry a current it does not show: so the current shown goes on as in the
    // process before, plus what the change alters in the course of those densities
    const still = start || dark ? solve(old, false, tr).tr.j : tr.times.map(() => tr.j[0])
    const relit = (['light', 'lamp', 'hnu'] as const).some((key) => from.params[key] !== to.params[key])
    const oldLight = !relit ? tr.j : to.params.U === from.params.U ? still : solve(at({ ...from.params, U: to.params.U }), atOnce, tr).tr.j
    const before = (t: number) => (start?.flow ? interp(start.flow.times, start.flow.j, start.flow.t + t) : 0)
    const without = tr.times.map((t, k) => tr.j[0] + before(t) - before(0) + oldLight[k] - still[k])
    const share = shareOfLight(without[last], without[last] + tr.j[last] - oldLight[last], to.j.total)
    flow = tr.j.map((v, k) => without[k] + share * (v - oldLight[k]))
  }
  const after = to.j.total - flow[last]
  const j = flow.map((v, k) => (k === 0 || tr.times[k] < tr.ts ? v : v + way[k] * after))
  const uj = storage ? way.map((w) => uj0 + (uj1 - uj0) * w) : tr.uj
  const trr = tr.times.find((t, k) => t >= tr.ts && Math.abs(j[k]) < 0.1 * tr.jR) ?? NaN
  const snaps: Transient['snaps'] = {}
  for (const key of ['p', 'n'] as const) {
    if (!tr.snaps[key]) continue
    const { minor0, unit } = sides[key]
    const minor1 = to[key].minor0
    const steady = neutralExcess(c, to, key)
    const end = resample(steady.x, steady.ex)
    const base = tr.snaps[key][last].map((ex) => withExcess(ex, minor0, unit))
    const ln = base.map((d, i) => logDensity(minor1 + end[i]) - logDensity(d))
    snaps[key] = tr.snaps[key].map((ex, k) => {
      const minor = minor0 * (minor1 / minor0) ** way[k]
      return ex.map((v, i) => {
        const density = withExcess(v, minor0, unit)
        // what is still missing for the steady state is a share of it, what is too much decays by itself
        const more = Math.max(0, density - base[i]) * (dark ? minor / minor0 : 1)
        return excessOf(Math.exp(logDensity(Math.min(density, base[i])) + ln[i] * way[k]) + more, minor, minor1)
      })
    })
  }
  return { ...tr, j, uj, trr, snaps, flow }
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
  const snaps: Record<string, Float64Array[]> = { bar: [resample(x, cur, BAR_POINTS)] }
  const mean = (y: Float64Array) => y.reduce((a, b) => a + b, 0) / y.length
  jArr[0] = start ? start.j : from.j
  sigma[0] = start?.sigma ?? from.sigma
  const first = mean(cur)
  const added = new Float64Array(steps + 1)
  for (let k = 1; k <= steps; k++) {
    cur = diffusionStep(x, t, { kind: 'value', value: 0 }, { kind: 'value', value: 0 }, cur, dt)
    times[k] = k * dt
    added[k] = mean(cur) - first
    snaps.bar.push(resample(x, cur, BAR_POINTS))
  }
  const T = shownT(from, start)
  const at = (p: CrystalState['params']) => Math.abs(p.T - T) < 1e-9 * T
  const alike = at(from.params) && at(prm) && from.tau === to.tau
  const [old, mid] = [{ ...from.params, U: start?.U ?? from.params.U }, prm].map((p) => evaluateCrystal({ ...p, T, light: 0 }, c, { quick: true }))
  const mobility = (s: CrystalState) => q * (s.mun + s.mup)
  const speed = (s: CrystalState) => q * (s.vn + s.vp)
  const tau = Math.max(from.tau, to.tau)
  // The excess follows the solution and counts with the velocity at the temperature shown; what else changes glides like the frame
  const follow = (y: Float64Array, shown: number, per: (s: CrystalState) => number, dark: (s: CrystalState) => number) => {
    const all = (s: CrystalState) => dark(s) + first * per(s)
    // while another process still raises the voltage, less than everything flows, and the excess carries only its share of that
    const flowing = all(old) ? clamp(y[0] / all(old), 0, 1) : 1
    const per0 = at(from.params) || Math.abs(shown) < Math.abs(flowing * per(old)) ? shown : flowing * per(old)
    const end = all(to) + added[steps] * per(to)
    const without = y[0] - flowing * all(old) + all(mid)
    const byLight = added[steps] * per(mid)
    const share = alike ? 1 : shareOfLight(without, without + byLight, end)
    for (let k = 1; k <= steps; k++) {
      const way = approach(times[k], tau, duration)
      y[k] = y[0] + share * added[k] * (per0 + (per(mid) - per0) * way) + way * (end - y[0] - share * byLight)
    }
  }
  // In the middle of another process the velocity is not yet that of `from`: take j/σ as shown, and let the excess carry no more than
  // everything, or j would flow backwards
  const mu0 = Math.min(mobility(old), first > 0 ? sigma[0] / first : Infinity)
  const v0 = start && sigma[0] > 0 ? (mu0 * jArr[0]) / sigma[0] : speed(old)
  follow(jArr, v0, speed, (s) => s.jDriftN + s.jDriftP)
  follow(sigma, mu0, mobility, (s) => q * (s.eq.n * s.mun + s.eq.p * s.mup))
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
