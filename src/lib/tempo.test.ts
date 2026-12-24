import { describe, expect, it } from 'vitest'

import { logPosBetweenSteps, SLOW_STEPS, STEP_SIZES } from '@/lib/tempo'

describe('a value on a track of steps', () => {
  it('a step stands at its place, whichever way the steps run', () => {
    expect(STEP_SIZES.map((s) => Math.round(logPosBetweenSteps(STEP_SIZES, s) * (STEP_SIZES.length - 1)))).toEqual(STEP_SIZES.map((_, i) => i))
    expect(logPosBetweenSteps([...SLOW_STEPS].reverse(), 1)).toBeCloseTo(1)
    expect(logPosBetweenSteps([...SLOW_STEPS].reverse(), 1e13)).toBeCloseTo(0)
  })

  it('a typed value stands between its two neighbours, by the logarithm', () => {
    expect(logPosBetweenSteps([1, 10, 100], Math.sqrt(10))).toBeCloseTo(0.25)
  })

  it('beyond the steps it stands at their end', () => {
    expect(logPosBetweenSteps([1, 10, 100], 0.5)).toBe(0)
    expect(logPosBetweenSteps([1, 10, 100], 500)).toBe(1)
  })
})
