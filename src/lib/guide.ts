import type { Constants, Material } from '@/lib/constants'
import { EFFECTS, type Effect } from '@/lib/effects'
import type { Params } from '@/lib/models'
import { PARAMS } from '@/lib/params'
import type { Sim } from '@/lib/sims'

export type GuideStep = {
  key: string
  /** The effect it shows; without one its text is one of the guide's own */
  effect?: Pick<Effect<never>, 'id' | 'ref'>
  /** On top of the initial state */
  patch: Params
  before?: Params
  lens?: string
  chart?: string
  /** The sketch of atoms that come closer */
  atoms?: boolean
}

/** What the guide shows besides the effects; in front of the first one unless `beforeEffect` names another */
const INTRO: Record<Sim, (Omit<GuideStep, 'before' | 'effect'> & { beforeEffect?: string })[]> = {
  crystal: [
    { key: 'bandsForm', patch: {}, lens: 'bands', atoms: true },
    { key: 'classes', patch: {}, chart: 'gaps' },
    { key: 'bond', patch: { material: 'Si', ND: 0, NA: 0, T: 400 }, lens: 'bands' },
    { key: 'dopants', patch: { material: 'Si', ND: 1e16, NA: 0 }, lens: 'bands' },
    { key: 'diffusionBox', patch: { light: 0.3, U: 0, lamp: 0.5 }, lens: 'densities', beforeEffect: 'K2.1' },
  ],
  junction: [
    { key: 'thoughtExperiment', patch: { U: 0 }, lens: 'densities' },
    { key: 'driftDiffusion', patch: { U: 0 }, lens: 'bands' },
  ],
  bipolar: [
    { key: 'structure', patch: {}, lens: 'bands' },
    { key: 'parts', patch: {}, lens: 'currents' },
  ],
  mosfet: [
    { key: 'structure', patch: {}, lens: 'cross' },
    { key: 'capacitor', patch: { UGS: 1.5, UDS: 0.1 }, lens: 'along' },
  ],
}

export function guidePlan(sim: Sim): GuideStep[] {
  const intro = (effect?: string): GuideStep[] => INTRO[sim].filter((step) => step.beforeEffect === effect)
  const effects = EFFECTS[sim] as Effect<Params>[]
  return [
    ...intro(),
    ...effects.flatMap((effect) => {
      const { id, ref, key, lens, chart } = effect
      return [...intro(id), { key, effect: { id, ref }, patch: effect.patch as Params, before: effect.before as Params | undefined, lens, chart }]
    }),
  ]
}

/** The settings on the way from one state to another, `k` from 0 to 1: every slider moves evenly */
export function betweenParams(sim: Sim, from: Params, to: Params, k: number, constants: Constants): Params {
  const p: Params = {}
  for (const sp of PARAMS[sim]) {
    const a = from[sp.key]
    const b = to[sp.key]
    if (typeof a === 'number' && typeof b === 'number' && sp.kind !== 'choice') {
      // A material sets the scale of the voltage sliders: when it changes on the way, the value itself
      // glides, or it would jump with the scale.
      const ma = from.material as Material | undefined
      const mb = to.material as Material | undefined
      if (sp.kind === 'voltage' && ma !== mb) p[sp.key] = k >= 1 ? b : a + (b - a) * k
      else {
        const pa = sp.toPos(a, constants, mb)
        const pb = sp.toPos(b, constants, mb)
        p[sp.key] = k >= 1 ? b : sp.fromPos(pa + (pb - pa) * k, constants, mb)
      }
    } else p[sp.key] = k >= 0.5 ? b : a
  }
  for (const extra of ['lamp', 'cut']) if (extra in to) p[extra] = to[extra]
  return p
}
