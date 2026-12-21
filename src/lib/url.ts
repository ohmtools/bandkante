// Zustand im Link (Abschnitt 7): alle Parameter, die gewählte Linse und die vom Standard
// abweichenden Konstanten stehen in der Adresse. Fehlende oder ungültige Werte fallen auf den
// Ausgangszustand bzw. den Standardwert zurück. Die Geschwindigkeit steht nicht im Link.
import { DEF, withChanges, withinLimits, type Constants, type Material } from '@/lib/constants'
import type { Params } from '@/lib/models'
import { PARAMS } from '@/lib/params'
import { SIMS, type Sim } from '@/lib/sims'

export type LinkState = {
  sim: Sim
  params: Record<string, unknown>
  lens: string | null
  /** nur die Abweichungen vom Standard */
  constants: Record<string, number>
  /** ob der Link Parameter enthielt (dann gelten genau seine Konstanten) */
  hasParams: boolean
}

/** Orte der Lampe und des Schnitts (0…1): ohne Regler, darum nicht in PARAMS */
const EXTRAS = ['lamp', 'cut'] as const

/** Leer ist keine Zahl (`Number('')` wäre 0): ein abgeschnittener Link setzt nichts */
const num = (s: string) => (s.trim() === '' ? NaN : Number(s))

/** Genau (liest sich als dieselbe Zahl), in der kürzeren Form: 0.03, 300, 4.5e14, 1e18 */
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

/** Liest den Link; `initial` ist der Ausgangszustand der Simulation */
export function fromHash(hash: string, initials: Record<Sim, Record<string, unknown>>): LinkState | null {
  const text = hash.replace(/^#/, '')
  if (!text) return null
  const sp = new URLSearchParams(text)
  const simRaw = sp.get('sim')
  const sim = (SIMS as readonly string[]).includes(simRaw ?? '') ? (simRaw as Sim) : null
  if (!sim) return null
  // Zuerst die Konstanten: von ihnen (und vom Material) hängen die Grenzen der Spannungen ab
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
 * Die Parameter aus Link oder Speicher: nur bekannte, jeder von der Art und im Bereich seines Reglers,
 * alles andere aus dem Ausgangszustand. Ein unbekanntes Material etwa ließe die Rechnung werfen.
 */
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
    // Spannungen: der Bereich des Reglers für das Material (es steht vor ihnen) und die Konstanten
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
