import { describe, expect, it } from 'vitest'

import { SIMS } from '@/lib/sims'

describe('Simulationen', () => {
  it('sind vier, in der Reihenfolge der Tabs', () => {
    expect(SIMS).toEqual(['crystal', 'junction', 'bipolar', 'mosfet'])
  })
})
