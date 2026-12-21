import { changed, withChanges, type Constants } from '@/lib/constants'
import type { Palette } from '@/lib/draw/common'

export const SHADOW_COLORS = ['grey', 'teal', 'lime', 'amber', 'violet', 'blue', 'orange'] as const
export type ShadowColor = (typeof SHADOW_COLORS)[number]

export const MAX_SHADOWS = 6

/** CSS variable (design token) */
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
  /** only those that differ from the defaults */
  constants: Record<string, number>
  color: ShadowColor
}

export function constantChanges(c: Constants): Record<string, number> {
  return Object.fromEntries(changed(c).map((k) => [k, c[k]]))
}

export function shadowConstants(s: Shadow): Constants {
  return withChanges(s.constants)
}

function stable(v: Record<string, unknown>): string {
  return JSON.stringify(Object.keys(v).sort().map((k) => [k, v[k]]))
}

export function settingsKey(params: Params, constants: Record<string, number>): string {
  return `${stable(params)}|${stable(constants)}`
}

export function findShadow(list: readonly Shadow[], params: Params, constants: Constants): Shadow | undefined {
  const key = settingsKey(params, constantChanges(constants))
  return list.find((s) => settingsKey(s.params, s.constants) === key)
}

export function nextColor(list: readonly Shadow[]): ShadowColor {
  return SHADOW_COLORS.find((c) => !list.some((s) => s.color === c)) ?? list[0]?.color ?? 'grey'
}

export type AddResult = { list: Shadow[]; added: Shadow | null; reason: 'duplicate' | 'full' | null }

export function addShadow(list: readonly Shadow[], params: Params, constants: Constants, id: string): AddResult {
  if (findShadow(list, params, constants)) return { list: [...list], added: null, reason: 'duplicate' }
  if (list.length >= MAX_SHADOWS) return { list: [...list], added: null, reason: 'full' }
  const added: Shadow = { id, params: { ...params }, constants: constantChanges(constants), color: nextColor(list) }
  return { list: [...list, added], added, reason: null }
}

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
