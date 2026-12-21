import { frameAt as fieldAt, lerpFrame, type Frame } from '@/lib/frame'
import { interp } from '@/lib/physics/numeric'
import { SNAP_POINTS, currentAt, snapAt, type Transient, type TransientStart } from '@/lib/transient'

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
  /** if set, the quasi-Fermi levels follow the densities */
  UT?: number
}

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
  return (1 - Math.exp(-t / p.tau)) / (1 - Math.exp(-p.duration / p.tau))
}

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

export function shownFrame(p: Process, t: number): Frame {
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
  for (const r of p.regions) {
    const snap = snapAt(p.transient, r.key, Math.max(0, t))
    if (!snap) continue
    const z = r.zone !== undefined ? fr.zones[r.zone] : null
    const u0 = z ? (r.reversed ? z.u1 : z.u0) : r.u0
    const u1 = z ? (r.reversed ? z.u0 : z.u1) : r.u1
    const N = fr.u.length
    for (let i = 0; i < N; i++) {
      const u = fr.u[i]
      const lo = Math.min(u0, u1)
      const hi = Math.max(u0, u1)
      if (u < lo || u > hi || hi <= lo) continue
      const s = (u - u0) / (u1 - u0)
      const pos = Math.min(SNAP_POINTS - 1, Math.max(0, s * (SNAP_POINTS - 1)))
      const a = Math.floor(pos)
      const b = Math.min(SNAP_POINTS - 1, a + 1)
      const ex = snap[a] + (snap[b] - snap[a]) * (pos - a)
      const minorField = r.minorField
      const floor = Math.max(Math.min(p.from[minorField][i], p.to[minorField][i]), 1e-300)
      const minorT = Math.max(r.minor0 + ex, floor)
      const majorT = Math.max(r.major0 + ex, 1e-300)
      const nT = r.minorField === 'n' ? minorT : majorT
      const pT = r.minorField === 'n' ? majorT : minorT
      const nB = Math.max(base.n[i], 1e-300)
      const pB = Math.max(base.p[i], 1e-300)
      const n = Math.exp((1 - w) * Math.log(nT) + w * Math.log(nB))
      const pp = Math.exp((1 - w) * Math.log(pT) + w * Math.log(pB))
      fr.n[i] = n
      fr.p[i] = pp
      // W_Fn = W_L − U_T·ln(N_L/n) at fixed W_L
      if (r.UT) {
        fr.WFn[i] = base.WFn[i] + r.UT * Math.log(n / nB)
        fr.WFp[i] = base.WFp[i] - r.UT * Math.log(pp / pB)
      }
    }
  }
  const jT = currentAt(p.transient, Math.max(0, t))
  const jEnd = p.to.scalars.j
  fr.scalars.j = jEnd !== undefined && Number.isFinite(jEnd) ? (1 - w) * jT + w * jEnd : jT
  return fr
}

export function shownScalar(p: Process, key: string, t: number): number {
  if (p.transient && key === 'j' && t < p.duration) {
    const w = blendAt(p, t)
    const jT = currentAt(p.transient, Math.max(0, t))
    const jEnd = p.to.scalars.j
    return jEnd !== undefined && Number.isFinite(jEnd) ? (1 - w) * jT + w * jEnd : jT
  }
  const a = p.from.scalars[key]
  const b = p.to.scalars[key]
  if (b === undefined) return NaN
  if (a === undefined || !Number.isFinite(a)) return b
  const k = zoneProgress(p, t)
  return a + (b - a) * k
}

export { fieldAt }

/** The state shown at t as the start of the process that replaces this one */
export function transientStart(p: Process, t: number): TransientStart | undefined {
  const tr = p.transient
  if (!tr || t >= p.duration) return undefined
  const tt = Math.max(0, t)
  const w = blendAt(p, tt)
  const snaps: Record<string, Float32Array> = {}
  for (const r of p.regions) {
    const snap = snapAt(tr, r.key, tt)
    if (!snap) continue
    if (w <= 0) {
      snaps[r.key] = snap
      continue
    }
    const z = r.zone !== undefined ? p.to.zones[r.zone] : null
    const u0 = z ? (r.reversed ? z.u1 : z.u0) : r.u0
    const u1 = z ? (r.reversed ? z.u0 : z.u1) : r.u1
    const out = new Float32Array(snap.length)
    for (let k = 0; k < snap.length; k++) {
      const a = Math.max(r.minor0 + snap[k], 1e-300)
      const b = Math.max(fieldAt(p.to, r.minorField, u0 + ((u1 - u0) * k) / (snap.length - 1)), 1e-300)
      out[k] = Math.exp((1 - w) * Math.log(a) + w * Math.log(b)) - r.minor0
    }
    snaps[r.key] = out
  }
  return { snaps, j: shownScalar(p, 'j', tt), uj: tr.uj ? interp(tr.times, tr.uj, tt) : undefined }
}

/** t: real time in s since the last process began; phase: screen time times factor, moves the particles */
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

  /** dtScreen in s */
  advance(dtScreen: number, slow: number, factor: number, still: boolean) {
    if (this.paused) return
    this.t += dtScreen / slow
    if (!still) this.phase += dtScreen * factor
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
