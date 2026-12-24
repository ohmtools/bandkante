import { describe, expect, it } from 'vitest'

import { baseNote } from '@/lib/plans'

describe('the note about the base', () => {
  it('says how many really recombine where the picture shows more of them', () => {
    expect(baseNote({ alphaT: 0.999 }, 'active')).toEqual({ kind: 'drawn', share: expect.closeTo(0.001) })
  })

  it('says how few arrive through a long base', () => {
    expect(baseNote({ alphaT: 0.2 }, 'saturation')).toEqual({ kind: 'few', share: expect.closeTo(0.2) })
    expect(baseNote({ alphaT: 0.8 }, 'active')).toBeNull()
  })

  it('is silent where no minorities cross the base', () => {
    expect(baseNote({ alphaT: 0.999 }, 'cutoff')).toBeNull()
    expect(baseNote({ alphaT: NaN }, 'active')).toBeNull()
  })
})
