import { describe, expect, it } from 'vitest'

import { formatNumber, formatPrefixed, parseNumber, splitSub } from '@/lib/format'
import { SLOW_STEPS } from '@/lib/tempo'

describe('Dezimalpräfixe der Zeitlupe', () => {
  it('kürzt mit k, M, G, T', () => {
    expect(formatPrefixed(1)).toBe('1')
    expect(formatPrefixed(500)).toBe('500')
    expect(formatPrefixed(50_000)).toBe('50k')
    expect(formatPrefixed(2e9)).toBe('2G')
    expect(formatPrefixed(5e7)).toBe('50M')
    expect(formatPrefixed(1e13)).toBe('10T')
    expect(formatPrefixed(2500)).toBe('2,5k')
    // das Präfix nach dem Runden
    expect(formatPrefixed(999_999)).toBe('1M')
  })
  it('jede Stufe der Zeitlupe ist kurz und eindeutig', () => {
    const texts = SLOW_STEPS.map((s) => formatPrefixed(s))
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

describe('Eingabe von Zahlen', () => {
  it('liest Dezimalzahlen und Zehnerpotenzen', () => {
    expect(parseNumber('4,5')).toBe(4.5)
    expect(parseNumber('4.5')).toBe(4.5)
    expect(parseNumber('−0,3')).toBe(-0.3)
    expect(parseNumber('50 000')).toBe(50_000)
    expect(parseNumber('4,5e14')).toBe(4.5e14)
    expect(parseNumber('1E-3')).toBe(1e-3)
    expect(parseNumber('4,5·10^14')).toBe(4.5e14)
    expect(parseNumber('4,5 * 10^14')).toBe(4.5e14)
    expect(parseNumber('4,5×10¹⁴')).toBe(4.5e14)
    expect(parseNumber('10^-3')).toBeCloseTo(1e-3, 15)
    expect(parseNumber('10^(−3)')).toBeCloseTo(1e-3, 15)
    expect(parseNumber('10⁻³')).toBeCloseTo(1e-3, 15)
    expect(parseNumber('2·10**3')).toBe(2000)
    expect(parseNumber('1014')).toBe(1014)
  })
  it('liest Dezimalpräfixe', () => {
    expect(parseNumber('300m')).toBeCloseTo(0.3, 12)
    expect(parseNumber('2,5k')).toBe(2500)
    expect(parseNumber('5u')).toBeCloseTo(5e-6, 18)
    expect(parseNumber('5µ')).toBeCloseTo(5e-6, 18)
    expect(parseNumber('5 μ')).toBeCloseTo(5e-6, 18)
    expect(parseNumber('450T')).toBeCloseTo(4.5e14, 0)
    expect(parseNumber('1e3k')).toBe(1e6)
    expect(parseNumber('-2M')).toBe(-2e6)
  })
  it('rechnet Präfix und Einheit in die Einheit des Felds um', () => {
    expect(parseNumber('300m', 'V')).toBeCloseTo(0.3, 12)
    expect(parseNumber('300 mV', 'V')).toBeCloseTo(0.3, 12)
    expect(parseNumber('2 V', 'V')).toBe(2)
    expect(parseNumber('500n', 'µm')).toBeCloseTo(0.5, 12)
    expect(parseNumber('500 nm', 'µm')).toBeCloseTo(0.5, 12)
    expect(parseNumber('2mm', 'µm')).toBeCloseTo(2000, 9)
    expect(parseNumber('3 µm', 'µm')).toBe(3)
    expect(parseNumber('3um', 'µm')).toBeCloseTo(3, 12)
    expect(parseNumber('0,1µ', 'nm')).toBeCloseTo(100, 9)
    expect(parseNumber('10n', 'µs')).toBeCloseTo(0.01, 12)
    expect(parseNumber('1 ms', 'µs')).toBeCloseTo(1000, 9)
    expect(parseNumber('500meV', 'eV')).toBeCloseTo(0.5, 12)
    expect(parseNumber('1,1 eV', 'eV')).toBeCloseTo(1.1, 12)
    expect(parseNumber('300K', 'K')).toBe(300)
    expect(parseNumber('50 %', '%')).toBe(50)
    expect(parseNumber('4,5e14 cm⁻³', 'cm⁻³')).toBe(4.5e14)
    expect(parseNumber('4,5e14 cm^-3', 'cm⁻³')).toBe(4.5e14)
    expect(parseNumber('450T', 'cm⁻³')).toBeCloseTo(4.5e14, 0)
    expect(parseNumber('0,5 V', 'mV')).toBeCloseTo(500, 9)
  })
  it('lehnt Unlesbares ab', () => {
    for (const s of ['', 'abc', '1,2,3', 'e14', '4,5e', '5x', 'k', '5 nm', '5c']) expect(parseNumber(s, 'V')).toBeNaN()
    expect(parseNumber('5 V', 'µm')).toBeNaN()
  })
})

describe('Zahlen an den Rändern', () => {
  it('Zehnerpotenzen bis an die Grenze der Gleitkommazahlen', () => {
    expect(formatNumber(4.5e14)).toBe('4,5·10¹⁴')
    expect(formatNumber(9.9951e-7)).toBe('10⁻⁶')
    expect(formatNumber(-2e-20)).toBe('−2·10⁻²⁰')
    expect(formatNumber(5e-324)).toBe('4,94·10⁻³²⁴')
    expect(formatNumber(1.7e308)).toBe('1,7·10³⁰⁸')
  })
  it('griechische Indizes', () => {
    expect(splitSub('f_β = 3 MHz')).toEqual([
      { t: 'f', sub: false },
      { t: 'β', sub: true },
      { t: ' = 3 MHz', sub: false },
    ])
  })
})
