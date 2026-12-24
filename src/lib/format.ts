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

/** "j_C in A/cm²" → "j", subscript "C", " in A/cm²" */
export function splitSub(text: string): { t: string; sub: boolean }[] {
  const out: { t: string; sub: boolean }[] = []
  const re = /_([A-Za-z0-9\u0370-\u03FF]+(?:,[A-Za-z0-9]+)?)/g
  let last = 0
  for (let mt = re.exec(text); mt; mt = re.exec(text)) {
    if (mt.index > last) out.push({ t: text.slice(last, mt.index), sub: false })
    out.push({ t: mt[1], sub: true })
    last = mt.index + mt[0].length
  }
  if (last < text.length) out.push({ t: text.slice(last), sub: false })
  return out
}

/** For screen readers: "U_CE" → "UCE", not "U underscore CE" */
export function plainSub(text: string): string {
  return splitSub(text)
    .map((p) => p.t)
    .join('')
}

export const DECIMAL = ','
const GROUP = '\u202f'

export function formatNumber(v: number, digits = 3): string {
  if (!Number.isFinite(v)) return v > 0 ? '∞' : v < 0 ? '−∞' : '–'
  if (v === 0) return '0'
  const a = Math.abs(v)
  const sign = v < 0 ? '−' : ''
  if (a >= 1e-3 && a < 1e5) {
    const s = Number(a.toPrecision(digits))
    const str = s >= 1000 && Number.isInteger(s) ? String(s) : a.toPrecision(digits)
    const [int, frac] = (str.includes('e') ? String(s) : str).split('.')
    const whole = Number(int) >= 1000 ? groups(Number(int)) : int
    return sign + whole + (frac ? DECIMAL + frac : '')
  }
  if (Number.isInteger(a) && a < 1e7 && String(a).replace(/0+$/, '').length <= digits) return sign + groups(a)
  const [ms, es] = a.toExponential(digits - 1).split('e')
  const e = Number(es)
  const m = String(Number(ms)).replace('.', DECIMAL)
  return `${sign}${m === '1' ? '' : `${m}·`}10${superscript(e)}`
}

export function formatTrim(v: number, digits = 3): string {
  const s = formatNumber(v, digits)
  const d = DECIMAL
  if (s.includes('·') || !s.includes(d)) return s
  const t = s.replace(/0+$/, '')
  return t.endsWith(d) ? t.slice(0, -1) : t
}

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

/** powers of ten; "u" stands for µ */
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

const BASE_UNITS = new Set(['m', 's', 'V', 'eV', 'A', 'F', 'S', 'Ω', 'Hz', 'W', 'J', 'K'])

const FROM_SUP: Record<string, string> = Object.fromEntries(Object.entries(SUP).map(([k, v]) => [v, k]))

const fromSuperscript = (run: string) => run.replace(/./g, (ch) => FROM_SUP[ch] ?? ch)

function canonical(input: string): string {
  return input
    .replace(/\s+/g, '')
    .replace(/μ/g, 'µ')
    .replace(/[−–]/g, '-')
    .replace(/\*\*/g, '^')
    .replace(/[⁰¹²³⁴⁵⁶⁷⁸⁹⁻]+/g, (run) => `^${fromSuperscript(run)}`)
    .replace(/\^\^/g, '^')
    .replace(/\^[({]([+-]?\d+)[)}]/g, '^$1')
    .replace(/[*×⋅]/g, '·')
}

function unitExponent(unit: string): number {
  const u = canonical(unit)
  const p = PREFIXES[u[0]]
  return p !== undefined && u[0] !== 'u' && BASE_UNITS.has(u.slice(1)) ? p : 0
}

function parsePlain(s: string): number {
  s = s.replace(',', '.')
  const pow = s.match(/^(?:([+-]?(?:\d+\.?\d*|\.\d+))[·x]|([+-]?)[·x]?)10\^([+-]?\d+)$/)
  if (pow) return Number(`${pow[1] ?? `${pow[2]}1`}e${pow[3]}`)
  if (!/^[+-]?(\d+\.?\d*|\.\d+)(e[+-]?\d+)?$/i.test(s)) return NaN
  return Number(s)
}

/** `unit`: the unit of the field; a typed prefix replaces its prefix. NaN for unreadable input */
export function parseNumber(input: string, unit = ''): number {
  const s = canonical(input.trim())
  if (!s) return NaN
  const plain = parsePlain(s)
  if (Number.isFinite(plain)) return plain
  const p = PREFIXES[s.slice(-1)]
  if (p === undefined) return NaN
  const v = parsePlain(s.slice(0, -1))
  if (!Number.isFinite(v)) return NaN
  const k = p - unitExponent(unit)
  return k < 0 ? v / Number(`1e${-k}`) : v * Number(`1e${k}`)
}

export function unitBesideInput(input: string, unit: string): string {
  const s = canonical(input.trim())
  if (unitExponent(unit) === 0 || PREFIXES[s.slice(-1)] === undefined) return unit
  return Number.isFinite(parsePlain(s.slice(0, -1))) ? unit.slice(1) : unit
}

export function formatPrefixed(v: number): string {
  const prefixes = ['', 'k', 'M', 'G', 'T']
  let i = 0
  while (i < prefixes.length - 1 && Math.abs(Number((v / 1000 ** i).toPrecision(3))) >= 1000) i++
  return `${formatTrim(v / 1000 ** i)}${prefixes[i]}`
}

/** For KaTeX; European in both languages, like `formatNumber` */
export function texNumber(v: number, units?: readonly Unit[], digits = 3): string {
  if (!Number.isFinite(v)) return '\\infty'
  const u = units ? pickUnit(units, v) : { label: '', factor: 1 }
  const x = v / u.factor
  const dec = '{,}'
  let s: string
  const a = Math.abs(x)
  if (x === 0) s = '0'
  else if (a >= 1e-3 && a < 1e5) {
    const [int, frac] = String(Number(x.toPrecision(digits))).split('.')
    s = int.replace(/\B(?=(\d{3})+(?!\d))/g, '\\,') + (frac ? dec + frac : '')
  } else {
    let e = Math.floor(Math.log10(a))
    let mant = Number((x / 10 ** e).toPrecision(digits))
    if (Math.abs(mant) >= 10) {
      mant = Number((mant / 10).toPrecision(digits))
      e += 1
    }
    s = `${String(mant).replace('.', dec)} \\cdot 10^{${e}}`
  }
  return s + (u.label ? `\\,\\mathrm{${texUnit(u.label)}}` : '')
}

function texUnit(label: string): string {
  return label
    .replaceAll('µ', '\\mu ')
    .replaceAll('Ω', '\\Omega ')
    .replaceAll('·', '\\cdot ')
    .replaceAll('%', '\\%')
    .replace(/[⁰¹²³⁴⁵⁶⁷⁸⁹⁻]+/g, (run) => `^{${fromSuperscript(run)}}`)
}

/** What the read head tells: `q` as the simulations name it */
export function formatReading(q: string, v: number): string {
  if (q === 'n' || q === 'p') return `${formatNumber(v)} cm⁻³`
  if (q === 'E') return formatQuantity(v, 'E')
  if (q.startsWith('W_L')) return `${formatNumber(v)} eV`
  if (q === 'ϱ') return `${formatNumber(v)} A·s/cm³`
  if (q === 'ψ_s') return `${formatNumber(v)} V`
  if (q.startsWith('j_')) return formatQuantity(v, 'j')
  return formatNumber(v)
}
