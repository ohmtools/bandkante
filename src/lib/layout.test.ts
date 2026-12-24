import { describe, expect, it } from 'vitest'

import { benchLayout, draggedPos, pickTimeLevel } from '@/lib/layout'

describe('room for the time controls', () => {
  const widths = [300, 250, 170]
  it('the step buttons go last', () => {
    expect([300, 299, 249, 100].map((room) => pickTimeLevel(widths, room, false))).toEqual([0, 1, 2, 2])
  })
  it('the controls move to another place rather than lose their steps', () => {
    expect([300, 299, 249].map((room) => pickTimeLevel(widths, room, true))).toEqual([0, 1, 3])
  })
})

describe('layout of the bench', () => {
  it('a flat window has the bench of the phone sideways, however wide it is', () => {
    expect([benchLayout('compact', true), benchLayout('wide', true)]).toEqual(['sideways', 'sideways'])
    expect([benchLayout('compact', false), benchLayout('wide', false)]).toEqual(['compact', 'wide'])
  })
  it('a phone upright keeps its own', () => {
    expect(benchLayout('narrow', false)).toBe('upright')
  })
})

describe('handle at the edge of a region', () => {
  it('outwards widens the region at both ends of the device, inwards narrows it', () => {
    expect(draggedPos(0.5, -50, 500, 'left')).toBeCloseTo(0.6)
    expect(draggedPos(0.5, 50, 500, 'left')).toBeCloseTo(0.4)
    expect(draggedPos(0.5, 50, 500, 'right')).toBeCloseTo(0.6)
    expect(draggedPos(0.5, 50, 500, null)).toBeCloseTo(0.6)
    expect([draggedPos(1, -50, 500, 'left'), draggedPos(1, 900, 500, 'left')]).toEqual([1, 0])
  })
})
