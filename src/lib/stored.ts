import type { Constants } from '@/lib/constants'
import { MODELS, type Params } from '@/lib/models'
import type { CrystalState } from '@/lib/sims/crystal'
import type { JunctionState } from '@/lib/sims/junction'
import type { Sim } from '@/lib/sims'
import { crystalTransient, junctionTransient, type Transient, type TransientStart } from '@/lib/transient'

/** `start`: the shown state of a running process that this one replaces */
export type StoredJob = { sim: Sim; from: Params; to: Params; constants: Constants; start?: TransientStart }

export function computeStored(job: StoredJob): Transient | null {
  const { sim, from, to, constants: c, start } = job
  const m = MODELS[sim]
  if (sim === 'junction') return junctionTransient(m.evaluate(from, c) as JunctionState, m.evaluate(to, c) as JunctionState, c, start)
  if (sim === 'crystal') return crystalTransient(m.evaluate(from, c) as CrystalState, m.evaluate(to, c) as CrystalState, c, start)
  return null
}

export function transferables(tr: Transient | null): ArrayBuffer[] {
  if (!tr) return []
  const out = new Set<ArrayBuffer>([tr.times.buffer as ArrayBuffer, tr.j.buffer as ArrayBuffer])
  if (tr.uj) out.add(tr.uj.buffer as ArrayBuffer)
  if (tr.flow) out.add(tr.flow.buffer as ArrayBuffer)
  for (const list of Object.values(tr.snaps)) for (const a of list) out.add(a.buffer as ArrayBuffer)
  return [...out]
}
