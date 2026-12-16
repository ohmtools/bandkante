// Zeitabhängige Diffusion nach einer Änderung (Abschnitt 8 und 10, „Umschalten“): Speicherladung
// abbauen, Abklingen nach Licht aus, Einschwingen nach Licht an. Gelöst auf dem Gitter mit
// implizitem Euler; die Lösungen bleiben gespeichert, damit das Bild eine reine Funktion der
// Simulationszeit ist (Schritt vor und zurück ergeben dasselbe Bild). Der Zeitschritt hängt nicht
// an der Zeitlupe.
import { cv, type Constants } from '@/lib/constants'
import { boundaryFlux, diffusionStep, makeGrid, type Boundary, type Transport } from '@/lib/physics/diffusion'
import { interp } from '@/lib/physics/numeric'
import { lightGeneration, neutralExcess, type JunctionState } from '@/lib/sims/junction'
import type { CrystalState } from '@/lib/sims/crystal'

/** Punkte, mit denen jedes gespeicherte Profil abgelegt wird (gleichmäßig über das Gebiet) */
export const SNAP_POINTS = 160

export type Transient = {
  /** echte Zeit in s */
  times: Float64Array
  /** Strom über der Zeit (A/cm²) */
  j: Float64Array
  /** gespeicherte Profile des Überschusses je Gebiet, gleichmäßig über die neutrale Weite */
  snaps: Record<string, Float32Array[]>
  duration: number
  /** Speicherzeit und Sperrverzögerung (Umschalten), sonst NaN */
  ts: number
  trr: number
  /** Sperrstrom während der Speicherzeit */
  jR: number
}

function resample(x: Float64Array, y: ArrayLike<number>, n = SNAP_POINTS): Float32Array {
  const out = new Float32Array(n)
  const L = x[x.length - 1]
  for (let i = 0; i < n; i++) out[i] = interp(x, y, (L * i) / (n - 1))
  return out
}

/**
 * pn-Übergang: von `from` nach `to`. Gelöst wird in beiden Bahngebieten mit den Größen von `to`, in
 * örtlichen Koordinaten (0 am Rand der RLZ, die neutrale Weite am Kontakt). Springt U auf Sperr,
 * solange am Rand noch p′ > 0 ist, fließt der Sperrstrom konstant weiter: j_R = |U|/R_V.
 */
export function junctionTransient(from: JunctionState, to: JunctionState, c: Constants): Transient {
  const q = cv(c, 'q')
  const sides = (to.params.metal ? ['n'] : ['p', 'n']) as ('p' | 'n')[]
  const tauMin = Math.min(...sides.map((s) => to[s].tau))
  const dt = tauMin / 100
  const duration = 6 * to.tauMain
  const steps = Math.min(1500, Math.ceil(duration / dt))
  const dtUse = duration / steps
  const lg = lightGeneration(c, to.params, to.mat.Wg)
  const setup = sides.map((side) => {
    const sd = to[side]
    const len = sd.wNeutral
    const x = makeGrid(len, Math.min(sd.L, len), 400)
    // Anfangsprofil: das Profil von `from`, über die relative Lage auf das neue Gitter gelegt
    const start = neutralExcess(c, from, side)
    const L0 = start.x[start.x.length - 1]
    const c0 = x.map((xi) => interp(start.x, start.ex, (xi / len) * L0))
    const toReal = (xi: number) => (side === 'p' ? to.params.Wp - to.wp - xi : to.params.Wp + to.wn + xi)
    const g = lg.g0 > 0 ? x.map((xi) => lg.at(toReal(xi))) : null
    const t: Transport = { D: sd.D, v: 0, tau: sd.tau, g }
    return { side, sd, x, c: c0 as Float64Array, t, fwd: from[side].jDiff }
  })
  // Sperrstrom über den Vorwiderstand, aufgeteilt nach den Durchlassströmen vorher
  const jR = to.params.U < 0 ? Math.abs(to.params.U) / cv(c, 'RV') : 0
  const fwdSum = setup.reduce((a, s) => a + Math.max(0, s.fwd), 0)
  let limited = jR > 0 && setup.some((s) => s.c[0] > 0)
  const extra = to.j.rlz + to.j.photo + to.j.breakdown + to.j.tunnel
  const times = new Float64Array(steps + 1)
  const jArr = new Float64Array(steps + 1)
  const snaps: Record<string, Float32Array[]> = {}
  for (const s of setup) snaps[s.side] = [resample(s.x, s.c)]
  // Strom zur Zeit 0: noch der alte
  jArr[0] = from.j.total
  let ts = NaN
  let trr = NaN
  for (let k = 1; k <= steps; k++) {
    let j = 0
    for (const s of setup) {
      let left: Boundary
      if (limited) {
        const share = fwdSum > 0 ? Math.max(0, s.fwd) / fwdSum : 1 / setup.length
        left = { kind: 'flux', flux: (-jR * share) / q }
      } else left = { kind: 'value', value: s.sd.excess }
      const right: Boundary = { kind: 'value', value: 0 }
      const prev = s.c
      s.c = diffusionStep(s.x, s.t, left, right, prev, dtUse)
      j += q * (limited ? (left as { flux: number }).flux : boundaryFlux(s.x, s.t, s.c, 'left', prev, dtUse))
      snaps[s.side].push(resample(s.x, s.c))
    }
    times[k] = k * dtUse
    jArr[k] = limited ? -jR + Math.min(0, extra) : j + extra
    if (limited && setup.every((s) => s.c[0] <= 0)) {
      limited = false
      ts = times[k]
    }
    if (!Number.isNaN(ts) && Number.isNaN(trr) && Math.abs(jArr[k]) < 0.1 * jR) trr = times[k]
  }
  return { times, j: jArr, snaps, duration, ts, trr, jR }
}

/**
 * Halbleiter: Licht an oder aus. Ambipolar mit den Größen von `to` über den ganzen Stab, c = 0 an
 * beiden Kontakten.
 */
export function crystalTransient(from: CrystalState, to: CrystalState, c: Constants): Transient {
  const q = cv(c, 'q')
  const prm = to.params
  const len = prm.length
  const D = (to.L * to.L) / to.tau
  const x = makeGrid(len, Math.min(to.L, len / 10), 400)
  const startX = from.grid
  const startEx = from.excess
  let cur: Float64Array = startX && startEx ? x.map((xi) => interp(startX, startEx, (xi / len) * from.params.length)) : new Float64Array(x.length)
  const half = (cv(c, 'coneCrystal') * len) / 2
  const center = prm.lamp * len
  const g = to.g0 > 0 ? x.map((xi) => (Math.abs(xi - center) <= half ? to.g0 : 0)) : null
  const n0 = to.eq.n
  const p0 = to.eq.p
  const mua = n0 + p0 > 0 ? (n0 - p0) / (n0 / to.mup + p0 / to.mun) : 0
  const t: Transport = { D, v: mua * to.E, tau: to.tau, g }
  const duration = 6 * to.tau
  const steps = 600
  const dt = duration / steps
  const times = new Float64Array(steps + 1)
  const jArr = new Float64Array(steps + 1)
  const snaps: Record<string, Float32Array[]> = { bar: [resample(x, cur)] }
  const mean = (y: Float64Array) => y.reduce((a, b) => a + b, 0) / y.length
  jArr[0] = from.j
  for (let k = 1; k <= steps; k++) {
    cur = diffusionStep(x, t, { kind: 'value', value: 0 }, { kind: 'value', value: 0 }, cur, dt)
    times[k] = k * dt
    jArr[k] = to.jDriftN + to.jDriftP + q * mean(cur) * (to.vn + to.vp)
    snaps.bar.push(resample(x, cur))
  }
  return { times, j: jArr, snaps, duration, ts: NaN, trr: NaN, jR: 0 }
}

/** Profil zu einer Zeit, linear zwischen den gespeicherten Schritten */
export function snapAt(tr: Transient, key: string, t: number): Float32Array | null {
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
  const out = new Float32Array(a.length)
  for (let k = 0; k < a.length; k++) out[k] = a[k] + f * (b[k] - a[k])
  return out
}

export function currentAt(tr: Transient, t: number): number {
  return interp(tr.times, tr.j, t)
}
