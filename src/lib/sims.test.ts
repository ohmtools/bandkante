import { describe, expect, it } from 'vitest'

import { SIMS } from '@/lib/sims'

describe('simulations', () => {
  it('are four, in the order of the tabs', () => {
    expect(SIMS).toEqual(['crystal', 'junction', 'bipolar', 'mosfet'])
  })
})
