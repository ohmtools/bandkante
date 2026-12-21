import { describe, expect, it } from 'vitest'

import { pickTimeLevel } from '@/lib/layout'

describe('room for the time controls', () => {
  const widths = [300, 250, 170]
  it('the step buttons go last', () => {
    expect([300, 299, 249, 100].map((room) => pickTimeLevel(widths, room, false))).toEqual([0, 1, 2, 2])
  })
  it('the controls move to another place rather than lose their steps', () => {
    expect([300, 299, 249].map((room) => pickTimeLevel(widths, room, true))).toEqual([0, 1, 3])
  })
})
