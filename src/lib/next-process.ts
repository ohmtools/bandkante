import type { Constants } from '@/lib/constants'
import type { Frame } from '@/lib/frame'
import type { Params } from '@/lib/models'
import { makeProcess, nextStart, shownFrame, type Process, type Region } from '@/lib/process'
import { nextSlow, type Tempo } from '@/lib/tempo'
import type { Transient, TransientStart } from '@/lib/transient'

/** A state with the settings it follows from */
export type Settled = { state: unknown; params: Params; constants: Constants }

type Model = {
  tauMain: (s: unknown) => number
  newDevice: (a: Params, b: Params) => boolean
  stored?: { needed: (from: unknown, to: unknown) => boolean; regions: (to: unknown) => Region[] }
}

type Change = {
  /** The process shown until now, and the time it has reached */
  before: Process
  t: number
  /** The settings until now. While a solution is being computed they are not `settled` yet. */
  from: Pick<Settled, 'state' | 'params'>
  settled: Settled
  /** The solution being computed for `from`, which nobody needs any more: the picture stands where it was to begin */
  waiting?: { start: TransientStart | undefined }
  to: Settled
  target: Frame
  tempo: Pick<Tempo, 'slow' | 'auto'>
}

type Next = {
  process: Process
  /** The slow motion adjusted to it */
  slow: number
  /** What has to be computed first: until then `process` stands still, as the solution also sets the junction voltage. `process` of it goes on from the picture shown then. */
  solve: { start: TransientStart | undefined; process: (shown: Frame, solution: Transient | null) => Process } | null
}

/** The process that a change of the settings puts in the place of the one before */
export function nextProcess(model: Model, { before, t, from, settled, waiting, to, target, tempo }: Change): Next {
  const shown = shownFrame(before, t)
  const crossfade = model.newDevice(from.params, to.params)
  const tauMain = model.tauMain(to.state)
  // The longer main time of before and after, or a change into a state with a short one would jump.
  const tau = Math.max(tauMain, model.tauMain(from.state))
  const tauAuto = crossfade ? tauMain : tau
  const slow = tempo.auto && tauAuto > 0 ? nextSlow(tempo.slow, tauAuto, t < before.duration) : tempo.slow
  if (crossfade) return { process: { ...makeProcess(shown, target, 0.4 / slow, { crossfade }), duration: 0.5 / slow }, slow, solve: null }

  const { stored } = model
  const glide = Math.max(tau, 1e-30)
  if (!stored?.needed(settled.state, to.state)) return { process: makeProcess(shown, target, glide), slow, solve: null }

  // It begins at the picture shown, or densities and bands would jump.
  const regions = stored.regions(to.state)
  const start = nextStart(before, t, stored.regions(waiting ? from.state : settled.state), regions, waiting, settled.constants === to.constants)
  return {
    process: makeProcess(shown, shown, 0),
    slow,
    solve: { start, process: (now, transient) => makeProcess(now, target, glide, transient ? { transient, regions } : {}) },
  }
}
