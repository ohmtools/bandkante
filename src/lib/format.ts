// Zahlen für die Anzeige: drei geltende Stellen, Zehnerpotenzen hoch gestellt, echtes Minus. Immer
// europäisch (Dezimalkomma, schmales Leerzeichen zwischen den Tausendern), auch in der englischen
// Oberfläche: die Sprache ändert nur die Wörter. Gerechnet wird immer mit voller Genauigkeit.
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

/**
 * Text mit Indizes zerlegen: „j_C in A/cm²“ → j, tiefgestelltes C, „ in A/cm²“. Ein Index sind
 * Buchstaben (auch griechische: f_β) und Ziffern, auch mit „,0“ dahinter (d_ox,0); ein Komma mit Leerzeichen danach gehört
 * zum Satz (U_th, …).
 */
export function splitSub(text: string): { t: string; sub: boolean }[] {
  const out: { t: string; sub: boolean }[] = []
  const re = /_([A-Za-z0-9\u0370-\u03FF]+(?:,\d+)?)/g
  let last = 0
  for (let mt = re.exec(text); mt; mt = re.exec(text)) {
    if (mt.index > last) out.push({ t: text.slice(last, mt.index), sub: false })
    out.push({ t: mt[1], sub: true })
    last = mt.index + mt[0].length
  }
  if (last < text.length) out.push({ t: text.slice(last), sub: false })
  return out
}

/** Für Bildschirmleser: Indizes ohne Unterstrich („U_CE“ → „UCE“, nicht „U Unterstrich CE“) */
export function plainSub(text: string): string {
  return splitSub(text)
    .map((p) => p.t)
    .join('')
}

/** Dezimalzeichen und Tausendertrennung, unabhängig von der Sprache */
export const DECIMAL = ','
const GROUP = '\u202f'

/** Eine Zahl mit drei geltenden Stellen, ohne Einheit; große und kleine mit Zehnerpotenz */
export function formatNumber(v: number, digits = 3): string {
  if (!Number.isFinite(v)) return v > 0 ? '∞' : v < 0 ? '−∞' : '–'
  if (v === 0) return '0'
  const a = Math.abs(v)
  const sign = v < 0 ? '−' : ''
  if (a >= 1e-3 && a < 1e5) {
    const s = Number(a.toPrecision(digits))
    // drei geltende Stellen, auch mit Nullen am Ende (0,991; 1,00); ab 1 000 gruppiert
    const str = s >= 1000 && Number.isInteger(s) ? String(s) : a.toPrecision(digits)
    const [int, frac] = (str.includes('e') ? String(s) : str).split('.')
    const whole = Number(int) >= 1000 ? groups(Number(int)) : int
    return sign + whole + (frac ? DECIMAL + frac : '')
  }
  // ganze Zahlen bis 10⁷ mit Tausendertrennung (Zeitlupe 1 : 50 000)
  if (Number.isInteger(a) && a < 1e7 && String(a).replace(/0+$/, '').length <= digits) return sign + groups(a)
  // Mantisse und Exponent gerundet aus der e-Schreibweise (a / 10 ** exp unterlief bei 5e-324)
  const [ms, es] = a.toExponential(digits - 1).split('e')
  const e = Number(es)
  const m = String(Number(ms)).replace('.', DECIMAL)
  return `${sign}${m === '1' ? '' : `${m}·`}10${superscript(e)}`
}

/** Wie formatNumber, aber ohne Nullen am Ende (Skalen, Achsen); die Tausender bleiben */
export function formatTrim(v: number, digits = 3): string {
  const s = formatNumber(v, digits)
  const d = DECIMAL
  if (s.includes('·') || !s.includes(d)) return s
  const t = s.replace(/0+$/, '')
  return t.endsWith(d) ? t.slice(0, -1) : t
}

/**
 * Für ein Eingabefeld: ohne Tausendertrennung und Hochzahlen, große und kleine mit e (4,5e14,
 * 1e18), damit `parseNumber` genau das wieder liest.
 */
export function formatInput(v: number, digits = 4): string {
  if (!Number.isFinite(v)) return ''
  if (v === 0) return '0'
  const a = Math.abs(v)
  const sign = v < 0 ? '-' : ''
  let s: string
  if (a >= 1e-3 && a < 1e5) s = String(Number(a.toPrecision(digits)))
  else {
    const [mant, exp] = a.toExponential(digits - 1).split('e')
    s = `${Number(mant)}e${Number(exp)}`
  }
  return sign + s.replace('.', DECIMAL)
}

function groups(n: number): string {
  return String(n).replace(/\B(?=(\d{3})+(?!\d))/g, GROUP)
}

/** Wert mit Einheit, in der passenden Einheit der Größe */
export function formatQuantity(v: number, q: QuantityKey, digits = 3): string {
  const quantity = QUANTITIES[q]
  return formatWithUnits(v, quantity.units, digits)
}

export function formatWithUnits(v: number, units: readonly Unit[], digits = 3): string {
  if (!Number.isFinite(v)) return formatNumber(v)
  const u = pickUnit(units, v)
  const shown = v / u.factor
  const label = u.label
  return label ? `${formatNumber(shown, digits)} ${label}` : formatNumber(shown, digits)
}

/** Dichte wie „4,5·10¹⁴ cm⁻³“, 0 als „ohne“ (Text kommt von außen) */
export function formatDensity(v: number, none: string): string {
  if (v <= 0) return none
  return `${formatNumber(v)} cm⁻³`
}

/** Dezimalpräfixe beim Eintippen als Zehnerexponent; „u“ steht für µ */
const PREFIXES: Record<string, number> = {
  a: -18,
  f: -15,
  p: -12,
  n: -9,
  µ: -6,
  u: -6,
  m: -3,
  k: 3,
  M: 6,
  G: 9,
  T: 12,
  P: 15,
}

/** Einfache Einheiten, vor die ein Präfix treten kann (µm, mV, meV, ns …) */
const BASE_UNITS = new Set(['m', 's', 'V', 'eV', 'A', 'F', 'S', 'Ω', 'Hz', 'W', 'J', 'K'])

/**
 * Gemeinsame Schreibweise für Eingabe und Einheit: ohne Leerraum, echtes µ, ASCII-Minus, „^“ vor
 * Exponenten (10¹⁴ → 10^14, 10^(−3) → 10^-3), Malzeichen als „·“.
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

/** Zehnerexponent des Präfixes einer Feldeinheit: „µm“ → −6, „mV“ → −3, „V“ und „cm⁻³“ → 0 */
function unitExponent(unit: string): number {
  const u = canonical(unit)
  const p = PREFIXES[u[0]]
  return p !== undefined && u[0] !== 'u' && BASE_UNITS.has(u.slice(1)) ? p : 0
}

/**
 * Nur die Zahl: Dezimalkomma oder -punkt, 4.5e14, 4.5·10^14, 10^14. Vor „10^“ steht eine Mantisse nur
 * mit Malzeichen (sonst wäre „2510^3“ 25·10³). Gerechnet über die e-Schreibweise, damit 10^−5 genau
 * 10⁻⁵ ist (10 ** −5 ergäbe 9,999…·10⁻⁶) und ein angezeigter Wert eingetippt genau derselbe bleibt.
 */
function parsePlain(s: string): number {
  s = s.replace(',', '.')
  const pow = s.match(/^(?:([+-]?(?:\d+\.?\d*|\.\d+))[·x]|([+-]?)[·x]?)10\^([+-]?\d+)$/)
  if (pow) return Number(`${pow[1] ?? `${pow[2]}1`}e${pow[3]}`)
  if (!/^[+-]?(\d+\.?\d*|\.\d+)(e[+-]?\d+)?$/i.test(s)) return NaN
  return Number(s)
}

/**
 * Liest eine eingetippte Zahl: Dezimalkomma oder -punkt, „4,5e14“, „4,5·10^14“, „4,5×10¹⁴“,
 * „10^(−3)“, „1E-3“, dazu ein Dezimalpräfix am Ende („500m“, „2,5k“, „30n“, „5u“ für 5µ). Eine
 * Einheit darf nicht folgen. `unit` ist die Einheit des Felds: trägt sie selbst einen Präfix, ersetzt
 * der eingetippte ihn (im µm-Feld ist „500n“ 500 nm, also 0,5; im mV-Feld ist „0,5k“ 500 V, also
 * 500 000). Gibt NaN für Unlesbares.
 */
export function parseNumber(input: string, unit = ''): number {
  const s = canonical(input.trim())
  if (!s) return NaN
  const plain = parsePlain(s)
  if (Number.isFinite(plain)) return plain
  const p = PREFIXES[s.slice(-1)]
  if (p === undefined) return NaN
  const v = parsePlain(s.slice(0, -1))
  if (!Number.isFinite(v)) return NaN
  // ein Schritt mit einer genauen Zehnerpotenz: 300m ist 300 / 1000 = 0,3, nicht 300 · 0,001 und
  // nicht 500 · 10⁻⁹ / 10⁻⁶ = 0,4999…
  const k = p - unitExponent(unit)
  return k < 0 ? v / Number(`1e${-k}`) : v * Number(`1e${k}`)
}

/**
 * Einheit, die neben einer Eingabe stehen soll, damit beides zusammen wörtlich stimmt: endet die
 * Eingabe auf einen Präfix und hat die Feldeinheit selbst einen, ersetzt der eingetippte ihn, und
 * daneben steht nur die Grundeinheit („20m“ im meV-Feld: „eV“, gelesen 20 meV). Sonst die Feldeinheit,
 * auch bei zusammengesetzten Einheiten, wo der Präfix ein Faktor ist („2m“ neben „mV/K“).
 */
export function unitBesideInput(input: string, unit: string): string {
  const s = canonical(input.trim())
  if (unitExponent(unit) === 0 || PREFIXES[s.slice(-1)] === undefined) return unit
  return Number.isFinite(parsePlain(s.slice(0, -1))) ? unit.slice(1) : unit
}

/** Kurz mit Dezimalpräfix: 50 000 → „50k“, 2·10⁹ → „2G“ (Zeitlupe, wo der Platz knapp ist) */
export function formatPrefixed(v: number): string {
  const prefixes = ['', 'k', 'M', 'G', 'T']
  let i = 0
  // nach dem Runden auf drei Stellen gewählt: 999 999 ist „1M“, nicht „1 000k“
  while (i < prefixes.length - 1 && Math.abs(Number((v / 1000 ** i).toPrecision(3))) >= 1000) i++
  return `${formatTrim(v / 1000 ** i)}${prefixes[i]}`
}
