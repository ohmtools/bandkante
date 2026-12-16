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
  /**
   * wo die gespeicherten Profile im Bild liegen: Gebiet, Anfang (am RLZ-Rand) und Ende in u. Mit
   * `zone` folgen Anfang und Ende dieser Zone des gezeigten Bildes (die Ränder gleiten mit),
   * `reversed` heißt: der RLZ-Rand ist das rechte Ende der Zone.
   */
  regions: Region[]
  /**
   * Die gespeicherte Lösung wird noch gerechnet: in diesen Gebieten bleiben die Dichten, wie sie im
   * Bild davor waren (Bänder und Zonen gleiten weiter). Ein Überblenden über viele Dekaden wäre
   * falsch und spränge, sobald die Lösung kommt; sie beginnt genau bei diesen Dichten.
   */
  hold: Region[]
  /** ein anderes Bauelement: das Bild blendet einmal über */
  crossfade: boolean
}

export type Region = {
  key: string
  u0: number
  u1: number
  zone?: number
  reversed?: boolean
  major0: number
  minor0: number
  minorField: 'n' | 'p'
  /** U_T: die Quasi-Fermi-Niveaus folgen den Dichten */
  UT?: number
}

/** Anteil am Ende eines Vorgangs, in dem die gespeicherte Lösung (logarithmisch) in den Endzustand übergeht */
const BLEND = 0.15

/** Vorgänge, die kürzer als ein Bild sind, springen; danach steht der Endzustand */
export function makeProcess(from: Frame, to: Frame, tau: number, opts: Partial<Process> = {}): Process {
  const transient = opts.transient ?? null
  const duration = transient ? transient.duration : Math.max(0, 5 * tau)
  return { from, to, tau, duration, transient, regions: opts.regions ?? [], hold: opts.hold ?? [], crossfade: opts.crossfade ?? false }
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
  if (p.hold.length) return heldFrame(p, t)
  if (t >= p.duration) return p.to
  if (t <= 0 && !p.transient) return p.from
  const k = progress(p, t)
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
  // Gegen Ende geht die gespeicherte Lösung im Logarithmus in den Endzustand über: der Rest des
  // Abklingens springt sonst auf der logarithmischen Achse um Dekaden
  const w = Math.min(1, Math.max(0, (t / p.duration - (1 - BLEND)) / BLEND))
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
      // Unter Sperr ist der Überschuss am RLZ-Rand fast −minor0: die Summe löscht sich zu 0 (oder
      // Rundungsrauschen) aus, die Dichte fiele um Dutzende Dekaden und W_F um viele eV. Untergrenze:
      // die kleinere der beiden stationären Dichten davor und danach (dazwischen liegt die Lösung)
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
      // Die Quasi-Fermi-Niveaus folgen den Dichten: W_Fn = W_L − U_T·ln(N_L/n) bei festem W_L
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

/** Wo ein Gebiet im Bild liegt: Anfang (am RLZ-Rand) und Ende in u */
function regionSpan(fr: Frame, r: Region): [number, number] {
  const z = r.zone !== undefined ? fr.zones[r.zone] : null
  return z ? (r.reversed ? [z.u1, z.u0] : [z.u0, z.u1]) : [r.u0, r.u1]
}

/**
 * Bild, während die gespeicherte Lösung noch gerechnet wird: alles gleitet wie sonst, nur die Dichten
 * der Gebiete bleiben die des Bildes davor (an derselben Stelle im Gebiet, auch wenn die RLZ wächst),
 * auch über das Ende des Gleitens hinaus.
 */
function heldFrame(p: Process, t: number): Frame {
  const base = t >= p.duration ? p.to : t <= 0 ? p.from : lerpFrame(p.from, p.to, progress(p, t))
  const fr: Frame = { ...base, n: Float64Array.from(base.n), p: Float64Array.from(base.p), WFn: Float64Array.from(base.WFn), WFp: Float64Array.from(base.WFp) }
  for (const r of p.hold) {
    const [u0, u1] = regionSpan(fr, r)
    const [f0, f1] = regionSpan(p.from, r)
    const lo = Math.min(u0, u1)
    const hi = Math.max(u0, u1)
    if (hi <= lo) continue
    for (let i = 0; i < fr.u.length; i++) {
      const u = fr.u[i]
      if (u < lo || u > hi) continue
      const uf = f0 + ((u - u0) / (u1 - u0)) * (f1 - f0)
      const n = Math.max(fieldAt(p.from, 'n', uf), 1e-300)
      const pp = Math.max(fieldAt(p.from, 'p', uf), 1e-300)
      const nB = Math.max(base.n[i], 1e-300)
      const pB = Math.max(base.p[i], 1e-300)
      fr.n[i] = n
      fr.p[i] = pp
      if (r.UT) {
        fr.WFn[i] = base.WFn[i] + r.UT * Math.log(n / nB)
        fr.WFp[i] = base.WFp[i] - r.UT * Math.log(pp / pB)
      }
    }
  }
  return fr
}

/** Ein Wert des Bildes zur Zeit t (für die Plaketten), ohne das ganze Bild zu rechnen */
export function shownScalar(p: Process, key: string, t: number): number {
  if (p.transient && key === 'j' && t < p.duration) {
    const w = Math.min(1, Math.max(0, (t / p.duration - (1 - BLEND)) / BLEND))
    const jT = currentAt(p.transient, Math.max(0, t))
    const jEnd = p.to.scalars.j
    return jEnd !== undefined && Number.isFinite(jEnd) ? (1 - w) * jT + w * jEnd : jT
  }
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
