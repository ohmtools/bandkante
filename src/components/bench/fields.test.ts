import { describe, expect, it } from 'vitest'

import { texNumber } from '@/components/bench/fields'

describe('Numbers in formulas', () => {
  it('are European in both languages: decimal comma without a space after it, thin space between thousands', () => {
    expect(texNumber(1.5)).toBe('1{,}5')
    expect(texNumber(22500)).toBe('22\\,500')
  })

  it('a mantissa that rounds up to 10 moves to the next power', () => {
    expect(texNumber(9.9996e20)).toBe('1 \\cdot 10^{21}')
  })

  it('units are written in TeX, with every superscript', () => {
    expect(texNumber(2, [{ label: 'cm⁻³s⁻¹', factor: 1 }])).toBe('2\\,\\mathrm{cm^{-3}s^{-1}}')
  })
})
