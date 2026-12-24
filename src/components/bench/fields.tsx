import { createContext, useContext, useEffect, useId, useLayoutEffect, useRef, useState, type ReactNode } from 'react'

import { useOpenWhileShown } from '@/components/bench/bench-focus'
import { Sub } from '@/components/sub'
import { Popup } from '@/components/ohmtools/popup'
import { Tex } from '@/components/tex'
import { m } from '@/i18n'
import { DEF, type Constants } from '@/lib/constants'
import { parseRef } from '@/lib/effects'
import { liveEntry } from '@/lib/entry'
import { formatInput, formatNumber, formatWithUnits, parseNumber, plainSub } from '@/lib/format'
import { filledDigits, fillFormula, shownFormula } from '@/lib/formulas'
import { QUANTITIES, pickUnit, shownQuantity, type QuantityKey } from '@/lib/quantities'
import type { Sim } from '@/lib/sims'
import { cn } from '@/lib/utils'

export type BenchValues = {
  sim: Sim
  values: Record<string, number>
  constants: Constants
  material: string
  openConstant: (key: string) => void
  mirrored: boolean
}

export const BenchContext = createContext<BenchValues | null>(null)

export function useBenchValues(): BenchValues {
  const v = useContext(BenchContext)
  if (!v) throw new Error('BenchContext is missing')
  return v
}

export function fmtQ(v: number, q: QuantityKey, digits = 3): string {
  return formatWithUnits(v, QUANTITIES[q].units, digits)
}

/** Page references stand in German in `effects.ts`, `formulas.ts` and `constants.ts` ("S. 115", "Zusatz MOS S. 73") */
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

function boxPlace(input: HTMLElement, box: HTMLElement): { above: boolean; right: number } {
  // The on-screen keyboard lifts the whole page (keepFieldsAboveKeyboard): the window is moved along, or
  // the box would change sides while typing.
  const lift = document.body.getBoundingClientRect().top
  const clip = { left: 0, right: window.innerWidth, top: lift, bottom: lift + window.innerHeight }
  for (let el = input.parentElement; el && el !== document.body; el = el.parentElement) {
    const s = getComputedStyle(el)
    if (s.overflowX === 'visible' && s.overflowY === 'visible') continue
    const r = el.getBoundingClientRect()
    clip.left = Math.max(clip.left, r.left)
    clip.right = Math.min(clip.right, r.right)
    clip.top = Math.max(clip.top, r.top)
    clip.bottom = Math.min(clip.bottom, r.bottom)
  }
  const f = input.getBoundingClientRect()
  const w = box.offsetWidth
  const h = box.offsetHeight
  const lo = clip.left + 8
  const hi = clip.right - 8 - w
  let x = f.right - w
  if (x < lo) x = f.left
  x = Math.max(lo, Math.min(x, hi))
  return { above: f.bottom + 4 + h > clip.bottom && f.top - 4 - h >= clip.top, right: f.right - w - x }
}

export function ValueField({
  value,
  display,
  label,
  min,
  max,
  allowZero = false,
  onChange,
  onCancel,
  toInternal = (v) => v,
  fromInternal = (v) => v,
  unit,
  className,
}: {
  value: number
  display: string
  label: string
  min: number
  max: number
  allowZero?: boolean
  onChange: (v: number) => void
  // For Esc and for going on with something invalid, where more than the value has to go back.
  onCancel?: () => void
  // From the shown unit, e.g. µm, to the one calculated in, cm.
  toInternal?: (v: number) => number
  fromInternal?: (v: number) => number
  unit?: string
  className?: string
}) {
  const [editing, setEditing] = useState(false)
  const [text, setText] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [place, setPlace] = useState({ above: false, right: 0 })
  // With the onCancel of the beginning: a later one would restore what was typed.
  const now = { value, onCancel }
  const [entry] = useState(liveEntry<typeof now>)
  const input = useRef<HTMLInputElement>(null)
  const box = useRef<HTMLSpanElement>(null)
  const button = useRef<HTMLButtonElement>(null)
  const refocus = useRef(false)
  const boxId = useId()
  useEffect(() => {
    if (editing) input.current?.select()
    else if (refocus.current) {
      refocus.current = false
      button.current?.focus()
    }
  }, [editing])
  // Measured at the input, which is wider than the button, and again with an error, which makes the box higher.
  useLayoutEffect(() => {
    if (editing && input.current && box.current) setPlace(boxPlace(input.current, box.current))
  }, [editing, error])
  const fmtShown = (v: number) => formatInput(fromInternal(v))
  const start = () => {
    setText(fmtShown(value))
    setError(null)
    setEditing(true)
  }
  const close = () => {
    entry.end()
    refocus.current = true
    setEditing(false)
  }
  const restore = (before: typeof now) => {
    if (before.onCancel) before.onCancel()
    else onChange(before.value)
  }
  const reject = (why: string) => {
    setError(why)
    entry.typed(now, null, restore)
  }
  const apply = (s: string) => {
    setText(s)
    const shown = parseNumber(s, unit)
    if (!Number.isFinite(shown)) return reject(m.notANumber)
    // 5 µs would be 4.9999999999999996·10⁻⁶ s, and a shadow with 5 µs count as different.
    const v = Number(toInternal(shown).toPrecision(15))
    const roundingSlack = 1e-9 * Math.max(Math.abs(min), Math.abs(max))
    const ok = (allowZero && v === 0) || (v >= min - roundingSlack && v <= max + roundingSlack)
    if (!ok) return reject(m.outOfRange)
    setError(null)
    entry.typed(now, () => onChange(allowZero && v === 0 ? 0 : Math.min(max, Math.max(min, v))), restore)
  }
  const rangeText = () => {
    // Mirrored (pnp, pFET) the ends swap.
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
          // Focused within the tap, or iOS opens the keyboard only at the second one.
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
          onBlur={(e) => entry.left(e.currentTarget, () => setEditing(false))}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              // Or the keypress would reach the button that is focused again and reopen the field.
              e.preventDefault()
              close()
            }
            if (e.key === 'Escape') {
              e.stopPropagation()
              entry.cancel(restore)
              close()
            }
          }}
          className={cn(
            'h-6 w-28 rounded-md border bg-background px-1.5 font-mono text-xs outline-none focus:border-ring focus:ring-3 focus:ring-ring/50',
            error && 'border-destructive',
          )}
        />
        {/* The row of dimensions, where some fields stand, is in mono and does not wrap. */}
        <span ref={box} id={boxId} className={cn('absolute z-30 w-56 rounded-md border bg-popover px-2 py-1.5 text-left font-sans text-xs whitespace-normal shadow-md', place.above ? 'bottom-7' : 'top-7')} style={{ right: place.right }}>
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

export function texNumber(v: number, units?: readonly { label: string; factor: number }[], digits = 3): string {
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
  }
  else {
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

const SUPER = '⁰¹²³⁴⁵⁶⁷⁸⁹⁻'

function texUnit(label: string): string {
  return label
    .replaceAll('µ', '\\mu ')
    .replaceAll('Ω', '\\Omega ')
    .replaceAll('·', '\\cdot ')
    .replaceAll('%', '\\%')
    .replace(/[⁰¹²³⁴⁵⁶⁷⁸⁹⁻]+/g, (run) => `^{${[...run].map((c) => '0123456789-'[SUPER.indexOf(c)]).join('')}}`)
}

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

export function Computed({
  formula,
  quantity,
  value,
  result = value,
  children,
  className,
}: {
  formula: string
  quantity: QuantityKey
  value: number
  // While `value` glides during a process: the values in the formula are those of the state after it.
  result?: number
  children?: ReactNode
  className?: string
}) {
  const ctx = useBenchValues()
  const { open, setOpen, trigger } = useOpenWhileShown()
  // A press on a slider would count as one outside and close the popover. Kept until the next input, as
  // with the mouse only the click after the release closes; a key clears it, or it would hold up Esc too.
  const onSlider = useRef(false)
  useEffect(() => {
    if (!open) return
    const down = (e: PointerEvent) => {
      onSlider.current = e.target instanceof Element && !!e.target.closest('[role="slider"], [data-mark]')
    }
    const key = () => {
      onSlider.current = false
    }
    window.addEventListener('pointerdown', down, true)
    window.addEventListener('keydown', key, true)
    return () => {
      window.removeEventListener('pointerdown', down, true)
      window.removeEventListener('keydown', key, true)
      onSlider.current = false
    }
  }, [open])
  const f = shownFormula(formula, ctx.mirrored)
  const shownQ = shownQuantity(quantity, ctx.mirrored)
  const name = m.quantityNames[shownQ] ?? quantity
  const text = children ?? fmtQ(value, quantity)
  if (!f) return <span className={cn('font-mono', className)}>{text}</span>
  const digits = filledDigits(f, { ...ctx.constants, ...ctx.values }, result)
  const sub = fillFormula(f, (k) => {
    const info = varInfo(k, ctx)
    return info.value === undefined ? null : texNumber(info.value, info.units, digits)
  })
  const tex = f.tex
  return (
    <Popup
      kind="popover"
      open={open}
      onOpenChange={(o) => {
        if (o || !onSlider.current) setOpen(o)
      }}
      title={m.formulaFor(name)}
      titleHidden
      align="start"
      side="top"
      className="compact:w-[min(30rem,calc(100vw-2rem))]"
      trigger={
        <button
          ref={trigger}
          type="button"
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
          <span className="font-mono font-medium">{fmtQ(result, quantity)}</span>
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
                  <span className="min-w-0 flex-1 text-left wrap-anywhere hyphens-auto">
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
                      onClick={() => {
                        // Or the formula would stand in front of the settings and cover them on the phone.
                        setOpen(false)
                        ctx.openConstant(info.constKey as string)
                      }}
                      className="flex w-full items-center gap-2 py-1.5 text-left hover:bg-accent"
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
