import { DEF, withChanges, withinLimits, type Constants, type Material } from '@/lib/constants'
import type { Params } from '@/lib/models'
import { PARAMS } from '@/lib/params'
import { SIMS, type Sim } from '@/lib/sims'

export type LinkState = {
  sim: Sim
  params: Record<string, unknown>
  lens: string | null
  /** only those that differ from the defaults */
  constants: Record<string, number>
  /** the link names parameters: then exactly its constants apply */
  hasParams: boolean
}

/** Places of the lamp and the cut, 0 to 1: they have no slider, so they are not in PARAMS */
const EXTRAS = ['lamp', 'cut'] as const

/** `Number('')` is 0, but a truncated link must not set anything */
const num = (s: string) => (s.trim() === '' ? NaN : Number(s))

/** The shorter of the two forms that read back as the same number: 0.03, 300, 4.5e14, 1e18 */
function fmt(v: number): string {
  const plain = String(v)
  const exp = v.toExponential().replace('e+', 'e')
  return exp.length < plain.length ? exp : plain
}

export function toHash(sim: Sim, params: Record<string, unknown>, lens: string | null, constants: Record<string, number>): string {
  const sp = new URLSearchParams()
  sp.set('sim', sim)
  for (const spec of PARAMS[sim]) {
    const v = params[spec.key]
    if (typeof v === 'number') sp.set(spec.key, fmt(v))
    else if (typeof v === 'boolean') sp.set(spec.key, v ? '1' : '0')
    else if (typeof v === 'string') sp.set(spec.key, v)
  }
  for (const extra of EXTRAS) {
    const v = params[extra]
    if (typeof v === 'number') sp.set(extra, fmt(v))
  }
  if (lens) sp.set('lens', lens)
  for (const [k, v] of Object.entries(constants)) sp.set(`c.${k}`, fmt(v))
  return `#${sp.toString()}`
}

export function fromHash(hash: string, initials: Record<Sim, Record<string, unknown>>): LinkState | null {
  const text = hash.replace(/^#/, '')
  if (!text) return null
  const sp = new URLSearchParams(text)
  const simRaw = sp.get('sim')
  const sim = (SIMS as readonly string[]).includes(simRaw ?? '') ? (simRaw as Sim) : null
  if (!sim) return null
  const constants: Record<string, number> = {}
  for (const [k, s] of sp.entries()) {
    if (!k.startsWith('c.')) continue
    const key = k.slice(2)
    const v = num(s)
    if (Object.hasOwn(DEF, key) && withinLimits(key, v) && v !== DEF[key].value) constants[key] = v
  }
  const raw: Params = {}
  for (const spec of PARAMS[sim]) {
    const s = sp.get(spec.key)
    if (s === null) continue
    const def = initials[sim][spec.key]
    raw[spec.key] = typeof def === 'number' ? num(s) : typeof def === 'boolean' ? (s === '1' || s === '0' ? s === '1' : null) : s
  }
  const hasParams = Object.keys(raw).length > 0
  for (const extra of EXTRAS) raw[extra] = num(sp.get(extra) ?? '')
  return { sim, params: validParams(sim, raw, withChanges(constants), initials[sim]), lens: sp.get('lens'), constants, hasParams }
}

/**
 * Returns the hash that is the app's own now. Another one than `own` in the address is a link just pasted: main.tsx is
 * reloading for it, so it is left alone.
 */
export function writeAddress(hash: string, own: string): string {
  try {
    if (window.location.hash !== own || hash === own) return own
    window.history.replaceState(null, '', hash)
    return window.location.hash
  } catch {
    // Too many calls: the next state writes the address.
    return own
  }
}

/** For everything from a link or the storage: an unknown material, for example, would make the model throw */
export function validParams(sim: Sim, raw: Params, c: Constants, initial: Params): Params {
  const params: Params = { ...initial }
  for (const spec of PARAMS[sim]) {
    const v = raw[spec.key]
    const def = initial[spec.key]
    if (typeof v !== typeof def) continue
    if (typeof v !== 'number') {
      if (typeof v === 'boolean' || spec.choices?.includes(v as string)) params[spec.key] = v
      continue
    }
    const material = typeof params.material === 'string' ? (params.material as Material) : undefined
    const lo = spec.kind === 'voltage' ? spec.fromPos(0, c, material) : (spec.low ?? spec.min)
    const hi = spec.kind === 'voltage' ? spec.fromPos(1, c, material) : spec.max
    const tol = 1e-9 * Math.max(Math.abs(lo), Math.abs(hi))
    if (Number.isFinite(v) && ((spec.kind === 'logOff' && v === 0) || (v >= lo - tol && v <= hi + tol))) params[spec.key] = v
  }
  for (const extra of EXTRAS) {
    const v = raw[extra]
    if (extra in initial && typeof v === 'number' && v >= 0 && v <= 1) params[extra] = v
  }
  return params
}
