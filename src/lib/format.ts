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

/** Dezimalpräfixe beim Eintippen; „u“ steht für µ */
const PREFIXES: Record<string, number> = {
  a: 1e-18,
  f: 1e-15,
  p: 1e-12,
  n: 1e-9,
  µ: 1e-6,
  u: 1e-6,
  m: 1e-3,
  c: 1e-2,
  k: 1e3,
  M: 1e6,
  G: 1e9,
  T: 1e12,
  P: 1e15,
}

/** Einfache Einheiten, vor die ein Präfix treten kann (µm, mV, meV, ns, kK …) */
const BASE_UNITS = new Set(['m', 's', 'V', 'eV', 'A', 'F', 'S', 'Ω', 'Hz', 'W', 'J', 'K'])

/**
 * Gemeinsame Schreibweise für Eingabe und Einheit: ohne Leerraum, echtes µ, ASCII-Minus, „^“ vor
 * Exponenten (cm⁻³ → cm^-3, 10¹⁴ → 10^14, 10^(−3) → 10^-3), Malzeichen als „·“.
 */
function canonical(input: string): string {
  const fromSup: Record<string, string> = Object.fromEntries(Object.entries(SUP).map(([k, v]) => [v, k]))
  return input
    .replace(/\s+/g, '')
    .replace(/μ/g, 'µ')
    .replace(/[−–]/g, '-')
    .replace(/\*\*/g, '^')
    .replace(/[⁰¹²³⁴⁵⁶⁷⁸⁹⁻]+/g, (run) => `^${run.replace(/./g, (ch) => fromSup[ch] ?? ch)}`)
    .replace(/\^\^/g, '^')
    .replace(/\^[({]([+-]?\d+)[)}]/g, '^$1')
    .replace(/[*×⋅]/g, '·')
}

/** Präfix und Grundeinheit einer Feldeinheit: „µm“ → m mit 10⁻⁶, „V“ → V mit 1, „cm⁻³“ → keine */
function splitUnit(unit: string): { base: string; factor: number } | null {
  if (BASE_UNITS.has(unit)) return { base: unit, factor: 1 }
  const p = PREFIXES[unit[0]]
  if (p !== undefined && unit[0] !== 'u' && BASE_UNITS.has(unit.slice(1))) return { base: unit.slice(1), factor: p }
  return null
}

/** Nur die Zahl: Dezimalkomma oder -punkt, 4.5e14, 4.5·10^14, 10^14 */
function parsePlain(s: string): number {
  s = s.replace(',', '.')
  const pow = s.match(/^([+-]?\d*\.?\d*)?(?:[·x])?10\^([+-]?\d+)$/)
  if (pow) {
    const mant = pow[1] === undefined || pow[1] === '' || pow[1] === '+' || pow[1] === '-' ? Number(`${pow[1] ?? ''}1`) : Number(pow[1])
    if (!Number.isFinite(mant)) return NaN
    return mant * 10 ** Number(pow[2])
  }
  if (!/^[+-]?(\d+\.?\d*|\.\d+)(e[+-]?\d+)?$/i.test(s)) return NaN
  return Number(s)
}

/**
 * Liest eine eingetippte Zahl: Dezimalkomma oder -punkt, „4,5e14“, „4,5·10^14“, „4,5×10¹⁴“,
 * „10^(−3)“, „1E-3“, dazu ein Dezimalpräfix („500m“, „2,5k“, „30n“, „5u“ für 5µ). Mit `unit`, der
 * Einheit des Felds, darf auch eine Einheit folgen: im µm-Feld wird „500 nm“ zu 0,5 und „500n“
 * ebenso (der Präfix gilt für die Grundeinheit m), im V-Feld „300m“ zu 0,3. Gibt NaN für Unlesbares.
 */
export function parseNumber(input: string, unit = ''): number {
  const s = canonical(input.trim())
  if (!s) return NaN
  const plain = parsePlain(s)
  if (Number.isFinite(plain)) return plain
  const u = canonical(unit)
  const split = splitUnit(u)
  const fieldFactor = split?.factor ?? 1
  // Endungen, von der längsten Deutung her: die Einheit des Felds, die Grundeinheit, Präfix mit
  // Grundeinheit, Präfix allein
  const endings: [string, number][] = []
  if (u) endings.push([u, 1])
  if (split) {
    endings.push([split.base, 1 / fieldFactor])
    for (const [p, f] of Object.entries(PREFIXES)) endings.push([p + split.base, f / fieldFactor])
  }
  for (const [p, f] of Object.entries(PREFIXES)) if (p !== 'c') endings.push([p, f / fieldFactor])
  for (const [end, factor] of endings) {
    if (!s.endsWith(end) || s.length === end.length) continue
    const v = parsePlain(s.slice(0, -end.length))
    if (Number.isFinite(v)) return v * factor
  }
  return NaN
}

/** Kurz mit Dezimalpräfix: 50 000 → „50k“, 2·10⁹ → „2G“ (Zeitlupe, wo der Platz knapp ist) */
export function formatPrefixed(v: number, locale: string): string {
  const prefixes = ['', 'k', 'M', 'G', 'T']
  let i = 0
  while (i < prefixes.length - 1 && Math.abs(v) >= 1000 ** (i + 1)) i++
  return `${formatTrim(v / 1000 ** i, locale)}${prefixes[i]}`
}
