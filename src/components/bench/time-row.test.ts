import { describe, expect, it } from 'vitest'

import { pickTimeRow } from '@/components/bench/time-row'

// Measured in the browser, in px: the time controls with everything, without gauge and chevron, and without
// the step buttons, at the default font (16px) and at 24px.
const NORMAL = [234, 192, 112]
const LARGE = [348, 282, 166]

describe('Time controls in a row of the bench', () => {
  it('leave the row beside them whole at the default font, also on a phone 320px wide', () => {
    expect(pickTimeRow(NORMAL, { beside: 171, least: 171, alone: 248 })).toEqual({ tight: false, level: 2 })
    expect(pickTimeRow(NORMAL, { beside: 211, least: 211, alone: 288 })).toEqual({ tight: false, level: 1 })
  })

  it('with a large font on a phone the name of the setup gives way, or the speed button would stick out of the screen', () => {
    expect(pickTimeRow(LARGE, { beside: 97, least: 97, alone: 210 })).toEqual({ tight: true, level: 2 })
  })

  it('with a large font on a small tablet they take a row of their own, with their step buttons', () => {
    expect(pickTimeRow(LARGE, { beside: -48, least: 24, alone: 672 })).toEqual({ tight: true, level: 0 })
  })

  it('first the thermometer beside them narrows', () => {
    expect(pickTimeRow(LARGE, { beside: 100, least: 172, alone: 672 })).toEqual({ tight: false, level: 2 })
  })
})
