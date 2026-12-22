// Zeitabhängige Diffusion nach einer Änderung (Abschnitt 8 und 10, „Umschalten“): Speicherladung
// abbauen, Abklingen nach Licht aus, Einschwingen nach Licht an. Gelöst auf dem Gitter mit
// implizitem Euler; die Lösungen bleiben gespeichert, damit das Bild eine reine Funktion der
// Simulationszeit ist (Schritt vor und zurück ergeben dasselbe Bild). Der Zeitschritt hängt nicht
// an der Zeitlupe.
import { cv, type Constants } from '@/lib/constants'
import { boundaryFlux, diffusionStep, gradedGrid, makeGrid, type Boundary, type Transport } from '@/lib/physics/diffusion'
import { interp } from '@/lib/physics/numeric'
import { effectiveLength } from '@/lib/physics/semiconductor'
import { depletionEdges, lightGeneration, neutralExcess, type JunctionState } from '@/lib/sims/junction'
import type { CrystalState } from '@/lib/sims/crystal'

/** Punkte, mit denen jedes gespeicherte Profil abgelegt wird (gleichmäßig über das Gebiet) */
export const SNAP_POINTS = 160

export type Transient = {
  /** echte Zeit in s */
  times: Float64Array
  /** Strom über der Zeit (A/cm²) */
  j: Float64Array
  /** Halbleiter: Leitfähigkeit über der Zeit (S/cm), aus demselben Überschuss wie der Strom */
  sigma?: Float64Array
  /**
   * gespeicherte Profile des Überschusses je Gebiet, gleichmäßig über die neutrale Weite; doppelt genau,
   * weil Überschuss und Gleichgewicht sich fast zu 0 ergänzen können
   */
  snaps: Record<string, Float64Array[]>
  duration: number
  /** Speicherzeit und Sperrverzögerung (Umschalten), sonst NaN */
  ts: number
  trr: number
  /** Sperrstrom während der Speicherzeit */
  jR: number
  /**
   * pn-Übergang: Spannung am Übergang über der Zeit. In der Speicherphase bleibt sie in Durchlass,
   * bis die Ladung am Rand der RLZ abgebaut ist; Bänder und RLZ folgen ihr.
   */
  uj?: Float64Array
}

/**
 * Löst ein Vorgang einen noch laufenden ab, beginnt er bei dessen gezeigtem Stand: dem Überschuss je
 * Gebiet (wie die gespeicherten Profile gleichmäßig über die relative Lage abgelegt), dem Strom und
 * beim pn-Übergang der Spannung am Übergang. Ohne ihn beginnt er im stationären Zustand von `from`.
 */
export type TransientStart = { snaps: Record<string, Float64Array>; j: number; sigma?: number; uj?: number }

/** Anteil des Wegs zur Zeit t: exponentielle Annäherung mit der Hauptzeit, am Ende genau 1 */
export function approach(t: number, tau: number, duration: number): number {
  return (1 - Math.exp(-t / tau)) / (1 - Math.exp(-duration / tau))
}

/** Wert eines gleichmäßig abgelegten Profils an der relativen Lage s (0 bis 1) */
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
  // (L·i)/i ist nicht immer genau L: knapp vor dem Kontakt bliebe ein Rest des Überschusses, der bei
  // einem winzigen Gleichgewicht (Kälte, GaN) um Dutzende Dekaden darüber liegt
  out[n - 1] = y[y.length - 1]
  return out
}

/**
 * pn-Übergang: von `from` nach `to`. Gelöst wird in beiden Bahngebieten mit den Größen von `to`, in
 * örtlichen Koordinaten (0 am Rand der RLZ, die neutrale Weite am Kontakt). Springt U auf Sperr,
 * solange noch Ladung gespeichert ist, fließt der Sperrstrom konstant weiter: j_R = |U|/R_V. Die
 * Spannung U_j am Übergang ist dabei für beide Seiten dieselbe: an den Rändern steht
 * n′ = n_p0·(e^(U_j/U_T) − 1) und p′ = p_n0·(e^(U_j/U_T) − 1), nie unter −n_p0 und −p_n0.
 */
export function junctionTransient(from: JunctionState, to: JunctionState, c: Constants, start?: TransientStart): Transient {
  const q = cv(c, 'q')
  const sides = (to.params.metal ? ['n'] : ['p', 'n']) as ('p' | 'n')[]
  const tauMin = Math.min(...sides.map((s) => to[s].tau))
  // Sperrstrom über den Vorwiderstand, solange Ladung gespeichert ist
  const jR = to.params.U < 0 ? Math.abs(to.params.U) / cv(c, 'RV') : 0
  const lg = lightGeneration(c, to.params, to.mat.Wg)
  const [edgeP, edgeN] = depletionEdges(to.params, to.p, to.n)
  const setup = sides.map((side) => {
    const sd = to[side]
    const len = sd.wNeutral
    // fein am Rand der RLZ, nach außen gröber: höchstens 1500 Abstände je Seite
    const x = gradedGrid(len, Math.min(sd.L, len))
    // Anfangsprofil: das gezeigte eines abgelösten Vorgangs oder das stationäre von `from`, über die
    // relative Lage auf das neue Gitter gelegt
    const shown = start?.snaps[side]
    const steady = shown ? null : neutralExcess(c, from, side)
    const c0 = shown
      ? x.map((xi) => sampleRel(shown, xi / len))
      : x.map((xi) => interp(steady!.x, steady!.ex, (xi / len) * steady!.x[steady!.x.length - 1]))
    const toReal = (xi: number) => (side === 'p' ? edgeP - xi : edgeN + xi)
    const g = lg.g0 > 0 ? x.map((xi) => lg.at(toReal(xi))) : null
    const t: Transport = { D: sd.D, v: 0, tau: sd.tau, g }
    // Füllt die RLZ das Gebiet fast aus, rechnet der stationäre Strom mit mindestens zwei Debye-Längen
    // (wDiff, siehe diffusionWidth): der Fluss am Rand ebenso, sonst endete der Vorgang bei einem anderen Strom
    const qF = (q * effectiveLength(len, sd.L)) / effectiveLength(sd.wDiff, sd.L)
    return { side, sd, x, c: c0 as Float64Array, t, qF }
  })
  // Die Speicherzeit (t_s ≈ τ·ln(1 + j_F/j_R), S. 133) kommt zur Dauer hinzu. Beginnt der Vorgang
  // mitten in einem anderen, zählt die gespeicherte Ladung: j_F = Q/τ
  const charge = start ? setup.reduce((acc, s) => acc + (q * trapezoid(s.x, s.c)) / s.sd.tau, 0) : 0
  const jF = Math.max(0, start ? Math.max(start.j, charge) : from.j.total)
  const tsEstimate = jR > 0 ? to.tauMain * Math.log1p(jF / jR) : 0
  const duration = 6 * to.tauMain + tsEstimate
  const dt = tauMin / 100
  const steps = Math.min(1500, Math.ceil(duration / dt))
  const dtUse = duration / steps
  // Nur aus dem Durchlass heraus: Minoritäten von einer höheren Temperatur sind keine Speicherladung
  const uj0 = start?.uj ?? from.Uj
  let limited = jR > 0 && uj0 > 0 && setup.some((s) => s.c[0] > 0)
  // Was nicht aus den Bahngebieten kommt: RLZ, Durchbruch, Tunnel, unter dem Metall die thermische Emission
  // und vom Licht nur der Teil in der RLZ (den Rest liefert der Fluss am Rand, die Erzeugung steckt im
  // Transport)
  const photoRlz = -q * lg.g0 * Math.max(0, Math.min(edgeN, lg.to) - Math.max(edgeP, lg.from))
  const extra = to.j.rlz + to.j.therm + (lg.g0 > 0 ? photoRlz : 0) + to.j.breakdown + to.j.tunnel
  const times = new Float64Array(steps + 1)
  const jArr = new Float64Array(steps + 1)
  const uj = new Float64Array(steps + 1)
  const snaps: Record<string, Float64Array[]> = {}
  for (const s of setup) snaps[s.side] = [resample(s.x, s.c)]
  // Strom und Spannung zur Zeit 0: noch die alten (die gezeigten eines abgelösten Vorgangs)
  jArr[0] = start ? start.j : from.j.total
  uj[0] = uj0
  const UT = to.mat.UT
  let ts = NaN
  let trr = NaN
  const right: Boundary = { kind: 'value', value: 0 }
  // Randwert relativ zur Minorität im Gleichgewicht, e^(U_j/U_T) − 1, am Ende des Vorgangs
  const xEnd = Math.max(...setup.map((s) => s.sd.excess / s.sd.minor0))
  for (let k = 1; k <= steps; k++) {
    let j = 0
    if (limited) {
      // Die Lösung hängt linear vom Randwert ab: zwei Schritte je Seite, dann U_j aus j = −j_R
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
        // die Ladung ist abgebaut: ab hier die Spannung von `to` am Übergang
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
      // Randwert n′ = n_p0·(e^(U_j/U_T) − 1): x = e^(U_j/U_T) − 1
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

/**
 * Halbleiter: Licht an oder aus. Ambipolar mit den Größen von `to` über den ganzen Stab, c = 0 an
 * beiden Kontakten.
 */
export function crystalTransient(from: CrystalState, to: CrystalState, c: Constants, start?: TransientStart): Transient {
  const q = cv(c, 'q')
  const prm = to.params
  const len = prm.length
  const D = (to.L * to.L) / to.tau
  // Das Gitter wie die stationäre Lösung (mit Drift die kürzere Länge, der Lichtkegel), aber mit
  // höchstens 4000 Abständen: 600 Zeitschritte auf 40 000 Punkten dauerten Sekunden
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
  // ambipolare Beweglichkeit beim Überschuss mit Licht, wie in der stationären Lösung
  const t: Transport = { D, v: lit.muAmbi * to.E, tau: to.tau, g }
  const duration = 6 * to.tau
  const steps = 600
  const dt = duration / steps
  const times = new Float64Array(steps + 1)
  const jArr = new Float64Array(steps + 1)
  const sigma = new Float64Array(steps + 1)
  const snaps: Record<string, Float64Array[]> = { bar: [resample(x, cur)] }
  const mean = (y: Float64Array) => y.reduce((a, b) => a + b, 0) / y.length
  // Der Überschuss folgt der Lösung. Was sich durch Temperatur und Spannung sonst ändert (der Strom ohne
  // ihn und das Tempo der Träger, ebenso Leitfähigkeit und Beweglichkeit), gleitet wie das Bild
  jArr[0] = start ? start.j : from.j
  sigma[0] = start?.sigma ?? from.sigma
  const first = mean(cur)
  // Mitten in einem anderen Vorgang sind Tempo und Beweglichkeit noch nicht die von `from`: das Tempo
  // j/σ aus dem gezeigten Stand, und der Überschuss trägt nie mehr als alles (sonst flösse j rückwärts)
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

/** Profil zu einer Zeit, linear zwischen den gespeicherten Schritten */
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

/** Werte, die der gespeicherten Lösung folgen statt mit der Hauptzeit zu gleiten: `undefined` für alle anderen */
export function solvedAt(tr: Transient, key: string, t: number): number | undefined {
  const y = key === 'j' ? tr.j : key === 'sigma' ? tr.sigma : undefined
  return y && interp(tr.times, y, t)
}
