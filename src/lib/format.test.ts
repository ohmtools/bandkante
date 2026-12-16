import { describe, expect, it } from 'vitest'

import { formatPrefixed } from '@/lib/format'
import { SLOW_STEPS } from '@/lib/tempo'

describe('Dezimalpräfixe der Zeitlupe', () => {
  it('kürzt mit k, M, G, T', () => {
    expect(formatPrefixed(1, 'de')).toBe('1')
    expect(formatPrefixed(500, 'de')).toBe('500')
    expect(formatPrefixed(50_000, 'de')).toBe('50k')
    expect(formatPrefixed(2e9, 'de')).toBe('2G')
    expect(formatPrefixed(5e7, 'en')).toBe('50M')
    expect(formatPrefixed(1e13, 'de')).toBe('10T')
    expect(formatPrefixed(2500, 'de')).toBe('2,5k')
  })
  it('jede Stufe der Zeitlupe ist kurz und eindeutig', () => {
    const texts = SLOW_STEPS.map((s) => formatPrefixed(s, 'de'))
    expect(new Set(texts).size).toBe(SLOW_STEPS.length)
    for (const t of texts) expect(t.length).toBeLessThanOrEqual(4)
  })
})
