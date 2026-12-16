import { createContext, useContext, useEffect, useId, useRef, useState, type ReactNode } from 'react'

import { Sub } from '@/components/sub'
import { Popup } from '@/components/ohmtools/popup'
import { Tex } from '@/components/tex'
import { m } from '@/i18n'
import { DEF, type Constants } from '@/lib/constants'
import { parseRef } from '@/lib/effects'
import { formatInput, formatNumber, formatWithUnits, parseNumber, plainSub } from '@/lib/format'
import { fillFormula, shownFormula } from '@/lib/formulas'
import { QUANTITIES, pickUnit, shownQuantity, type QuantityKey } from '@/lib/quantities'
import type { Sim } from '@/lib/sims'
import { cn } from '@/lib/utils'

/** Was Felder und Formeln brauchen: Werte der Simulation, Konstanten, Material */
export type BenchValues = {
  sim: Sim
  values: Record<string, number>
  constants: Constants
  material: string
  openConstant: (key: string) => void
  /** pnp oder pFET: Formeln und Legenden mit den gespiegelten Zeichen (Löcher, n-Substrat) */
  mirrored: boolean
}

export const BenchContext = createContext<BenchValues | null>(null)

export function useBenchValues(): BenchValues {
  const v = useContext(BenchContext)
  if (!v) throw new Error('BenchContext fehlt')
  return v
}


/** Wert mit Einheit einer Größe */
export function fmtQ(v: number, q: QuantityKey, digits = 3): string {
  return formatWithUnits(v, QUANTITIES[q].units, digits)
}

/** Seitenangabe wie im Skript, auf Englisch mit „p.“ */
export function formatRef(ref: string): string {
  const r = parseRef(ref)
  const loc = (s: string) =>
    s
      .replaceAll('S.', m.page)
      .replaceAll('Zusatz Bandlücke', m.supplementGap)
      .replaceAll('Zusatz MOS', m.supplementMos)
  if (r.kind === 'beyond') return m.beyond
  if (r.kind === 'derived') return `${m.derived} ${loc(r.text)}`
  return loc(r.text)
}

/**
 * Wert in einem kleinen Feld (24 px hoch, größere Tippfläche): Feld heißt änderbar. Tippen macht es
 * zur Eingabe, auch in der Form 4,5e14, 4,5·10^14 oder mit Dezimalpräfix und Einheit (500n, 500 nm,
 * 300m); gültige Zahlen wirken sofort, Enter schließt,
 * Esc stellt den alten Wert her. Darunter steht der Bereich; Unlesbares und Werte außerhalb werden
 * dort erklärt und nicht übernommen.
 */
export function ValueField({
  value,
  display,
  label,
  min,
  max,
  allowZero = false,
  onChange,
  toInternal = (v) => v,
  fromInternal = (v) => v,
  unit,
  className,
  boxStart = false,
}: {
  value: number
  display: string
  label: string
  min: number
  max: number
  allowZero?: boolean
  onChange: (v: number) => void
  /** angezeigte Einheit → Rechnung (z. B. µm → cm) */
  toInternal?: (v: number) => number
  fromInternal?: (v: number) => number
  unit?: string
  className?: string
  /** Bereich und Fehler links bündig darunter (am linken Rand, wo rechts bündig hinausragte) */
  boxStart?: boolean
}) {
  const [editing, setEditing] = useState(false)
  const [text, setText] = useState('')
  const [error, setError] = useState<string | null>(null)
  // Bereich und Fehler über dem Feld, wenn darunter kein Platz ist (die Quellen unten am Rand)
  const [above, setAbove] = useState(false)
  const original = useRef(value)
  const input = useRef<HTMLInputElement>(null)
  const button = useRef<HTMLButtonElement>(null)
  // Nach Enter oder Esc zurück auf den Knopf (sonst landete der Fokus auf der Seite); nach dem
  // Verlassen des Felds nicht
  const refocus = useRef(false)
  const boxId = useId()
  useEffect(() => {
    if (editing) input.current?.select()
    else if (refocus.current) {
      refocus.current = false
      button.current?.focus()
    }
  }, [editing])
  const fmtShown = (v: number) => formatInput(fromInternal(v))
  const start = () => {
    original.current = value
    setText(fmtShown(value))
    setError(null)
    const r = button.current?.getBoundingClientRect()
    setAbove(!!r && r.bottom + 96 > window.innerHeight)
    setEditing(true)
  }
  const apply = (s: string) => {
    setText(s)
    const shown = parseNumber(s, unit)
    if (!Number.isFinite(shown)) {
      setError(m.notANumber)
      return
    }
    // auf 15 Stellen: 5 µs sind sonst 4,9999999999999996·10⁻⁶ s (im Link, und ein Schatten mit genau
    // 5 µs gälte als anders)
    const v = Number(toInternal(shown).toPrecision(15))
    // Spielraum für Rundung beim Umrechnen, auch bei negativen Grenzen (−16 V)
    const tol = 1e-9 * Math.max(Math.abs(min), Math.abs(max))
    const ok = (allowZero && v === 0) || (v >= min - tol && v <= max + tol)
    if (!ok) {
      setError(m.outOfRange)
      return
    }
    setError(null)
    onChange(allowZero && v === 0 ? 0 : Math.min(max, Math.max(min, v)))
  }
  const rangeText = () => {
    // gespiegelt (pnp, pFET) vertauschen sich die Enden: das kleinere zuerst
    const ends = [fromInternal(min), fromInternal(max)].sort((x, y) => x - y)
    const a = formatNumber(ends[0])
    const b = formatNumber(ends[1])
    const u = unit ? ` ${unit}` : ''
    return allowZero ? m.rangeWithNone(a + u, b + u) : m.range(a + u, b + u)
  }
  if (editing) {
    return (
      <span className={cn('relative inline-flex', className)}>
        <input
          ref={input}
          // im selben Tippen fokussieren, sonst öffnet iOS die Tastatur erst beim zweiten
          autoFocus
          aria-label={label}
          aria-invalid={error !== null}
          aria-describedby={boxId}
          inputMode="text"
          autoComplete="off"
          autoCapitalize="off"
          autoCorrect="off"
          spellCheck={false}
          value={text}
          onChange={(e) => apply(e.target.value)}
          onBlur={() => setEditing(false)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              // ohne preventDefault ginge das keypress an den wieder fokussierten Knopf und öffnete
              // das Feld sofort neu
              e.preventDefault()
              refocus.current = true
              setEditing(false)
            }
            if (e.key === 'Escape') {
              e.stopPropagation()
              onChange(original.current)
              refocus.current = true
              setEditing(false)
            }
          }}
          className={cn(
            'h-6 w-28 rounded-md border bg-background px-1.5 font-mono text-xs outline-none focus:border-ring focus:ring-3 focus:ring-ring/50',
            error && 'border-destructive',
          )}
        />
        <span id={boxId} className={cn('absolute z-30 w-56 rounded-md border bg-popover px-2 py-1.5 text-xs shadow-md', above ? 'bottom-7' : 'top-7', boxStart ? 'left-0' : 'right-0')}>
          <span className="block text-muted-foreground">{rangeText()}</span>
          {error && <span className="block text-destructive">{error}</span>}
        </span>
      </span>
    )
  }
  return (
    <button
      ref={button}
      type="button"
      // der sichtbare Wert gehört zum Namen (sonst hört ein Bildschirmleser nur „Wert eingeben“)
      aria-label={m.enterValue(label, display)}
      onClick={start}
      className={cn(
        'relative inline-flex h-6 cursor-text items-center justify-center rounded-sm border bg-muted px-[7px] font-mono text-xs font-medium whitespace-nowrap after:absolute after:-inset-2.5 hover:border-ring',
        className,
      )}
    >
      {display}
    </button>
  )
}

/** TeX für eine Zahl mit Einheit: 1{,}5 \cdot 10^{10}\,\mathrm{cm^{-3}} */
export function texNumber(v: number, units?: readonly { label: string; factor: number }[]): string {
  if (!Number.isFinite(v)) return '\\infty'
  const u = units ? pickUnit(units, v) : { label: '', factor: 1 }
  const x = v / u.factor
  // Dezimalkomma auch in der englischen Oberfläche ({,} ohne Abstand dahinter)
  const dec = '{,}'
  let s: string
  const a = Math.abs(x)
  if (x === 0) s = '0'
  else if (a >= 1e-3 && a < 1e5) {
    // ab 1 000 mit schmalem Abstand zwischen den Tausendern, wie überall (1 350)
    const [int, frac] = String(Number(x.toPrecision(3))).split('.')
    s = int.replace(/\B(?=(\d{3})+(?!\d))/g, '\\,') + (frac ? dec + frac : '')
  }
  else {
    let e = Math.floor(Math.log10(a))
    let mant = Number((x / 10 ** e).toPrecision(3))
    // 9,9996·10²⁰ rundet auf 10,0: eine Stelle weiter
    if (Math.abs(mant) >= 10) {
      mant = Number((mant / 10).toPrecision(3))
      e += 1
    }
    s = `${String(mant).replace('.', dec)} \\cdot 10^{${e}}`
  }
  return s + (u.label ? `\\,\\mathrm{${texUnit(u.label)}}` : '')
}

const SUPER = '⁰¹²³⁴⁵⁶⁷⁸⁹⁻'

/** Einheit für TeX: µ, Ω, ·, % und Hochzahlen (cm⁻³s⁻¹, A/(cm²·K²)) überall ersetzt */
function texUnit(label: string): string {
  return label
    .replaceAll('µ', '\\mu ')
    .replaceAll('Ω', '\\Omega ')
    .replaceAll('·', '\\cdot ')
    .replaceAll('%', '\\%')
    .replace(/[⁰¹²³⁴⁵⁶⁷⁸⁹⁻]+/g, (run) => `^{${[...run].map((c) => '0123456789-'[SUPER.indexOf(c)]).join('')}}`)
}

/** Größe einer Formel: Name, Zeichen, Einheiten, Wert */
function varInfo(key: string, ctx: BenchValues) {
  const cdef = DEF[key] ?? DEF[`${key}_${ctx.material}`] ?? (key === 'epsox' ? DEF.epsr_SiO2 : undefined)
  if (cdef) {
    return {
      tex: cdef.tex,
      name: m.constNames[cdef.base] ?? cdef.base,
      units: [{ label: cdef.unit, factor: cdef.scale }],
      value: ctx.constants[cdef.key],
      constKey: cdef.key,
    }
  }
  // gezeigt wird das Gegenstück (D_p statt D_n …), der Wert steht unter dem ursprünglichen Schlüssel
  const shown = shownQuantity(key, ctx.mirrored)
  const q = (QUANTITIES as Record<string, (typeof QUANTITIES)[QuantityKey]>)[shown]
  return {
    tex: q?.tex ?? key,
    name: m.quantityNames[shown] ?? key,
    units: q?.units ?? [{ label: '', factor: 1 }],
    value: ctx.values[key],
    constKey: null as string | null,
  }
}

/**
 * Berechneter Wert, punktiert unterstrichen; Tippen öffnet die Formel: Name und Seite, die Formel,
 * dieselbe mit den Zahlen eingesetzt, das Ergebnis und die Legende. Das Popover bleibt offen,
 * während man Regler bewegt, und rechnet mit.
 */
export function Computed({
  formula,
  quantity,
  value,
  children,
  className,
}: {
  formula: string
  quantity: QuantityKey
  value: number
  children?: ReactNode
  className?: string
}) {
  const ctx = useBenchValues()
  const f = shownFormula(formula, ctx.mirrored)
  const shownQ = shownQuantity(quantity, ctx.mirrored)
  const name = m.quantityNames[shownQ] ?? quantity
  const text = children ?? fmtQ(value, quantity)
  if (!f) return <span className={cn('font-mono', className)}>{text}</span>
  const sub = fillFormula(f, (k) => {
    const info = varInfo(k, ctx)
    return info.value === undefined ? null : texNumber(info.value, info.units)
  })
  // Die Formeln stehen mit Dezimalkomma ({,}), in beiden Sprachen
  const tex = f.tex
  return (
    <Popup
      kind="popover"
      title={m.formulaFor(name)}
      align="start"
      side="top"
      className="w-[min(30rem,calc(100vw-2rem))]"
      trigger={
        <button
          type="button"
          // mit sichtbarem Formelzeichen („w_B = 895 nm“) gehört es auch in den Namen
          aria-label={children ? `${plainSub(QUANTITIES[shownQ]?.text ?? quantity)} = ${fmtQ(value, quantity)}, ${name}` : `${name}: ${fmtQ(value, quantity)}`}
          className={cn('cursor-pointer border-b border-dotted border-ring font-mono leading-5 whitespace-nowrap', className)}
        >
          {text}
        </button>
      }
    >
      <div className="flex flex-col gap-3 text-sm">
        <div className="flex items-baseline justify-between gap-3">
          <span className="font-semibold"><Sub text={name} /></span>
          <span className="shrink-0 font-mono text-xs text-muted-foreground">{formatRef(f.ref)}</span>
        </div>
        <Tex math={tex} display />
        <div>
          <div className="text-xs text-muted-foreground">{m.substituted}</div>
          <Tex math={sub} display className="font-mono" />
        </div>
        <div className="flex items-baseline justify-between gap-2 border-t pt-2">
          <span className="text-xs text-muted-foreground">{m.result}</span>
          <span className="font-mono font-medium">{fmtQ(value, quantity)}</span>
        </div>
        <div>
          <div className="mb-1 text-xs text-muted-foreground">{m.legend}</div>
          <ul className="flex flex-col">
            {f.vars.map((v) => {
              const info = varInfo(v.key, ctx)
              const kind = v.kind === 'param' ? m.kindParam : v.kind === 'const' ? m.kindConst : m.kindComputed
              const val = info.value === undefined ? '–' : formatWithUnits(info.value, info.units)
              const row = (
                <>
                  <span className="w-16 shrink-0">
                    <Tex math={info.tex} />
                  </span>
                  <span className="min-w-0 flex-1 text-left">
                    <Sub text={info.name} />
                    <span className="block text-xs text-muted-foreground">{kind}</span>
                  </span>
                  <span className="shrink-0 font-mono text-xs">{val}</span>
                </>
              )
              return (
                <li key={v.key} className="border-t first:border-t-0">
                  {info.constKey ? (
                    <button
                      type="button"
                      title={m.openConstant}
                      onClick={() => ctx.openConstant(info.constKey as string)}
                      className="flex w-full items-center gap-2 py-1.5 hover:bg-accent"
                    >
                      {row}
                    </button>
                  ) : (
                    <div className="flex items-center gap-2 py-1.5">{row}</div>
                  )}
                </li>
              )
            })}
          </ul>
        </div>
      </div>
    </Popup>
  )
}
