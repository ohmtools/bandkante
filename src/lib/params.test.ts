import { describe, expect, it } from 'vitest'

import { DEFAULTS as C } from '@/lib/constants'
import { voltageEnds } from '@/lib/params'

describe('the ends of a voltage slider', () => {
  it('follow the material', () => {
    expect(voltageEnds('junction', 'U', 1, C, 'Si')).toEqual(['−16 V', '0', '+1 V'])
    expect(voltageEnds('junction', 'U', 1, C, 'GaN')).not.toEqual(voltageEnds('junction', 'U', 1, C, 'Si'))
  })

  it('swap their signs for the pnp and the pFET', () => {
    const [low, , high] = voltageEnds('bipolar', 'UCE', 1, C)
    expect([low[0], high[0]]).toEqual(['−', '+'])
    expect(voltageEnds('bipolar', 'UCE', -1, C)).toEqual([low.replace('−', '+'), '0', high.replace('+', '−')])
  })
})
