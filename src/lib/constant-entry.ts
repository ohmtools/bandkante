import { DEF, MOBILITY_ORDER, ORDERED, trusted, withinLimits, type ConstDef, type Constants } from '@/lib/constants'
import { formatTrim, parseNumber } from '@/lib/format'

/** In the unit that stands beside the field */
export const shownConstant = (d: ConstDef, v: number) => formatTrim(v / d.scale, 6)

/** What is typed for a constant, or why it is not taken */
export function readConstant(d: ConstDef, text: string): number | 'notANumber' | 'limitError' {
  // 50 nm · 10⁻⁷ would be 4.9999…·10⁻⁶ and no longer the default.
  const v = Number((parseNumber(text, d.unit) * d.scale).toPrecision(15))
  if (!Number.isFinite(v)) return 'notANumber'
  return withinLimits(d.key, v) ? v : 'limitError'
}

/** `null` takes the default back; the default itself is no change either */
export function withConstant(changes: Readonly<Record<string, number>>, key: string, v: number | null): Record<string, number> {
  const next = { ...changes }
  if (v === null || v === DEF[key]?.value) delete next[key]
  else next[key] = v
  return next
}

/** Why the results may be wrong with a changed constant: out of its range of trust, or in the wrong order with another one */
export function constantWarning(constants: Constants, d: ConstDef): 'trust' | 'order' | 'mobility' | null {
  const v = constants[d.key]
  if (v === d.value) return null
  if (!trusted(d.key, v)) return 'trust'
  const swapped = ([a, b]: readonly [string, string]) => (a === d.key || b === d.key) && constants[a] >= constants[b]
  if (ORDERED.some(swapped)) return 'order'
  if (MOBILITY_ORDER.some(swapped)) return 'mobility'
  return null
}
