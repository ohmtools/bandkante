// Zahlen für die Anzeige: drei geltende Stellen, Dezimalzeichen der Sprache, Zehnerpotenzen hoch
// gestellt, echtes Minus. Gerechnet wird immer mit voller Genauigkeit. Ohne Texte; die Sprache kommt
// als Argument.
import { pickUnit, QUANTITIES, type QuantityKey, type Unit } from '@/lib/quantities'

const SUP: Record<string, string> = {
  '0': '⁰',
  '1': '¹',
  '2': '²',
  '3': '³',
  '4': '⁴',
  '5': '⁵',
  '6': '⁶',
  '7': '⁷',
  '8': '⁸',
  '9': '⁹',
  '-': '⁻',
}

export function superscript(n: number | string): string {
  return String(n)
    .split('')
    .map((ch) => SUP[ch] ?? ch)
    .join('')
}

function decimal(locale: string): string {
  return locale === 'de' ? ',' : '.'
}

/** Eine Zahl mit drei geltenden Stellen, ohne Einheit; große und kleine mit Zehnerpotenz */
export function formatNumber(v: number, locale: string, digits = 3): string {
  if (!Number.isFinite(v)) return v > 0 ? '∞' : v < 0 ? '−∞' : '–'
  if (v === 0) return '0'
  const a = Math.abs(v)
  const sign = v < 0 ? '−' : ''
  if (a >= 1e-3 && a < 1e5) {
    const s = Number(a.toPrecision(digits))
    if (s >= 1000) return sign + groups(Math.round(s), locale)
    // drei geltende Stellen, auch mit Nullen am Ende (0,991; 1,00)
    const str = a.toPrecision(digits)
    return sign + (str.includes('e') ? String(s) : str).replace('.', decimal(locale))
  }
  // ganze Zahlen bis 10⁷ mit Tausendertrennung (Zeitlupe 1 : 50 000)
  if (Number.isInteger(a) && a < 1e7 && String(a).replace(/0+$/, '').length <= digits) return sign + groups(a, locale)
  const exp = Math.floor(Math.log10(a))
  let mant = Number((a / 10 ** exp).toPrecision(digits))
  let e = exp
  if (mant >= 10) {
    mant /= 10
    e += 1
  }
  const m = String(Number(mant.toPrecision(digits))).replace('.', decimal(locale))
  return `${sign}${m === '1' ? '' : `${m}·`}10${superscript(e)}`
}

/** Wie formatNumber, aber ohne Nullen am Ende (Skalen, Achsen) */
export function formatTrim(v: number, locale: string, digits = 3): string {
  const s = formatNumber(v, locale, digits)
  return s.includes('·') ? s : s.replace(/([.,]\d*?)0+$/, '$1').replace(/[.,]$/, '')
}

function groups(n: number, locale: string): string {
  return String(n).replace(/\B(?=(\d{3})+(?!\d))/g, locale === 'de' ? '\u202f' : ',')
}

/** Wert mit Einheit, in der passenden Einheit der Größe */
export function formatQuantity(v: number, q: QuantityKey, locale: string, digits = 3): string {
  const quantity = QUANTITIES[q]
  return formatWithUnits(v, quantity.units, locale, digits)
}

export function formatWithUnits(v: number, units: readonly Unit[], locale: string, digits = 3): string {
  if (!Number.isFinite(v)) return formatNumber(v, locale)
  const u = pickUnit(units, v)
  const shown = v / u.factor
  const label = u.label
  return label ? `${formatNumber(shown, locale, digits)} ${label}` : formatNumber(shown, locale, digits)
}

/** Dichte wie „4,5·10¹⁴ cm⁻³“, 0 als „ohne“ (Text kommt von außen) */
export function formatDensity(v: number, locale: string, none: string): string {
  if (v <= 0) return none
  return `${formatNumber(v, locale)} cm⁻³`
}

/**
 * Liest eine eingetippte Zahl: Dezimalkomma oder -punkt, „4,5e14“, „4,5·10^14“, „4,5×10¹⁴“, „1E-3“.
 * Gibt NaN für Unlesbares.
 */
export function parseNumber(input: string): number {
  let s = input.trim().replace(/\s+/g, '').replace(/−/g, '-')
  if (!s) return NaN
  const fromSup: Record<string, string> = Object.fromEntries(Object.entries(SUP).map(([k, v]) => [v, k]))
  s = s.replace(/[⁰¹²³⁴⁵⁶⁷⁸⁹⁻]/g, (ch) => fromSup[ch] ?? ch)
  s = s.replace(',', '.')
  // 4.5·10^14, 4.5*10^14, 4.5x10^14, 10^14
  const pow = s.match(/^([+-]?\d*\.?\d*)?(?:[·*×x])?10\^?([+-]?\d+)$/)
  if (pow) {
    const m = pow[1] === undefined || pow[1] === '' || pow[1] === '+' || pow[1] === '-' ? Number(`${pow[1] ?? ''}1`) : Number(pow[1])
    return m * 10 ** Number(pow[2])
  }
  if (!/^[+-]?(\d+\.?\d*|\.\d+)(e[+-]?\d+)?$/i.test(s)) return NaN
  return Number(s)
}

/** Kurz mit Dezimalpräfix: 50 000 → „50k“, 2·10⁹ → „2G“ (Zeitlupe, wo der Platz knapp ist) */
export function formatPrefixed(v: number, locale: string): string {
  const prefixes = ['', 'k', 'M', 'G', 'T']
  let i = 0
  while (i < prefixes.length - 1 && Math.abs(v) >= 1000 ** (i + 1)) i++
  return `${formatTrim(v / 1000 ** i, locale)}${prefixes[i]}`
}
