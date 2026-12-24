import { densityAt, frameAt as fieldAt, lerpFrame, samePlaces, type Frame } from '@/lib/frame'
import { interp } from '@/lib/physics/numeric'
import { BAR_POINTS, SNAP_POINTS, approach, excessOf, snapAt, solvedAt, withExcess, type Transient, type TransientStart } from '@/lib/transient'

export type Process = {
  from: Frame
  to: Frame
  /** s of real time, like `duration` */
  tau: number
  duration: number
  transient: Transient | null
  /** where the stored profiles lie on screen, u0 at the depletion edge */
  regions: Region[]
  /** another device: the whole picture fades over once */
  crossfade: boolean
}

export type Region = {
  key: string
  u0: number
  u1: number
  /** the ends follow this zone of the shown frame; `reversed`: the depletion edge is its right end */
  zone?: number
  reversed?: boolean
  major0: number
  minor0: number
  minorField: 'n' | 'p'
}

function placeOf(r: Region, f: Frame): [number, number] {
  const z = r.zone !== undefined ? f.zones[r.zone] : null
  if (!z) return [r.u0, r.u1]
  return r.reversed ? [z.u1, z.u0] : [z.u0, z.u1]
}

/** mass action: n·p = n_i² */
const minorOf = (major: number, lnNi: number) => Math.exp(2 * lnNi - Math.log(Math.max(major, 1e-300)))

/** equilibrium density: at the contact the excess is 0 */
const majorAt = (f: Frame, r: Region) => fieldAt(f, r.minorField === 'n' ? 'p' : 'n', r.u1)

/** equilibrium of the gliding frame: n_i and the net doping charge (freeze-out) glide in the logarithm */
function equilibriumAt(p: Process, r: Region, k: number): { minor: number; net: number } {
  const from = majorAt(p.from, r)
  const a = Math.max(from - minorOf(from, p.from.scalars.lnNi), 1e-300)
  const b = Math.max(r.major0 - r.minor0, 1e-300)
  const net = Math.exp(Math.log(a) * (1 - k) + Math.log(b) * k)
  const lnNi = p.from.scalars.lnNi * (1 - k) + p.to.scalars.lnNi * k
  return { minor: minorOf(net / 2 + Math.hypot(net / 2, Math.exp(lnNi)), lnNi), net }
}

// With rising applied voltage the stored solution has the new edge density at once while the bands still glide, so W_Fp would
// drop by q·ΔU: the shown density never runs ahead of the frame. Not for light, whose photocurrent lifts U_j a little over R_V
const opens = (p: Process) => p.to.scalars.U > p.from.scalars.U + 1e-3 && p.to.scalars.Uj > p.from.scalars.Uj + 1e-3

/** last share of a process in which the stored solution fades into the final state */
const BLEND = 0.15

function blendAt(p: Process, t: number): number {
  return Math.min(1, Math.max(0, (t / p.duration - (1 - BLEND)) / BLEND))
}

export function makeProcess(from: Frame, to: Frame, tau: number, opts: Partial<Process> = {}): Process {
  const transient = opts.transient ?? null
  const duration = transient ? transient.duration : Math.max(0, 5 * tau)
  return { from, to, tau, duration, transient, regions: opts.regions ?? [], crossfade: opts.crossfade ?? false }
}

export function progress(p: Process, t: number): number {
  if (p.duration <= 0 || t >= p.duration) return 1
  if (t <= 0) return 0
  if (p.crossfade) return Math.min(1, t / p.duration)
  return approach(t, p.tau, p.duration)
}

/** How far bands and depletion zone have come. While charge is stored they follow the junction voltage of the solution, or
 * the junction would look blocked while it is still forward biased */
export function zoneProgress(p: Process, t: number): number {
  const uj = p.transient?.uj
  const storage = !!uj && uj.length > 1 && Math.abs(uj[1] - uj[uj.length - 1]) > 1e-9
  if (!uj || !storage || t <= 0 || t >= p.duration) return progress(p, t)
  const a = uj[0]
  const b = uj[uj.length - 1]
  if (!(Math.abs(b - a) > 1e-9)) return progress(p, t)
  const u = interp(p.transient!.times, uj, t)
  return Math.min(1, Math.max(0, (u - a) / (b - a)))
}

const lastShown = new WeakMap<Process, { t: number; frame: Frame }>()

export function shownFrame(p: Process, t: number): Frame {
  const last = lastShown.get(p)
  if (last && last.t === t) return last.frame
  const frame = frameOf(p, t)
  lastShown.set(p, { t, frame })
  return frame
}

function frameOf(p: Process, t: number): Frame {
  if (t >= p.duration) return p.to
  if (t <= 0 && !p.transient) return p.from
  const k = zoneProgress(p, t)
  const base = lerpFrame(p.from, p.to, k)
  if (!p.transient) return base
  const fr: Frame = {
    ...base,
    n: Float64Array.from(base.n),
    p: Float64Array.from(base.p),
    WFn: Float64Array.from(base.WFn),
    WFp: Float64Array.from(base.WFp),
    scalars: { ...base.scalars },
  }
  const w = blendAt(p, t)
  // T glides as 1/T, matching ln n_i ~ −W_g/(2kT), which glides linearly
  const UT = 1 / base.scalars.perUT
  const warms = p.from.scalars.perUT !== p.to.scalars.perUT
  const inFrom = samePlaces(p.from.zones, fr.zones, fr.u)
  const inTo = samePlaces(p.to.zones, fr.zones, fr.u)
  const held = opens(p)
  for (const r of p.regions) {
    const snap = snapAt(p.transient, r.key, Math.max(0, t))
    if (!snap) continue
    const eq = equilibriumAt(p, r, k)
    const [u0, u1] = placeOf(r, fr)
    const N = fr.u.length
    const last = snap.length - 1
    for (let i = 0; i < N; i++) {
      const u = fr.u[i]
      const lo = Math.min(u0, u1)
      const hi = Math.max(u0, u1)
      if (u < lo || u > hi || hi <= lo) continue
      const s = (u - u0) / (u1 - u0)
      const pos = Math.min(last, Math.max(0, s * last))
      const a = Math.floor(pos)
      const b = Math.min(last, a + 1)
      const ex = snap[a] + (snap[b] - snap[a]) * (pos - a)
      const a0 = inFrom[i]
      const b0 = inTo[i]
      // At a reverse-biased edge the sum cancels to 0 or rounding noise; the solution lies between the two steady states
      const floor = Math.min(densityAt(p.from, r.minorField, a0), densityAt(p.to, r.minorField, b0))
      const solved = Math.max(withExcess(ex, eq.minor, r.minor0), floor)
      const minorT = held ? Math.min(solved, Math.max(base[r.minorField][i], floor)) : solved
      const majorT = eq.net + minorT
      const nT = r.minorField === 'n' ? minorT : majorT
      const pT = r.minorField === 'n' ? majorT : minorT
      const nB = Math.max(base.n[i], 1e-300)
      const pB = Math.max(base.p[i], 1e-300)
      const dn = (1 - w) * (Math.log(Math.max(nT, 1e-300)) - Math.log(nB))
      const dp = (1 - w) * (Math.log(Math.max(pT, 1e-300)) - Math.log(pB))
      fr.n[i] = nB * Math.exp(dn)
      fr.p[i] = pB * Math.exp(dp)
      // W_Fn = W_L − U_T·ln(N_L/n) at fixed W_L; if T changes, the logarithm (W_L − W_Fn)/U_T glides, not the level
      const level = (edge: 'WL' | 'WV', F: 'WFn' | 'WFp') => {
        if (!warms) return base[F][i]
        const ya = (fieldAt(p.from, F, a0) - fieldAt(p.from, edge, a0)) * p.from.scalars.perUT
        const yb = (fieldAt(p.to, F, b0) - fieldAt(p.to, edge, b0)) * p.to.scalars.perUT
        return (1 - w) * (base[edge][i] + UT * (ya + (yb - ya) * k)) + w * base[F][i]
      }
      fr.WFn[i] = level('WL', 'WFn') + UT * dn
      fr.WFp[i] = level('WV', 'WFp') - UT * dp
    }
  }
  for (const key of ['j', 'sigma']) {
    const v = solvedScalar(p, key, t)
    if (v !== undefined) fr.scalars[key] = v
  }
  return fr
}

function solvedScalar(p: Process, key: string, t: number): number | undefined {
  const v = p.transient ? solvedAt(p.transient, key, Math.max(0, t)) : undefined
  const end = p.to.scalars[key]
  if (v === undefined || !Number.isFinite(end)) return v
  const w = blendAt(p, t)
  return (1 - w) * v + w * end
}

export function shownScalar(p: Process, key: string, t: number): number {
  const solved = t < p.duration ? solvedScalar(p, key, t) : undefined
  if (solved !== undefined) return solved
  const a = p.from.scalars[key]
  const b = p.to.scalars[key]
  if (b === undefined) return NaN
  if (a === undefined || !Number.isFinite(a)) return b
  const k = zoneProgress(p, t)
  return a + (b - a) * k
}

export { fieldAt }

const flowAt = (tr: Transient, t: number): TransientStart['flow'] => ({ t, times: tr.times, j: tr.flow ?? tr.j })

/** The state shown at t as the start of the process that replaces this one */
export function transientStart(p: Process, t: number): TransientStart | undefined {
  const tr = p.transient
  if (!tr || t >= p.duration) return undefined
  const tt = Math.max(0, t)
  const w = blendAt(p, tt)
  const held = opens(p)
  const base = w > 0 || held ? lerpFrame(p.from, p.to, zoneProgress(p, tt)) : null
  const snaps: Record<string, Float64Array> = {}
  for (const r of p.regions) {
    const snap = snapAt(tr, r.key, tt)
    if (!snap) continue
    if (!base) {
      snaps[r.key] = snap
      continue
    }
    // must match shownFrame
    const eq = equilibriumAt(p, r, zoneProgress(p, tt))
    const shown = minorityIn(base, r)
    const out = new Float64Array(snap.length)
    for (let k = 0; k < snap.length; k++) {
      const b = Math.max(shown(k / (snap.length - 1)), 1e-300)
      const solved = Math.max(withExcess(snap[k], eq.minor, r.minor0), 1e-300)
      const a = held ? Math.min(solved, b) : solved
      out[k] = excessOf(Math.exp((1 - w) * Math.log(a) + w * Math.log(b)), eq.minor, r.minor0)
    }
    snaps[r.key] = out
  }
  const [j, sigma, U, perUT, lnNi] = ['j', 'sigma', 'U', 'perUT', 'lnNi'].map((key) => shownScalar(p, key, tt))
  return { snaps, j, sigma, uj: tr.uj ? interp(tr.times, tr.uj, tt) : undefined, U, perUT, lnNi, flow: flowAt(tr, tt) }
}

// s runs from the depletion edge (0) to the contact (1). Clamped to the grid points inside, or the density of the depletion zone mixes in;
// linear like the stored solution, since the logarithm of the nearly 0 density at a reverse-biased edge would pull everything along
function minorityIn(f: Frame, r: Region): (s: number) => number {
  const N = f.u.length - 1
  const [u0, u1] = placeOf(r, f)
  const lo = Math.ceil(Math.min(u0, u1) * N - 1e-9) / N
  const hi = Math.floor(Math.max(u0, u1) * N + 1e-9) / N
  return (s) => interp(f.u, f[r.minorField], Math.max(lo, Math.min(hi, u0 + (u1 - u0) * s)))
}

function startFromFrame(fr: Frame, regions: readonly Region[], j: number, uj?: number): TransientStart {
  const snaps: Record<string, Float64Array> = {}
  for (const r of regions) {
    const minor = minorOf(majorAt(fr, r), fr.scalars.lnNi)
    const shown = minorityIn(fr, r)
    const length = r.key === 'bar' ? BAR_POINTS : SNAP_POINTS
    snaps[r.key] = Float64Array.from({ length }, (_, k) => excessOf(shown(k / (length - 1)), minor, r.minor0))
  }
  const { sigma, U, perUT, lnNi } = fr.scalars
  return { snaps, j, sigma, uj, U, perUT, lnNi }
}

/** the tolerance covers some self-heating */
function sameEquilibrium(a: readonly Region[], b: readonly Region[]): boolean {
  return b.every((r) => a.some((q) => q.key === r.key && q.minorField === r.minorField && Math.abs(q.minor0 - r.minor0) <= 0.02 * r.minor0))
}

/** Start of the next stored solution, so that its first frame is the shown one; undefined: the steady state before. The exact excess only holds over the same
 * equilibrium, else it is read from the frame. `basis`: regions the exact start belongs to; `waiting`: a pending job, the picture stands where that one began;
 * `sameConstants`: the constants have not changed since the steady state before, which the solution evaluates with the new ones. */
export function nextStart(p: Process, t: number, basis: readonly Region[], regions: readonly Region[], waiting?: { start: TransientStart | undefined }, sameConstants = true): TransientStart | undefined {
  const running = !waiting && p.duration > 0 && t < p.duration
  const solving = running && !!p.transient
  const same = (solving || sameConstants) && sameEquilibrium(solving ? p.regions : basis, regions)
  if (same && waiting) return waiting.start
  if (same && !running) return undefined
  if (same && p.transient) return transientStart(p, t)
  const tr = p.transient
  const uj = running && tr?.uj ? interp(tr.times, tr.uj, Math.max(0, t)) : (waiting?.start?.uj ?? shownScalar(p, 'Uj', t))
  const start = startFromFrame(shownFrame(p, t), regions, shownScalar(p, 'j', t), Number.isFinite(uj) ? uj : undefined)
  return { ...start, flow: running && tr ? flowAt(tr, Math.max(0, t)) : waiting?.start?.flow }
}

/** t: real time in s since the last process began (negative: the state before); phase: screen time times factor, moves the particles */
export class Clock {
  t = 0
  phase = 0
  paused = false
  private listeners = new Set<() => void>()

  subscribe(fn: () => void): () => void {
    this.listeners.add(fn)
    return () => this.listeners.delete(fn)
  }

  emit() {
    for (const fn of this.listeners) fn()
  }

  /** dtScreen in s; with `still` t stands at `end`, or a step back would first take back the time waited */
  advance(dtScreen: number, slow: number, factor: number, still: boolean, end = this.t) {
    if (this.paused) return
    if (still) this.t = end
    else {
      this.t += dtScreen / slow
      this.phase += dtScreen * factor
    }
    this.emit()
  }

  /** `still` (reduced motion): only the process steps, the particles stand */
  step(dir: 1 | -1, stepScreen: number, slow: number, factor: number, still = false) {
    this.paused = true
    this.t += (dir * stepScreen) / slow
    if (!still) this.phase += dir * stepScreen * factor
    this.emit()
  }

  setPaused(p: boolean) {
    this.paused = p
    this.emit()
  }

  restart() {
    this.t = 0
    this.emit()
  }

  finish(duration: number) {
    this.t = Math.max(this.t, duration)
    this.emit()
  }
}

export function valueAt(p: Process, t: number, field: 'n' | 'p' | 'WL' | 'WV' | 'WFn' | 'WFp' | 'E' | 'phi' | 'rho', u: number): number {
  return fieldAt(shownFrame(p, t), field, u)
}

/** Whether the current over time is worth a look. With reduced motion the clock rests at the end: it shows only while one steps. */
export const showsTransient = (p: Process, t: number, reduce: boolean) => p.transient !== null && t < p.duration * (reduce ? 1 : 1.5)

/** Whether a junction that is switched off still gives back its stored charge */
export const storesCharge = (p: Process, t: number) => p.transient !== null && Number.isFinite(p.transient.ts) && t < p.duration
