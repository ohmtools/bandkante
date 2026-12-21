// Schatten: eingefrorene Einstellungen einer Simulation, dünn unter Linse und Messung gezeichnet.
// Ein Schatten ist durch seine Parameter und die geänderten Konstanten bestimmt; zwei mit denselben
// Einstellungen gibt es nicht. Gemerkt wird nur das, das Bild rechnet die Simulation neu.
import { changed, validChanges, withChanges, type Constants } from '@/lib/constants'
import type { Palette } from '@/lib/draw/common'
import { sanitize } from '@/lib/limits'
import type { Sim } from '@/lib/sims'
import { validParams } from '@/lib/url'

/** Farben in der Reihenfolge, in der neue Schatten sie bekommen */
export const SHADOW_COLORS = ['grey', 'teal', 'lime', 'amber', 'violet', 'blue', 'orange'] as const
export type ShadowColor = (typeof SHADOW_COLORS)[number]

export const MAX_SHADOWS = 6

/** CSS-Variable der Farbe (Tokens des Designs) */
export const SHADOW_VAR: Record<ShadowColor, string> = {
  grey: 'ring',
  teal: 'kind-tu-border',
  lime: 'kind-wf-border',
  amber: 'warning',
  violet: 'kind-s-border',
  blue: 'kind-ue-border',
  orange: 'kind-pr-border',
}

export function shadowCanvasColor(pal: Palette, c: ShadowColor): string {
  return { grey: pal.ring, teal: pal.field, lime: pal.lime, amber: pal.warn, violet: pal.fermi, blue: pal.el, orange: pal.ho }[c]
}

export type Params = Record<string, unknown>

export type Shadow = {
  id: string
  params: Params
  /** nur die vom Standard abweichenden Konstanten */
  constants: Record<string, number>
  color: ShadowColor
}

/** Geänderte Konstanten als kleines Objekt */
export function constantChanges(c: Constants): Record<string, number> {
  return Object.fromEntries(changed(c).map((k) => [k, c[k]]))
}

export function shadowConstants(s: Shadow): Constants {
  return withChanges(s.constants)
}

function stable(v: Record<string, unknown>): string {
  return JSON.stringify(Object.keys(v).sort().map((k) => [k, v[k]]))
}

/** Schlüssel der Einstellungen: gleiche Parameter und gleiche Konstanten heißt gleicher Schatten */
export function settingsKey(params: Params, constants: Record<string, number>): string {
  return `${stable(params)}|${stable(constants)}`
}

export function findShadow(list: readonly Shadow[], params: Params, constants: Constants): Shadow | undefined {
  const key = settingsKey(params, constantChanges(constants))
  return list.find((s) => settingsKey(s.params, s.constants) === key)
}

/** Die erste Farbe, die noch kein Schatten hat (sonst die des ältesten) */
export function nextColor(list: readonly Shadow[]): ShadowColor {
  return SHADOW_COLORS.find((c) => !list.some((s) => s.color === c)) ?? list[0]?.color ?? 'grey'
}

export type AddResult = { list: Shadow[]; added: Shadow | null; reason: 'duplicate' | 'full' | null }

/** Neuer Schatten der aktuellen Einstellungen; nie ein zweiter mit denselben, höchstens MAX_SHADOWS */
export function addShadow(list: readonly Shadow[], params: Params, constants: Constants, id: string): AddResult {
  if (findShadow(list, params, constants)) return { list: [...list], added: null, reason: 'duplicate' }
  if (list.length >= MAX_SHADOWS) return { list: [...list], added: null, reason: 'full' }
  const added: Shadow = { id, params: { ...params }, constants: constantChanges(constants), color: nextColor(list) }
  return { list: [...list, added], added, reason: null }
}

/** Parameter, in denen sich ein Schatten von den aktuellen Einstellungen unterscheidet */
export function differingParams(s: Shadow, params: Params): string[] {
  const keys = new Set([...Object.keys(s.params), ...Object.keys(params)])
  return [...keys].filter((k) => JSON.stringify(s.params[k]) !== JSON.stringify(params[k]))
}

export function isShadow(v: unknown): v is Shadow {
  if (typeof v !== 'object' || v === null) return false
  const s = v as Record<string, unknown>
  return (
    typeof s.id === 'string' &&
    typeof s.params === 'object' &&
    s.params !== null &&
    typeof s.constants === 'object' &&
    s.constants !== null &&
    Object.values(s.constants).every((x) => typeof x === 'number') &&
    SHADOW_COLORS.includes(s.color as ShadowColor)
  )
}

/**
 * Die gespeicherten Schatten einer Simulation, geprüft wie ein Link (beschädigter Speicher, andere
 * Fassung): sonst bliebe die App bei jedem Start leer, weil das Bild eines Schattens nicht rechnet.
 */
export function readShadows(sim: Sim, stored: unknown, initial: Params): Shadow[] {
  const out: Shadow[] = []
  for (const s of Array.isArray(stored) ? stored.filter(isShadow) : []) {
    const constants = validChanges(s.constants)
    const c = withChanges(constants)
    const params = sanitize(sim, validParams(sim, s.params, c, initial), c, initial)
    if (out.length < MAX_SHADOWS && !findShadow(out, params, c)) out.push({ id: s.id, params, constants, color: s.color })
  }
  return out
}
