import { describe, expect, it } from 'vitest'

import { makeProcess } from '@/lib/process'
import { DOT_DISTANCE, flowVelocity, wireFlow, wirePaths } from '@/lib/wires'

const room = { W: 900, H: 700, dev: [100, 300], src: [600, 680], under: 12 } as Parameters<typeof wirePaths>[0]

/** Both ends of an SVG path of M, H and V */
function ends(d: string): [number[], number[]] {
  let [x, y] = [0, 0]
  const points = [...d.matchAll(/([MHV])([\d.-]+)(?: ([\d.-]+))?/g)].map(([, c, a, b]) => {
    if (c === 'V') y = Number(a)
    else x = Number(a)
    if (c === 'M') y = Number(b)
    return [x, y]
  })
  return [points[0], points.at(-1)!]
}

describe('the wires of the bench', () => {
  it('one source: a loop from it to both ends of the device', () => {
    const [left, right] = wirePaths(room, 'junction', 1, 0.5).map((p) => ends(p.d))
    expect(left).toEqual([[240, 640], [16, 200]])
    expect(right).toEqual([[884, 200], [660, 640]])
  })

  it('two sources: every current that runs into the node between them runs out of it again', () => {
    for (const [sim, out] of [['bipolar', 'jE'], ['mosfet', 'IS']] as const) {
      const node = [450, 640]
      const at = (i: 0 | 1) => wirePaths(room, sim, 2, 0.3).filter((p) => String(ends(p.d)[i]) === String(node)).map((p) => p.flow)
      expect(at(1), sim).toEqual([out])
      expect(at(0), sim).toHaveLength(2)
    }
  })

  it('the wire of the base ends under the base', () => {
    expect(wirePaths(room, 'bipolar', 2, 0.3).some((p) => String(ends(p.d)[1]) === String([16 + 0.3 * 868, 300]))).toBe(true)
  })
})

describe('the dots on a wire', () => {
  it('run by the logarithm of the current, against its sign, and not without one', () => {
    expect(flowVelocity(0)).toBe(0)
    expect(flowVelocity(NaN)).toBe(0)
    expect(flowVelocity(1)).toBeLessThan(flowVelocity(1e-6))
    expect(flowVelocity(-1)).toBe(-flowVelocity(1))
  })

  const process = (from: number, to: number) => {
    const at = (j: number) => ({ zones: [], scalars: { j } }) as never
    return makeProcess(at(from), at(to), 1e-6)
  }

  it('stand where they stood after steps forward and back', () => {
    const flow = wireFlow()
    const p = process(0, 1)
    const before = flow('main', 'j', p, 1e-6, 3).offset
    flow('main', 'j', p, 2e-6, 7.5)
    expect(flow('main', 'j', p, 1e-6, 3).offset).toBe(before)
  })

  it('a new process takes them over where they are, or they would jump', () => {
    const flow = wireFlow()
    flow('main', 'j', process(0, 1), 0, 0)
    const before = flow('main', 'j', process(0, 1), 1, 0).offset
    const running = process(1, -1)
    expect(flow('main', 'j', running, 0, 0).offset).toBe(before)
    expect(Math.abs(flow('main', 'j', running, 1, 100).offset)).toBeLessThan(DOT_DISTANCE)
  })

  it('are hidden while nothing flows', () => {
    const p = process(0, 1)
    expect(wireFlow()('main', 'j', p, 0, 0).flowing).toBe(false)
    expect(wireFlow()('main', 'j', p, 1, 0).flowing).toBe(true)
    expect(wireFlow()('none', 'none', p, 1, 0).flowing).toBe(false)
  })
})
