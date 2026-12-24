import { SIMS, type Sim } from '@/lib/sims'
import { bipolarUI } from '@/sims/bipolar'
import { crystalUI } from '@/sims/crystal'
import { junctionUI } from '@/sims/junction'
import { mosfetUI } from '@/sims/mosfet'
import type { Params, SimUI } from '@/sims/types'

export const UIS: Record<Sim, SimUI<unknown>> = {
  crystal: crystalUI as SimUI<unknown>,
  junction: junctionUI as SimUI<unknown>,
  bipolar: bipolarUI as SimUI<unknown>,
  mosfet: mosfetUI as SimUI<unknown>,
}

export const INITIALS = Object.fromEntries(SIMS.map((s) => [s, UIS[s].initial])) as Record<Sim, Params>
