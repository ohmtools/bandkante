import { describe, expect, it } from 'vitest'

import { formatPrefixed, splitSub } from '@/lib/format'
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

describe('Indizes in Texten', () => {
  const shown = (t: string) => splitSub(t).map((p) => (p.sub ? `[${p.t}]` : p.t)).join('')
  it('stellt Formelzeichen tief, auch mehrere Buchstaben und Ziffern', () => {
    expect(shown('W_F liegt zwischen W_V und W_L.')).toBe('W[F] liegt zwischen W[V] und W[L].')
    expect(shown('I_D hängt kaum von U_DS ab; n_p0')).toBe('I[D] hängt kaum von U[DS] ab; n[p0]')
  })
  it('„,0“ gehört zum Index, ein Komma im Satz nicht', () => {
    expect(shown('Gatestrom bei d_ox,0')).toBe('Gatestrom bei d[ox,0]')
    expect(shown('U_th, dann')).toBe('U[th], dann')
  })
  it('lässt Text ohne Index unverändert', () => {
    expect(splitSub('Gleichgewicht')).toEqual([{ t: 'Gleichgewicht', sub: false }])
  })
})
