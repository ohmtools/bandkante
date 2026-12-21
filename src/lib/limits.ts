// Grenzen der Regler: Einstellungen, bei denen das Bauelement zerstört wäre oder das Modell nicht mehr
// gilt, sind verboten. Ein Regler bleibt an der Grenze stehen (restrict), der Punkt der Landkarte
// ebenso; verbotene Zellen der Landkarte bleiben leer. Die Grenzen stehen im Register (Gruppe
// „limits“) und folgen dem Skript: Effekte, die es bespricht, bleiben erreichbar, extreme Randfälle
// (Durchgriff, Substratdiode in Durchlass, Zener-Durchbruch am Kollektor …) nicht.
import { cv, type Constants, type Material } from '@/lib/constants'
import { MODELS, type Params } from '@/lib/models'
import { PARAMS, signedPos } from '@/lib/params'
import { allFinite } from '@/lib/physics/numeric'
import { breakdown } from '@/lib/physics/semiconductor'
import type { BipolarParams, BipolarState } from '@/lib/sims/bipolar'
import { BIPOLAR_UCE } from '@/lib/sims/common'
import type { CrystalState } from '@/lib/sims/crystal'
import type { JunctionState } from '@/lib/sims/junction'
import type { MosfetParams, MosfetState } from '@/lib/sims/mosfet'
import type { Sim } from '@/lib/sims'

/**
 * Warum eine Einstellung verboten ist: zu viel Strom, Durchbruch des BE-Übergangs (kennt das Modell
 * nicht), Zener-Durchbruch am Kollektor, Durchgriff der Basis, Durchbruch des Oxids, Emitter schwächer
 * dotiert als die Basis, Substratdiode in Durchlass, U_CE jenseits ihres Reglers (dorthin führt nur
 * die Landkarte mit U_BC als Achse), kein endliches Ergebnis
 */
export const LIMITS = ['current', 'breakdown', 'zener', 'punch', 'oxide', 'doping', 'substrate', 'range', 'solver'] as const
export type Limit = (typeof LIMITS)[number]

/** Welche Grenzen eine Einstellung verletzt (leer: erlaubt) */
export function violatedLimits(sim: Sim, params: Params, c: Constants): Limit[] {
  try {
    return limitsOfState(sim, params, MODELS[sim].evaluate(params, c, { profiles: false, quick: true }), c)
  } catch {
    return ['solver']
  }
}

/** Dasselbe mit dem schon gerechneten Zustand (Landkarte) */
export function limitsOfState(sim: Sim, params: Params, state: unknown, c: Constants): Limit[] {
  const out: Limit[] = []
  const jMax = cv(c, 'jMax')
  try {
    switch (sim) {
      case 'crystal': {
        const s = state as CrystalState
        if (!allFinite([s.j, s.sigma])) out.push('solver')
        else if (Math.abs(s.j) > jMax) out.push('current')
        break
      }
      case 'junction': {
        const s = state as JunctionState
        if (!allFinite([s.j.total, s.Uj, s.w])) out.push('solver')
        else if (Math.abs(s.j.total) > jMax) out.push('current')
        break
      }
      case 'bipolar': {
        const p = params as BipolarParams
        const s = state as BipolarState
        if (!allFinite([s.j.E, s.j.B, s.j.C])) {
          out.push('solver')
          break
        }
        if (Math.max(Math.abs(s.j.E), Math.abs(s.j.B), Math.abs(s.j.C)) > jMax) out.push('current')
        if (s.punch) out.push('punch')
        if (p.NE < p.NB) out.push('doping')
        // Am Kollektor nur die Lawine (S. 146, 236): ein Übergang, der schon durch den Zener-Effekt
        // bricht, ist kein Kollektor. Den Durchbruch des BE-Übergangs kennt das Modell nicht.
        if (s.br.avalanche === 0) out.push('zener')
        if (p.UBE < 0 && -p.UBE > breakdown(c, s.mat.Wg, p.NE, p.NB, p.T).U) out.push('breakdown')
        // Mit Spielraum: die Kennlinien rechnen genau an den Enden des Reglers
        if (p.UCE < BIPOLAR_UCE.min - 1e-9 || p.UCE > BIPOLAR_UCE.max + 1e-9) out.push('range')
        break
      }
      case 'mosfet': {
        const p = params as MosfetParams
        const s = state as MosfetState
        if (!allFinite([s.ID, s.Uth, s.Eox])) {
          out.push('solver')
          break
        }
        // Ströme je µm Weite (WIDTH)
        if (Math.abs(s.ID) > cv(c, 'IDmax') || Math.abs(s.IBD) > cv(c, 'IDmax')) out.push('current')
        if (Math.abs(s.Eox) > cv(c, 'EoxBD')) out.push('oxide')
        // Das Skript kennt die Substratdioden nur gesperrt (S. 290–296)
        if (p.UBS - p.UDS > cv(c, 'thSubDiode') || p.UBS > cv(c, 'thSubDiode')) out.push('substrate')
        break
      }
    }
  } catch {
    out.push('solver')
  }
  return out
}

/** Ob ein schon gerechneter Zustand erlaubt ist: Kennlinien enden an der Grenze */
export function within(sim: Sim, params: Params, state: unknown, c: Constants): boolean {
  return limitsOfState(sim, params, state, c).length === 0
}

export function allowed(sim: Sim, params: Params, c: Constants): boolean {
  return violatedLimits(sim, params, c).length === 0
}

const STEPS = 18

/** Position 0…1 eines Parameters auf seinem Regler (Spannungen nach Material und Konstanten) */
function posOf(sim: Sim, key: string, p: Params, c: Constants): number {
  const sp = PARAMS[sim].find((s) => s.key === key)!
  return sp.toPos(p[key] as number, c, p.material as Material | undefined)
}

function atPos(sim: Sim, key: string, pos: number, p: Params, c: Constants): number {
  const sp = PARAMS[sim].find((s) => s.key === key)!
  return sp.fromPos(pos, c, p.material as Material | undefined)
}

/**
 * Die Spannungen auf die Enden ihrer Regler begrenzt (sie hängen vom Material und von W_g ab: GaN bis
 * 3,6 V, Silizium bis 1 V); dasselbe Objekt, wenn alle darauf liegen
 */
function onSliders(sim: Sim, p: Params, c: Constants): Params {
  let q = p
  for (const s of PARAMS[sim]) {
    if (s.kind !== 'voltage') continue
    const v = p[s.key] as number
    const on = Math.min(atPos(sim, s.key, 1, p, c), Math.max(atPos(sim, s.key, 0, p, c), v))
    if (on !== v) q = { ...q, [s.key]: on }
  }
  return q
}

/** Die Spannungen auf ihren Reglern zur Mitte (0 V) hin, bis die Einstellung erlaubt ist; sonst null */
export function towardZero(sim: Sim, p: Params, c: Constants): Params | null {
  if (allowed(sim, p, c)) return p
  const volts = PARAMS[sim].filter((s) => s.kind === 'voltage').map((s) => s.key)
  const pos = Object.fromEntries(volts.map((k) => [k, posOf(sim, k, p, c)]))
  const at = (f: number): Params => {
    const q: Params = { ...p }
    for (const k of volts) q[k] = f === 0 ? 0 : atPos(sim, k, 0.5 + f * (pos[k] - 0.5), p, c)
    return q
  }
  if (!allowed(sim, at(0), c)) return null
  let lo = 0
  let hi = 1
  for (let i = 0; i < STEPS; i++) {
    const mid = (lo + hi) / 2
    if (allowed(sim, at(mid), c)) lo = mid
    else hi = mid
  }
  return at(lo)
}

/** Schon geprüfte Einstellungen (nie verändert, jede Änderung ist ein neues Objekt) */
const checked = new WeakMap<Params, { sim: Sim; c: Constants; valid: Params }>()

/**
 * Die Änderung `patch` an `prev`, höchstens bis zur Grenze: die geänderten Zahlen wandern auf ihren
 * Reglern von `prev` zum Ziel und bleiben vor der ersten verbotenen Stelle stehen. Eine Auswahl
 * (Material, Typ, Kontakt) springt, die Spannungen dabei höchstens an die Enden ihrer neuen Regler;
 * ist sie dann verboten, gehen sie zur Mitte hin. War schon `prev` verboten (die Konstanten
 * verbieten selbst den Ausgangszustand), gilt die Änderung unverändert.
 */
export function restrict(sim: Sim, prev: Params, patch: Params, c: Constants): Params {
  const specs = PARAMS[sim]
  const changedChoice = Object.keys(patch).some((k) => {
    const sp = specs.find((s) => s.key === k)
    return sp?.kind === 'choice' && patch[k] !== prev[k]
  })
  const wanted = { ...prev, ...patch }
  const next = changedChoice ? onSliders(sim, wanted, c) : wanted
  if (allowed(sim, next, c)) {
    // schon geprüft: beim Ziehen rechnet `sanitize` dafür nicht noch einmal
    if (onSliders(sim, next, c) === next) checked.set(next, { sim, c, valid: next })
    return next
  }
  if (!allowed(sim, prev, c)) return next
  if (changedChoice) return towardZero(sim, next, c) ?? prev
  const keys = Object.keys(patch).filter((k) => {
    const sp = specs.find((s) => s.key === k)
    return sp !== undefined && sp.kind !== 'choice' && typeof patch[k] === 'number' && patch[k] !== prev[k]
  })
  if (keys.length === 0) return prev
  // „ohne“ (0) hat keine logarithmische Position: dorthin springt der Wert
  const from = Object.fromEntries(keys.map((k) => [k, posOf(sim, k, prev, c)]))
  const to = Object.fromEntries(keys.map((k) => [k, posOf(sim, k, next, c)]))
  const at = (t: number): Params => {
    const q: Params = { ...next }
    for (const k of keys) q[k] = t === 1 ? next[k] : t === 0 ? prev[k] : atPos(sim, k, from[k] + t * (to[k] - from[k]), prev, c)
    return q
  }
  let lo = 0
  let hi = 1
  for (let i = 0; i < STEPS; i++) {
    const mid = (lo + hi) / 2
    if (allowed(sim, at(mid), c)) lo = mid
    else hi = mid
  }
  let stop = at(lo)
  // Liegt die Grenze genau bei 0 V, endet die Suche knapp daneben (−1,4·10⁻¹¹ V): dann gilt 0 V
  for (const k of keys) {
    const s = (t: number) => signedPos(from[k] + t * (to[k] - from[k]))
    if (specs.find((x) => x.key === k)?.kind !== 'voltage' || s(lo) * s(hi) > 0) continue
    const zero = { ...stop, [k]: 0 }
    if (allowed(sim, zero, c)) stop = zero
  }
  return stop
}

/**
 * Was von einer Einstellung gilt (Link, Voreinstellung, Schatten, geänderte Konstanten): sie selbst
 * (dasselbe Objekt), wenn sie erlaubt ist, sonst die Spannungen auf ihre Regler begrenzt und zur
 * Mitte hin, sonst `fallback`. Verbieten die Konstanten auch den, gilt sie bis auf die Enden der
 * Regler unverändert: sonst bewegte sich kein Regler mehr. App leitet damit den gezeigten Zustand
 * aus dem gewünschten ab; geprüft wird jede Einstellung je Satz Konstanten nur einmal.
 */
export function sanitize(sim: Sim, p: Params, c: Constants, fallback: Params): Params {
  const hit = checked.get(p)
  if (hit && hit.sim === sim && hit.c === c) return hit.valid
  const on = onSliders(sim, p, c)
  const valid = towardZero(sim, on, c) ?? (allowed(sim, fallback, c) ? fallback : on)
  checked.set(p, { sim, c, valid })
  return valid
}
