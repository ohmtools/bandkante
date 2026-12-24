import { describe, expect, it } from 'vitest'

import { formatNumber, formatPrefixed, formatReading, parseNumber, splitSub, texNumber, unitBesideInput } from '@/lib/format'
import { SLOW_STEPS } from '@/lib/tempo'

describe('decimal prefixes of the slow motion', () => {
  it('shortens with k, M, G, T, choosing the prefix after rounding', () => {
    expect(formatPrefixed(1)).toBe('1')
    expect(formatPrefixed(500)).toBe('500')
    expect(formatPrefixed(50_000)).toBe('50k')
    expect(formatPrefixed(2e9)).toBe('2G')
    expect(formatPrefixed(5e7)).toBe('50M')
    expect(formatPrefixed(1e13)).toBe('10T')
    expect(formatPrefixed(2500)).toBe('2,5k')
    expect(formatPrefixed(999_999)).toBe('1M')
  })
  it('every step of the slow motion is short and unique', () => {
    const texts = SLOW_STEPS.map((s) => formatPrefixed(s))
    expect(new Set(texts).size).toBe(SLOW_STEPS.length)
    for (const t of texts) expect(t.length).toBeLessThanOrEqual(4)
  })
})

describe('subscripts in texts', () => {
  const shown = (t: string) => splitSub(t).map((p) => (p.sub ? `[${p.t}]` : p.t)).join('')
  it('lowers symbols, also with several letters and digits', () => {
    expect(shown('W_F liegt zwischen W_V und W_L.')).toBe('W[F] liegt zwischen W[V] und W[L].')
    expect(shown('I_D hängt kaum von U_DS ab; n_p0')).toBe('I[D] hängt kaum von U[DS] ab; n[p0]')
  })
  it('",0" and ",diff" belong to the subscript, a comma in the sentence does not', () => {
    expect(shown('Gatestrom bei d_ox,0')).toBe('Gatestrom bei d[ox,0]')
    expect(shown('j_n,diff = 1,2 A/cm²')).toBe('j[n,diff] = 1,2 A/cm²')
    expect(shown('U_th, dann')).toBe('U[th], dann')
  })
  it('leaves text without a subscript unchanged', () => {
    expect(splitSub('Gleichgewicht')).toEqual([{ t: 'Gleichgewicht', sub: false }])
  })
})

describe('typing numbers', () => {
  it('reads decimals and powers of ten', () => {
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
  it('reads decimal prefixes', () => {
    expect(parseNumber('300m')).toBeCloseTo(0.3, 12)
    expect(parseNumber('2,5k')).toBe(2500)
    expect(parseNumber('5u')).toBeCloseTo(5e-6, 18)
    expect(parseNumber('5µ')).toBeCloseTo(5e-6, 18)
    expect(parseNumber('5 μ')).toBeCloseTo(5e-6, 18)
    expect(parseNumber('450T')).toBeCloseTo(4.5e14, 0)
    expect(parseNumber('1e3k')).toBe(1e6)
    expect(parseNumber('-2M')).toBe(-2e6)
  })
  it('puts the prefix in place of the prefix of the field unit; with compound units it is a factor', () => {
    expect(parseNumber('300m', 'V')).toBe(0.3)
    expect(parseNumber('2', 'V')).toBe(2)
    expect(parseNumber('500n', 'µm')).toBe(0.5)
    expect(parseNumber('2m', 'µm')).toBe(2000)
    expect(parseNumber('5m', 'µm')).toBe(5000)
    expect(parseNumber('5 m', 'µm')).toBe(5000)
    expect(parseNumber('3u', 'µm')).toBe(3)
    expect(parseNumber('3µ', 'µm')).toBe(3)
    expect(parseNumber('0,1µ', 'nm')).toBe(100)
    expect(parseNumber('10n', 'µs')).toBe(0.01)
    expect(parseNumber('1m', 'µs')).toBe(1000)
    expect(parseNumber('500m', 'eV')).toBe(0.5)
    expect(parseNumber('300', 'K')).toBe(300)
    expect(parseNumber('50', '%')).toBe(50)
    expect(parseNumber('4,5e14', 'cm⁻³')).toBe(4.5e14)
    expect(parseNumber('4,5·10^14', 'cm⁻³')).toBe(4.5e14)
    expect(parseNumber('450T', 'cm⁻³')).toBe(4.5e14)
    expect(parseNumber('0,5k', 'mV')).toBe(500_000)
    expect(parseNumber('2', 'mV')).toBe(2)
    expect(parseNumber('300m', 'fF/µm')).toBe(0.3)
    expect(parseNumber('2k', 'kΩ·µm')).toBe(2000)
  })
  it('rejects the unreadable', () => {
    for (const s of ['', 'abc', '1,2,3', 'e14', '4,5e', '5x', 'k', '5c', 'm5', '5mm', '5kk']) expect(parseNumber(s, 'V')).toBeNaN()
  })
  it('rejects units', () => {
    const cases: [string, string][] = [
      ['2 V', 'V'],
      ['300 mV', 'V'],
      ['2V', 'V'],
      ['500 nm', 'µm'],
      ['3 µm', 'µm'],
      ['3um', 'µm'],
      ['2mm', 'µm'],
      ['1 ms', 'µs'],
      ['500meV', 'eV'],
      ['1,1 eV', 'eV'],
      ['300K', 'K'],
      ['300 K', 'K'],
      ['50 %', '%'],
      ['4,5e14 cm⁻³', 'cm⁻³'],
      ['4,5e14 cm^-3', 'cm⁻³'],
      ['0,5 V', 'mV'],
      ['5 nm', 'V'],
      ['0,3 fF/µm', 'fF/µm'],
    ]
    for (const [s, unit] of cases) expect(parseNumber(s, unit), `${s} in a ${unit} field`).toBeNaN()
  })
})

describe('unit beside the input', () => {
  it('shows only the base unit once a typed prefix replaces that of the field unit', () => {
    expect(unitBesideInput('20m', 'meV')).toBe('eV')
    expect(unitBesideInput('20 m', 'meV')).toBe('eV')
    expect(unitBesideInput('500n', 'µm')).toBe('m')
    expect(unitBesideInput('0,05µ', 'nm')).toBe('m')
    expect(unitBesideInput('3u', 'µs')).toBe('s')
    expect(unitBesideInput('1,5e2m', 'mV')).toBe('V')
  })
  it('keeps the field unit otherwise, also where the prefix is a factor', () => {
    for (const s of ['20', '18,7', '2·10^3', '', 'm', 'abc', '20mm', '20x']) expect(unitBesideInput(s, 'meV')).toBe('meV')
    expect(unitBesideInput('300m', 'V')).toBe('V')
    expect(unitBesideInput('2m', 'mV/K')).toBe('mV/K')
    expect(unitBesideInput('2k', 'kΩ·µm')).toBe('kΩ·µm')
    expect(unitBesideInput('450T', 'cm⁻³')).toBe('cm⁻³')
  })
  it('input and shown unit read literally as the value taken over', () => {
    expect(parseNumber('20m', 'meV')).toBe(20)
    expect(parseNumber('500n', 'µm')).toBe(0.5)
    expect(parseNumber('2m', 'mV/K')).toBe(0.002)
  })
})

describe('numbers at the edges', () => {
  it('powers of ten up to the limits of floating point', () => {
    expect(formatNumber(4.5e14)).toBe('4,5·10¹⁴')
    expect(formatNumber(9.9951e-7)).toBe('10⁻⁶')
    expect(formatNumber(-2e-20)).toBe('−2·10⁻²⁰')
    expect(formatNumber(5e-324)).toBe('4,94·10⁻³²⁴')
    expect(formatNumber(1.7e308)).toBe('1,7·10³⁰⁸')
  })
  it('Greek subscripts', () => {
    expect(splitSub('f_β = 3 MHz')).toEqual([
      { t: 'f', sub: false },
      { t: 'β', sub: true },
      { t: ' = 3 MHz', sub: false },
    ])
  })
})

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

describe('what the read head tells', () => {
  it('has the unit of its quantity, with a prefix where the quantity has some', () => {
    expect(formatReading('n', 2.25e10)).toBe('2,25·10¹⁰ cm⁻³')
    expect(formatReading('E', 1e4)).toBe('10,0 kV/cm')
    expect(formatReading('W_L − W_F', 1.04)).toBe('1,04 eV')
    expect(formatReading('ϱ', 7e-5)).toBe('7·10⁻⁵ A·s/cm³')
    expect(formatReading('ψ_s', 0.6)).toBe('0,600 V')
    expect(formatReading('j_nE', 2)).toBe('2,00 A/cm²')
    expect(formatReading('f', 0.5)).toBe('0,500')
  })
})
