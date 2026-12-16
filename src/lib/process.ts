// Ein Vorgang nach jeder Änderung (Abschnitt 7, „Bewegung und Zeitlupe“): Das Bild gleitet vom
// gezeigten in den neuen Zustand, mit der Hauptzeit der Simulation (Lebensdauer, Laufzeit). Wo eine
// echte Diffusion in der Zeit zählt (Speicherladung, Licht aus und an), kommen die Profile aus den
// gespeicherten Lösungen. Das Bild ist eine reine Funktion der Simulationszeit t.
import { frameAt as fieldAt, lerpFrame, type Frame } from '@/lib/frame'
import { SNAP_POINTS, currentAt, snapAt, type Transient } from '@/lib/transient'

export type Process = {
  from: Frame
  to: Frame
  /** Hauptzeit in s (echte Zeit) */
  tau: number
  /** Ende des Vorgangs in echter Zeit */
  duration: number
  transient: Transient | null
  /** wo die gespeicherten Profile im Bild liegen: Gebiet, Anfang (am RLZ-Rand) und Ende in u */
  regions: { key: string; u0: number; u1: number; major0: number; minor0: number; minorField: 'n' | 'p' }[]
  /** ein anderes Bauelement: das Bild blendet einmal über */
  crossfade: boolean
}

/** Vorgänge, die kürzer als ein Bild sind, springen; danach steht der Endzustand */
export function makeProcess(from: Frame, to: Frame, tau: number, opts: Partial<Process> = {}): Process {
  const transient = opts.transient ?? null
  const duration = transient ? transient.duration : Math.max(0, 5 * tau)
  return { from, to, tau, duration, transient, regions: opts.regions ?? [], crossfade: opts.crossfade ?? false }
}

/** Anteil des Wegs zur Zeit t (exponentielle Annäherung mit der Hauptzeit) */
export function progress(p: Process, t: number): number {
  if (p.duration <= 0 || t >= p.duration) return 1
  if (t <= 0) return 0
  if (p.crossfade) return Math.min(1, t / p.duration)
  return (1 - Math.exp(-t / p.tau)) / (1 - Math.exp(-p.duration / p.tau))
}

/** Das gezeigte Bild zur Zeit t */
export function shownFrame(p: Process, t: number): Frame {
  if (t >= p.duration) return p.to
  if (t <= 0 && !p.transient) return p.from
  const k = progress(p, t)
  const base = lerpFrame(p.from, p.to, k)
  if (!p.transient) return base
  const fr: Frame = { ...base, n: Float64Array.from(base.n), p: Float64Array.from(base.p), scalars: { ...base.scalars } }
  for (const r of p.regions) {
    const snap = snapAt(p.transient, r.key, Math.max(0, t))
    if (!snap) continue
    const N = fr.u.length
    for (let i = 0; i < N; i++) {
      const u = fr.u[i]
      const lo = Math.min(r.u0, r.u1)
      const hi = Math.max(r.u0, r.u1)
      if (u < lo || u > hi) continue
      const s = (u - r.u0) / (r.u1 - r.u0)
      const pos = Math.min(SNAP_POINTS - 1, Math.max(0, s * (SNAP_POINTS - 1)))
      const a = Math.floor(pos)
      const b = Math.min(SNAP_POINTS - 1, a + 1)
      const ex = snap[a] + (snap[b] - snap[a]) * (pos - a)
      const minor = Math.max(r.minor0 + ex, 1e-300)
      const major = Math.max(r.major0 + ex, 1e-300)
      if (r.minorField === 'n') {
        fr.n[i] = minor
        fr.p[i] = major
      } else {
        fr.p[i] = minor
        fr.n[i] = major
      }
    }
  }
  fr.scalars.j = currentAt(p.transient, Math.max(0, t))
  return fr
}

/** Ein Wert des Bildes zur Zeit t (für die Plaketten), ohne das ganze Bild zu rechnen */
export function shownScalar(p: Process, key: string, t: number): number {
  if (p.transient && key === 'j' && t < p.duration) return currentAt(p.transient, Math.max(0, t))
  const a = p.from.scalars[key]
  const b = p.to.scalars[key]
  if (b === undefined) return NaN
  if (a === undefined || !Number.isFinite(a)) return b
  const k = progress(p, t)
  return a + (b - a) * k
}

export { fieldAt }

/**
 * Die Uhr einer Simulation: t ist die echte Zeit seit Beginn des letzten Vorgangs, `phase` die
 * Teilchenzeit (Bildschirmzeit mal Faktor). Pause hält beide an; ein Schritt bewegt beide um die
 * Schrittweite. Zurück geht es bis kurz vor Beginn des letzten Vorgangs.
 */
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

  /** Ein Bild weiter: dt Bildschirmzeit in s */
  advance(dtScreen: number, slow: number, factor: number, still: boolean) {
    if (this.paused) return
    this.t += dtScreen / slow
    if (!still) this.phase += dtScreen * factor
    this.emit()
  }

  /**
   * Ein Schritt um die Schrittweite (Bildschirmzeit), vor oder zurück. Vor dem Beginn zeigt das Bild
   * den Zustand davor, nach dem Ende den Endzustand; die Uhr selbst wird nicht begrenzt, damit n
   * Schritte vor und n zurück genau dasselbe Bild ergeben.
   */
  step(dir: 1 | -1, stepScreen: number, slow: number, factor: number) {
    this.paused = true
    this.t += (dir * stepScreen) / slow
    this.phase += dir * stepScreen * factor
    this.emit()
  }

  setPaused(p: boolean) {
    this.paused = p
    this.emit()
  }

  /** Ein neuer Vorgang beginnt bei 0 (in der Pause bleibt er dort stehen) */
  restart() {
    this.t = 0
    this.emit()
  }

  /** Echtzeit oder reduzierte Bewegung: gleich ans Ende */
  finish(duration: number) {
    this.t = Math.max(this.t, duration)
    this.emit()
  }
}

/** Ein Wert eines Feldes an u zur Zeit t */
export function valueAt(p: Process, t: number, field: 'n' | 'p' | 'WL' | 'WV' | 'WFn' | 'WFp' | 'E' | 'phi' | 'rho', u: number): number {
  return fieldAt(shownFrame(p, t), field, u)
}
