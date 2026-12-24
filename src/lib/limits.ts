import { cv, type Constants, type Material } from '@/lib/constants'
import { MODELS, type Params } from '@/lib/models'
import { onTrack, PARAMS, signedPos, spec } from '@/lib/params'
import { allFinite } from '@/lib/physics/numeric'
import { breakdown } from '@/lib/physics/semiconductor'
import type { BipolarParams, BipolarState } from '@/lib/sims/bipolar'
import { BIPOLAR_UCE } from '@/lib/sims/common'
import type { CrystalState } from '@/lib/sims/crystal'
import type { JunctionState } from '@/lib/sims/junction'
import type { MosfetParams, MosfetState } from '@/lib/sims/mosfet'
import type { Sim } from '@/lib/sims'

/**
 * breakdown: base-emitter junction; zener: collector; punch: base; doping: emitter below base; solver: no finite result;
 * range: U_CE beyond its slider, where only the map with U_BC as an axis leads
 */
export const LIMITS = ['current', 'breakdown', 'zener', 'punch', 'oxide', 'doping', 'substrate', 'range', 'solver'] as const
export type Limit = (typeof LIMITS)[number]

export function violatedLimits(sim: Sim, params: Params, c: Constants): Limit[] {
  try {
    return limitsOfState(sim, params, MODELS[sim].evaluate(params, c, { profiles: false, quick: true }), c)
  } catch {
    return ['solver']
  }
}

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
        // the script knows only avalanche at the collector (p. 146, 236)
        if (s.br.avalanche === 0) out.push('zener')
        if (p.UBE < 0 && -p.UBE > breakdown(c, s.mat.Wg, p.NE, p.NB, p.T).U) out.push('breakdown')
        // with some tolerance: the characteristics compute exactly at the ends of the slider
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
        if (Math.abs(s.ID) > cv(c, 'IDmax') || Math.abs(s.IBD) > cv(c, 'IDmax') || s.jG > jMax) out.push('current')
        if (Math.abs(s.Eox) > cv(c, 'EoxBD')) out.push('oxide')
        // the script knows the substrate diodes only in reverse bias (p. 290–296)
        if (p.UBS - p.UDS > cv(c, 'thSubDiode') || p.UBS > cv(c, 'thSubDiode')) out.push('substrate')
        break
      }
    }
  } catch {
    out.push('solver')
  }
  return out
}

export function within(sim: Sim, params: Params, state: unknown, c: Constants): boolean {
  return limitsOfState(sim, params, state, c).length === 0
}

export function allowed(sim: Sim, params: Params, c: Constants): boolean {
  return violatedLimits(sim, params, c).length === 0
}

const STEPS = 18

function posOf(sim: Sim, key: string, p: Params, c: Constants): number {
  const sp = PARAMS[sim].find((s) => s.key === key)!
  return sp.toPos(p[key] as number, c, p.material as Material | undefined)
}

function atPos(sim: Sim, key: string, pos: number, p: Params, c: Constants): number {
  const sp = PARAMS[sim].find((s) => s.key === key)!
  return sp.fromPos(pos, c, p.material as Material | undefined)
}

/** The ends of a slider depend on the material and W_g. Returns the same object if every voltage is on its slider */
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

/** Works because settings are never mutated: every change is a new object */
const checked = new WeakMap<Params, { sim: Sim; c: Constants; valid: Params }>()

export function restrict(sim: Sim, prev: Params, patch: Params, c: Constants): Params {
  const specs = PARAMS[sim]
  const changedChoice = Object.keys(patch).some((k) => {
    const sp = specs.find((s) => s.key === k)
    return sp?.kind === 'choice' && patch[k] !== prev[k]
  })
  const wanted = { ...prev, ...patch }
  const next = changedChoice ? onSliders(sim, wanted, c) : wanted
  if (allowed(sim, next, c)) {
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
  // On the map along U_BE the voltage U_BC stays, and U_CE follows from both, also beyond the end of its slider
  const UBC = (p: Params) => (p.UBE as number) - (p.UCE as number)
  const holdsUBC = keys.includes('UBE') && keys.includes('UCE') && Math.abs(UBC(next) - UBC(prev)) < 1e-9
  const moved = holdsUBC ? keys.filter((k) => k !== 'UCE') : keys
  const follow = (q: Params): Params => (holdsUBC ? { ...q, UCE: (q.UBE as number) - UBC(prev) } : q)
  const from = Object.fromEntries(moved.map((k) => [k, posOf(sim, k, prev, c)]))
  const to = Object.fromEntries(moved.map((k) => [k, posOf(sim, k, next, c)]))
  const at = (t: number): Params => {
    if (t === 0) return { ...next, ...Object.fromEntries(keys.map((k) => [k, prev[k]])) }
    if (t === 1) return next
    const q: Params = { ...next }
    for (const k of moved) q[k] = atPos(sim, k, from[k] + t * (to[k] - from[k]), prev, c)
    return follow(q)
  }
  let lo = 0
  let hi = 1
  for (let i = 0; i < STEPS; i++) {
    const mid = (lo + hi) / 2
    if (allowed(sim, at(mid), c)) lo = mid
    else hi = mid
  }
  let stop = at(lo)
  // with the limit exactly at 0 V the search ends just beside it (−1.4·10⁻¹¹ V)
  for (const k of moved) {
    const s = (t: number) => signedPos(from[k] + t * (to[k] - from[k]))
    if (specs.find((x) => x.key === k)?.kind !== 'voltage' || s(lo) * s(hi) > 0) continue
    const zero = follow({ ...stop, [k]: 0 })
    if (allowed(sim, zero, c)) stop = zero
  }
  return stop
}

export function sanitize(sim: Sim, p: Params, c: Constants, fallback: Params): Params {
  const hit = checked.get(p)
  if (hit && hit.sim === sim && hit.c === c) return hit.valid
  const on = onSliders(sim, p, c)
  const valid = towardZero(sim, on, c) ?? (allowed(sim, fallback, c) ? fallback : on)
  checked.set(p, { sim, c, valid })
  return valid
}

/** A change by hand: it goes as far as the model allows; `limit` says what stopped it */
export function changeParams(sim: Sim, params: Params, patch: Params, c: Constants, fallback: Params): { params: Params; limit: Limit | null } {
  const prev = sanitize(sim, params, c, fallback)
  const next = restrict(sim, prev, patch, c)
  const wanted = { ...prev, ...patch }
  // All of `wanted`: a choice (the material) can also move voltages.
  const stopped = Object.keys(wanted).some((k) => next[k] !== wanted[k])
  return { params: next, limit: stopped ? (violatedLimits(sim, wanted, c)[0] ?? null) : null }
}

/** The marks that the slider of `key` can go to: on its track and within the limits */
export function reachable<M extends { at: number }>(sim: Sim, key: string, marks: readonly M[], params: Params, c: Constants): M[] {
  return marks.filter((mark) => onTrack(spec(sim, key), mark.at, c, params.material as Material | undefined) && allowed(sim, { ...params, [key]: mark.at }, c))
}
