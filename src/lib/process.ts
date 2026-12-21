// Ein Vorgang nach jeder Änderung (Abschnitt 7, „Bewegung und Zeitlupe“): Das Bild gleitet vom
// gezeigten in den neuen Zustand, mit der Hauptzeit der Simulation (Lebensdauer, Laufzeit). Wo eine
// echte Diffusion in der Zeit zählt (Speicherladung, Licht aus und an), kommen die Profile aus den
// gespeicherten Lösungen. Das Bild ist eine reine Funktion der Simulationszeit t.
import { frameAt as fieldAt, lerpFrame, type Frame } from '@/lib/frame'
import { interp } from '@/lib/physics/numeric'
import { SNAP_POINTS, currentAt, snapAt, type Transient, type TransientStart } from '@/lib/transient'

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

/** Wie weit die gespeicherte Lösung zur Zeit t schon in den Endzustand übergegangen ist (0 bis 1) */
function blendAt(p: Process, t: number): number {
  return Math.min(1, Math.max(0, (t / p.duration - (1 - BLEND)) / BLEND))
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

/**
 * Wie weit Bänder und Zonen sind: beim pn-Übergang mit Speicherphase nach der Spannung am Übergang
 * aus der gespeicherten Lösung (sie bleibt in Durchlass, bis die Ladung am Rand abgebaut ist), sonst
 * exponentiell mit der Hauptzeit. Ohne Speicherphase setzt die ideale Quelle U_j im ersten Schritt:
 * danach zu richten hieße springen statt gleiten.
 */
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

/** Das gezeigte Bild zur Zeit t */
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
  // Gegen Ende geht die gespeicherte Lösung im Logarithmus in den Endzustand über: der Rest des
  // Abklingens springt sonst auf der logarithmischen Achse um Dekaden
  const w = blendAt(p, t)
  for (const r of p.regions) {
    const snap = snapAt(p.transient, r.key, Math.max(0, t))
    if (!snap) continue
    // Die Majorität im Gleichgewicht gleitet mit, wenn sie sich ändert (Ausfrieren, Eigenleitung): am
    // Kontakt ist der Überschuss 0, dort steht sie im Bild davor
    const major0 = r.major0 ** k * Math.max(fieldAt(p.from, r.minorField === 'n' ? 'p' : 'n', r.u1), 1e-300) ** (1 - k)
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
      const majorT = Math.max(major0 + ex, 1e-300)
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

/** Ein Wert des Bildes zur Zeit t (für die Plaketten), ohne das ganze Bild zu rechnen */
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

/**
 * Der gezeigte Stand eines laufenden Vorgangs mit gespeicherter Lösung als Anfang des nächsten: der
 * Überschuss je Gebiet (wie gezeigt, auch im Übergang in den Endzustand), Strom und U_j. Ohne
 * gespeicherte Lösung oder nach dem Ende nichts: dann beginnt der nächste im stationären Zustand.
 */
export function transientStart(p: Process, t: number): TransientStart | undefined {
  const tr = p.transient
  if (!tr || t >= p.duration) return undefined
  const tt = Math.max(0, t)
  const w = blendAt(p, tt)
  const snaps: Record<string, Float64Array> = {}
  for (const r of p.regions) {
    const snap = snapAt(tr, r.key, tt)
    if (!snap) continue
    if (w <= 0) {
      snaps[r.key] = snap
      continue
    }
    // Wie in shownFrame: gegen Ende im Logarithmus der Dichte zum Endzustand hin (die Zonen stehen
    // dann schon praktisch am Ziel)
    const z = r.zone !== undefined ? p.to.zones[r.zone] : null
    const u0 = z ? (r.reversed ? z.u1 : z.u0) : r.u0
    const u1 = z ? (r.reversed ? z.u0 : z.u1) : r.u1
    const out = new Float64Array(snap.length)
    for (let k = 0; k < snap.length; k++) {
      const a = Math.max(r.minor0 + snap[k], 1e-300)
      const b = Math.max(fieldAt(p.to, r.minorField, u0 + ((u1 - u0) * k) / (snap.length - 1)), 1e-300)
      out[k] = Math.exp((1 - w) * Math.log(a) + w * Math.log(b)) - r.minor0
    }
    snaps[r.key] = out
  }
  return { snaps, j: shownScalar(p, 'j', tt), uj: tr.uj ? interp(tr.times, tr.uj, tt) : undefined }
}

/**
 * Der Anfang aus dem Bild selbst: der Überschuss ist die gezeigte Dichte über dem Gleichgewicht des
 * neuen Zustands. Das Bild liegt auf einem Raster: zwischen dem Rand der RLZ und dem ersten Punkt im
 * Gebiet gilt dessen Wert (sonst mischte sich die Dichte der RLZ hinein), dazwischen linear, wie die
 * gespeicherte Lösung (am gesperrten Rand ist die Dichte praktisch 0, ihr Logarithmus zöge alles mit).
 */
function startFromFrame(fr: Frame, regions: readonly Region[], j: number, uj?: number): TransientStart {
  const snaps: Record<string, Float64Array> = {}
  const N = fr.u.length - 1
  for (const r of regions) {
    const z = r.zone !== undefined ? fr.zones[r.zone] : null
    const u0 = z ? (r.reversed ? z.u1 : z.u0) : r.u0
    const u1 = z ? (r.reversed ? z.u0 : z.u1) : r.u1
    const lo = Math.ceil(Math.min(u0, u1) * N - 1e-9) / N
    const hi = Math.floor(Math.max(u0, u1) * N + 1e-9) / N
    snaps[r.key] = Float64Array.from({ length: SNAP_POINTS }, (_, k) => {
      const u = u0 + ((u1 - u0) * k) / (SNAP_POINTS - 1)
      return interp(fr.u, fr[r.minorField], Math.max(lo, Math.min(hi, u))) - r.minor0
    })
  }
  return { snaps, j, uj }
}

/** Gelten in zwei Zuständen dieselben Minoritäten im Gleichgewicht (bis auf etwas Eigenerwärmung)? */
function sameEquilibrium(a: readonly Region[], b: readonly Region[]): boolean {
  return b.every((r) => a.some((q) => q.key === r.key && q.minorField === r.minorField && Math.abs(q.minor0 - r.minor0) <= 0.02 * r.minor0))
}

/**
 * Womit die nächste gespeicherte Lösung beginnt, damit ihr erstes Bild das gezeigte ist. Genau ist der
 * Überschuss des laufenden Vorgangs (`transientStart`) oder nach dem Ende der stationäre Zustand davor
 * (undefined). Beide gelten nur über demselben Gleichgewicht: hat sich die Temperatur mitgeändert, oder
 * läuft ein Vorgang ohne gespeicherte Lösung, zählt das Bild. `basis` sind die Gebiete des Zustands,
 * zu dem der genaue Anfang gehört, `regions` die des neuen. Wartet schon ein Auftrag (`waiting`),
 * steht das Bild bei dem Stand, den jener mitbekam.
 */
export function nextStart(p: Process, t: number, basis: readonly Region[], regions: readonly Region[], waiting?: { start: TransientStart | undefined }): TransientStart | undefined {
  const running = !waiting && p.duration > 0 && t < p.duration
  const same = sameEquilibrium(running && p.transient ? p.regions : basis, regions)
  if (same && waiting) return waiting.start
  if (same && !running) return undefined
  if (same && p.transient) return transientStart(p, t)
  const tr = p.transient
  const uj = running && tr?.uj ? interp(tr.times, tr.uj, Math.max(0, t)) : shownScalar(p, 'Uj', t)
  return startFromFrame(shownFrame(p, t), regions, shownScalar(p, 'j', t), Number.isFinite(uj) ? uj : undefined)
}

/**
 * Die Uhr einer Simulation: t ist die echte Zeit seit Beginn des letzten Vorgangs, `phase` die
 * Teilchenzeit (Bildschirmzeit mal Faktor). Pause hält beide an; ein Schritt bewegt beide um die
 * Schrittweite. Vor dem Beginn zeigt das Bild den Zustand davor, die Uhr selbst läuft weiter.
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

  /**
   * Ein Bild weiter: dt Bildschirmzeit in s. Mit `still` (reduzierte Bewegung) steht t am Ende des
   * Vorgangs (`end`) statt weiterzulaufen: sonst nähme ein Schritt zurück erst die Wartezeit zurück.
   */
  advance(dtScreen: number, slow: number, factor: number, still: boolean, end = this.t) {
    if (this.paused) return
    if (still) this.t = end
    else {
      this.t += dtScreen / slow
      this.phase += dtScreen * factor
    }
    this.emit()
  }

  /**
   * Ein Schritt um die Schrittweite (Bildschirmzeit), vor oder zurück. Vor dem Beginn zeigt das Bild
   * den Zustand davor, nach dem Ende den Endzustand; die Uhr selbst wird nicht begrenzt, damit n
   * Schritte vor und n zurück genau dasselbe Bild ergeben. Mit `still` (reduzierte Bewegung) stehen
   * die Teilchen, nur der Vorgang macht den Schritt.
   */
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
