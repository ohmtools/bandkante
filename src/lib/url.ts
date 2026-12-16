// Zustand im Link (Abschnitt 7): alle Parameter, die gewählte Linse und die vom Standard
// abweichenden Konstanten stehen in der Adresse. Fehlende oder ungültige Werte fallen auf den
// Ausgangszustand bzw. den Standardwert zurück. Die Geschwindigkeit steht nicht im Link.
import { DEF, withinLimits } from '@/lib/constants'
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

function fmt(v: number): string {
  return Number.isInteger(v) && Math.abs(v) < 1e6 ? String(v) : v.toPrecision(6).replace(/\.?0+(e|$)/, '$1')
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
  for (const extra of ['lamp', 'cut']) {
    const v = params[extra]
    if (typeof v === 'number') sp.set(extra, fmt(v))
  }
  if (lens) sp.set('lens', lens)
  for (const [k, v] of Object.entries(constants)) sp.set(`c.${k}`, fmt(v))
  return `#${sp.toString()}`
}

/** Liest den Link; `initial` ist der Ausgangszustand der Simulation */
export function fromHash(hash: string, initials: Record<Sim, Record<string, unknown>>): LinkState | null {
  const raw = hash.replace(/^#/, '')
  if (!raw) return null
  const sp = new URLSearchParams(raw)
  const simRaw = sp.get('sim')
  const sim = (SIMS as readonly string[]).includes(simRaw ?? '') ? (simRaw as Sim) : null
  if (!sim) return null
  const initial = initials[sim]
  const params: Record<string, unknown> = { ...initial }
  let hasParams = false
  for (const spec of PARAMS[sim]) {
    const s = sp.get(spec.key)
    if (s === null) continue
    hasParams = true
    const def = initial[spec.key]
    if (typeof def === 'boolean') {
      if (s === '1' || s === '0') params[spec.key] = s === '1'
    } else if (typeof def === 'string') {
      if (spec.choices?.includes(s)) params[spec.key] = s
    } else {
      const v = Number(s)
      if (Number.isFinite(v) && v >= spec.min - 1e-12 * Math.abs(spec.min) && v <= spec.max * (1 + 1e-9)) params[spec.key] = v
      else if (Number.isFinite(v) && spec.kind === 'voltage' && v >= spec.min && v <= Math.max(spec.max, 3.7)) params[spec.key] = v
    }
  }
  for (const extra of ['lamp', 'cut']) {
    const s = sp.get(extra)
    if (s === null || !(extra in initial)) continue
    const v = Number(s)
    if (Number.isFinite(v) && v >= 0 && v <= 1) params[extra] = v
  }
  const constants: Record<string, number> = {}
  for (const [k, s] of sp.entries()) {
    if (!k.startsWith('c.')) continue
    const key = k.slice(2)
    const v = Number(s)
    if (DEF[key] && withinLimits(key, v) && v !== DEF[key].value) constants[key] = v
  }
  return { sim, params, lens: sp.get('lens'), constants, hasParams }
}
