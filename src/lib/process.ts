// Ein Vorgang nach jeder Änderung (Abschnitt 7, „Bewegung und Zeitlupe“): Das Bild gleitet vom
// gezeigten in den neuen Zustand, mit der Hauptzeit der Simulation (Lebensdauer, Laufzeit). Wo eine
// echte Diffusion in der Zeit zählt (Speicherladung, Licht aus und an), kommen die Profile aus den
// gespeicherten Lösungen. Das Bild ist eine reine Funktion der Simulationszeit t.
import { densityAt, frameAt as fieldAt, lerpFrame, samePlaces, type Frame } from '@/lib/frame'
import { interp } from '@/lib/physics/numeric'
import { SNAP_POINTS, approach, snapAt, solvedAt, type Transient, type TransientStart } from '@/lib/transient'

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
}

/** Anfang (am RLZ-Rand) und Ende eines Gebiets im Bild */
function placeOf(r: Region, f: Frame): [number, number] {
  const z = r.zone !== undefined ? f.zones[r.zone] : null
  if (!z) return [r.u0, r.u1]
  return r.reversed ? [z.u1, z.u0] : [z.u0, z.u1]
}

/** Minorität aus der Majorität: n·p = n_i² */
const minorOf = (major: number, lnNi: number) => Math.exp(2 * lnNi - Math.log(Math.max(major, 1e-300)))

/** Majorität eines Gebiets im Gleichgewicht: am Kontakt ist der Überschuss 0 */
const majorAt = (f: Frame, r: Region) => fieldAt(f, r.minorField === 'n' ? 'p' : 'n', r.u1)

/**
 * Das Gleichgewicht gleitet mit dem Bild vom alten in das neue: n_i und die Ladung der Störstellen
 * (Ausfrieren) im Logarithmus, daraus die Minorität
 */
function equilibriumAt(p: Process, r: Region, k: number): { minor: number; net: number } {
  const from = majorAt(p.from, r)
  const a = Math.max(from - minorOf(from, p.from.scalars.lnNi), 1e-300)
  const b = Math.max(r.major0 - r.minor0, 1e-300)
  const net = Math.exp(Math.log(a) * (1 - k) + Math.log(b) * k)
  const lnNi = p.from.scalars.lnNi * (1 - k) + p.to.scalars.lnNi * k
  return { minor: minorOf(net / 2 + Math.hypot(net / 2, Math.exp(lnNi)), lnNi), net }
}

/**
 * Die gespeicherte Lösung rechnet mit dem Gleichgewicht des Endzustands, gezeigt wird ihr Überschuss
 * über dem gleitenden: Injektion und Licht als Dichte, ein Mangel (vor einer gesperrten RLZ) als Anteil,
 * sonst wäre er größer als das, was da ist, und W_F fiele um Dutzende eV.
 */
const withExcess = (ex: number, minor: number, minor0: number) => (ex >= 0 ? minor + ex : minor * Math.max(0, 1 + ex / Math.max(minor0, 1e-300)))
const excessOf = (density: number, minor: number, minor0: number) => (density >= minor ? density - minor : (density / minor - 1) * minor0)

/**
 * Steigt die Spannung am Übergang, steht am Rand der RLZ in der gespeicherten Lösung von Anfang an die
 * neue Dichte, während die Bänder noch gleiten: W_Fp (W_Fn) stürzte um q·ΔU ab. Die gezeigte Dichte eilt
 * dem gleitenden Bild daher nie voraus. Nur, wenn die angelegte Spannung steigt: Licht hebt U_j über den
 * Photostrom in R_V auch um einige mV, seine Dichte entsteht aber im Lichtkegel und breitet sich aus.
 */
const opens = (p: Process) => p.to.scalars.U > p.from.scalars.U + 1e-3 && p.to.scalars.Uj > p.from.scalars.Uj + 1e-3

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
  return approach(t, p.tau, p.duration)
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

/** Das zuletzt gerechnete Bild je Vorgang: Bauelement, Linse und Oberfläche fragen nach demselben */
const lastShown = new WeakMap<Process, { t: number; frame: Frame }>()

/** Das gezeigte Bild zur Zeit t */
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
  // Gegen Ende geht die gespeicherte Lösung im Logarithmus in den Endzustand über: der Rest des
  // Abklingens springt sonst auf der logarithmischen Achse um Dekaden
  const w = blendAt(p, t)
  // Die Temperatur gleitet als 1/T: dazu passt ln n_i ~ −W_g/(2kT), das geradlinig gleitet
  const UT = 1 / base.scalars.perUT
  const warms = p.from.scalars.perUT !== p.to.scalars.perUT
  // dieselben Stellen der Gebiete in den Bildern davor und danach
  const inFrom = samePlaces(p.from.zones, fr.zones, fr.u)
  const inTo = samePlaces(p.to.zones, fr.zones, fr.u)
  const held = opens(p)
  for (const r of p.regions) {
    const snap = snapAt(p.transient, r.key, Math.max(0, t))
    if (!snap) continue
    const eq = equilibriumAt(p, r, k)
    const [u0, u1] = placeOf(r, fr)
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
      const a0 = inFrom[i]
      const b0 = inTo[i]
      // Untergrenze: die kleinere der beiden stationären Dichten (dazwischen liegt die Lösung). Am
      // gesperrten Rand löscht sich die Summe zu 0 oder Rundungsrauschen aus
      const floor = Math.min(densityAt(p.from, r.minorField, a0), densityAt(p.to, r.minorField, b0))
      const solved = Math.max(withExcess(ex, eq.minor, r.minor0), floor)
      const minorT = held ? Math.min(solved, Math.max(base[r.minorField][i], floor)) : solved
      const majorT = eq.net + minorT
      const nT = r.minorField === 'n' ? minorT : majorT
      const pT = r.minorField === 'n' ? majorT : minorT
      const nB = Math.max(base.n[i], 1e-300)
      const pB = Math.max(base.p[i], 1e-300)
      // Verhältnis zum gleitenden Bild, im Logarithmus
      const dn = (1 - w) * (Math.log(Math.max(nT, 1e-300)) - Math.log(nB))
      const dp = (1 - w) * (Math.log(Math.max(pT, 1e-300)) - Math.log(pB))
      fr.n[i] = nB * Math.exp(dn)
      fr.p[i] = pB * Math.exp(dp)
      // Die Quasi-Fermi-Niveaus folgen den Dichten: W_Fn = W_L − U_T·ln(N_L/n) bei festem W_L. Ändert sich
      // die Temperatur, gleitet der Logarithmus, (W_L − W_Fn)/U_T, statt des Niveaus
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

/** Strom und Leitfähigkeit aus der gespeicherten Lösung, gegen Ende in den Endzustand übergehend */
function solvedScalar(p: Process, key: string, t: number): number | undefined {
  const v = p.transient ? solvedAt(p.transient, key, Math.max(0, t)) : undefined
  const end = p.to.scalars[key]
  if (v === undefined || !Number.isFinite(end)) return v
  const w = blendAt(p, t)
  return (1 - w) * v + w * end
}

/** Ein Wert des Bildes zur Zeit t (für die Plaketten), ohne das ganze Bild zu rechnen */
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
    // Wie in shownFrame: nie vor dem gleitenden Bild, gegen Ende im Logarithmus der Dichte zu ihm hin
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
  return { snaps, j: shownScalar(p, 'j', tt), sigma: shownScalar(p, 'sigma', tt), uj: tr.uj ? interp(tr.times, tr.uj, tt) : undefined }
}

/**
 * Die Minorität eines Bilds über der Lage in einem Gebiet (0 am Rand der RLZ, 1 am Kontakt). Das Bild
 * liegt auf einem Raster: zwischen dem Rand der RLZ und dem ersten Punkt im Gebiet gilt dessen Wert
 * (sonst mischte sich die Dichte der RLZ hinein), dazwischen linear, wie die gespeicherte Lösung (am
 * gesperrten Rand ist die Dichte praktisch 0, ihr Logarithmus zöge alles mit).
 */
function minorityIn(f: Frame, r: Region): (s: number) => number {
  const N = f.u.length - 1
  const [u0, u1] = placeOf(r, f)
  const lo = Math.ceil(Math.min(u0, u1) * N - 1e-9) / N
  const hi = Math.floor(Math.max(u0, u1) * N + 1e-9) / N
  return (s) => interp(f.u, f[r.minorField], Math.max(lo, Math.min(hi, u0 + (u1 - u0) * s)))
}

/** Der Anfang aus dem Bild selbst: der Überschuss ist die gezeigte Dichte über ihrem Gleichgewicht am Kontakt */
function startFromFrame(fr: Frame, regions: readonly Region[], j: number, uj?: number): TransientStart {
  const snaps: Record<string, Float64Array> = {}
  for (const r of regions) {
    const minor = minorOf(majorAt(fr, r), fr.scalars.lnNi)
    const shown = minorityIn(fr, r)
    snaps[r.key] = Float64Array.from({ length: SNAP_POINTS }, (_, k) => excessOf(shown(k / (SNAP_POINTS - 1)), minor, r.minor0))
  }
  return { snaps, j, sigma: fr.scalars.sigma, uj }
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
