import { sameChanges, validChanges, withChanges } from '@/lib/constants'
import type { Params } from '@/lib/models'
import { readShadows, type Shadow } from '@/lib/shadows'
import { SIMS, type Sim } from '@/lib/sims'
import { isRecord, load, tabStore } from '@/lib/storage'
import { DEFAULT_TEMPO, type Tempo } from '@/lib/tempo'
import { fromHash, validParams, type LinkState } from '@/lib/url'

const bySim = <T>(of: (sim: Sim) => T) => Object.fromEntries(SIMS.map((s) => [s, of(s)])) as Record<Sim, T>

const loadRecord = (key: string, store?: typeof tabStore) => load<Record<string, unknown>>(key, {}, isRecord, store)

export const loadConstants = () => validChanges(loadRecord('constants'))

export function loadShadows(initials: Record<Sim, Params>): Record<Sim, Shadow[]> {
  const stored = loadRecord('shadows')
  return bySim((s) => readShadows(s, stored[s], initials[s]))
}

const inRange = (x: unknown, lo: number, hi: number) => typeof x === 'number' && Number.isFinite(x) && x >= lo && x <= hi

/** A stored slow motion of 0 would make the clock divide by 0 */
const isTempo = (v: unknown): v is Tempo =>
  isRecord(v) && inRange(v.slow, 1, 1e13) && inRange(v.step, 0.01, 1) && inRange(v.particles, 0.25, 4) && typeof v.auto === 'boolean'

export function loadTempo(): Record<Sim, Tempo> {
  const stored = loadRecord('tempo')
  return bySim((s) => {
    const tempo = stored[s]
    return isTempo(tempo) ? tempo : DEFAULT_TEMPO[s]
  })
}

/** The lens or the chart of each simulation: the first one offered where none is stored or it is gone */
export function loadPicked(key: 'lens' | 'chart', offered: (sim: Sim) => readonly string[]): Record<Sim, string> {
  const stored = loadRecord(key)
  return bySim((s) => offered(s).find((one) => one === stored[s]) ?? offered(s)[0])
}

export const PANELS = ['measure', 'map', 'guide'] as const
export type PanelKey = (typeof PANELS)[number]

export const loadPanels = (fallback: PanelKey[]) => load('panels', fallback, (v): v is PanelKey[] => Array.isArray(v) && v.every((k) => PANELS.includes(k)))

export const loadSim = () => load('sim', 'junction', (v): v is Sim => SIMS.includes(v as Sim))

/** `foreign`: the link brings constants other than the stored ones, which then count without replacing them */
export type Opened = { link: LinkState | null; stored: Record<string, number>; foreign: boolean }

export function openedWith(hash: string, initials: Record<Sim, Params>): Opened {
  const link = fromHash(hash, initials)
  const stored = loadConstants()
  return { link, stored, foreign: link !== null && link.hasParams && !sameChanges(link.constants, stored) }
}

/** The address holds only the simulation shown; the tab remembers the other three, or a reload would reset them */
export function openedParams({ link, stored, foreign }: Opened, initials: Record<Sim, Params>): Record<Sim, Params> {
  if (!link) return initials
  const constants = withChanges(foreign ? link.constants : stored)
  const kept = loadRecord('params', tabStore)
  return bySim((s) => {
    if (s === link.sim) return link.params
    const params = kept[s]
    return validParams(s, isRecord(params) ? params : {}, constants, initials[s])
  })
}
