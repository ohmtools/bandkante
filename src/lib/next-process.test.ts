import { describe, expect, it } from 'vitest'

import { DEFAULTS as C } from '@/lib/constants'
import { nextProcess, type Settled } from '@/lib/next-process'
import { makeProcess, shownFrame } from '@/lib/process'
import type { JunctionState } from '@/lib/sims/junction'
import { autoSlow } from '@/lib/tempo'
import { junctionTransient } from '@/lib/transient'
import { junctionUI } from '@/sims/junction'
import type { Params, SimUI } from '@/sims/types'

const ui = junctionUI as SimUI<unknown>
const settle = (patch: Params): Settled => {
  const params = { ...ui.initial, ...patch }
  return { state: ui.evaluate(params, C), params, constants: C }
}
const off = settle({})
const on = settle({ U: 0.5 })
const still = makeProcess(ui.frame(off.state), ui.frame(off.state), 0)
const change = (from: Settled, to: Settled, more: Partial<Parameters<typeof nextProcess>[1]> = {}) =>
  nextProcess(ui, { before: still, t: 1, from, settled: from, to, target: ui.frame(to.state), tempo: { slow: 5e4, auto: false }, ...more })

describe('a change of the settings', () => {
  it('another device fades over once, in half a second at any slow motion', () => {
    for (const slow of [1, 5e4, 1e9]) {
      const { process, solve } = change(off, settle({ ND: 1e17 }), { tempo: { slow, auto: false } })
      expect(process.crossfade).toBe(true)
      expect(process.duration * slow).toBeCloseTo(0.5)
      expect(solve).toBeNull()
    }
  })

  it('a change without stored charge glides into the new state at once', () => {
    const warm = settle({ T: 320 })
    const { process, solve } = change(off, warm)
    expect(solve).toBeNull()
    expect(process.duration).toBeGreaterThan(0)
    expect(shownFrame(process, 0)).toBe(still.to)
    expect(shownFrame(process, process.duration)).toEqual(ui.frame(warm.state))
  })

  it('takes the longer main time of both states, or switching to a short one would jump', () => {
    const [long, short] = [settle({ tau0: 1e-4 }), settle({ tau0: 1e-7 })]
    expect(change(long, short).process.tau).toBe(change(short, long).process.tau)
    expect(change(long, short).process.tau).toBe(ui.tauMain(long.state))
  })
})

describe('switching a junction', () => {
  const solution = junctionTransient(off.state as JunctionState, on.state as JunctionState, C)
  const switching = () => change(off, on).solve!.process(still.to, solution)

  it('stands still at the picture shown until the solution is there, then goes on from it to the new state', () => {
    const { process, solve } = change(off, on)
    expect(process.duration).toBe(0)
    expect(shownFrame(process, 1)).toBe(still.to)
    const running = solve!.process(still.to, solution)
    expect(running.transient).toBe(solution)
    expect(running.regions.map((r) => r.key)).toEqual(['n', 'p'])
    expect(running.to).toEqual(ui.frame(on.state))
  })

  it('without a solution it glides like any other change', () => {
    const process = change(off, on).solve!.process(still.to, null)
    expect(process.transient).toBeNull()
    expect(process.duration).toBeGreaterThan(0)
  })

  it('begins in the steady state before, but at the picture shown while another process still runs', () => {
    expect(change(off, on).solve!.start).toBeUndefined()
    const running = switching()
    const back = change(on, off, { before: running, t: running.duration / 10, settled: on })
    expect(back.solve!.start).toBeDefined()
    expect(shownFrame(back.process, 0)).toBe(shownFrame(running, running.duration / 10))
  })

  it('begins where a solution still being computed was to begin: that one is never shown', () => {
    const start = change(on, off, { before: switching(), t: 1e-6 }).solve!.start
    const more = settle({ U: 0.55 })
    expect(change(on, more, { settled: off, waiting: { start } }).solve!.start).toBe(start)
  })
})

describe('the slow motion', () => {
  it('follows a process only where it adjusts itself', () => {
    const [from, to] = [settle({ tau0: 1e-8 }), settle({ tau0: 1e-8, T: 320 })]
    const tau = Math.max(ui.tauMain(from.state), ui.tauMain(to.state))
    expect(change(from, to).slow).toBe(5e4)
    expect(change(from, to, { tempo: { slow: 5e4, auto: true } }).slow).toBe(autoSlow(5e4, tau))
    expect(autoSlow(5e4, tau)).not.toBe(5e4)
  })
})
