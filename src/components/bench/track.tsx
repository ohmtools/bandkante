import { useRef, type KeyboardEvent, type PointerEvent } from 'react'

import { Sub } from '@/components/sub'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import { plainSub } from '@/lib/format'
import { toast } from '@/lib/ohmtools/toast'
import { stepFrom } from '@/lib/tempo'
import { cn } from '@/lib/utils'

/** `label` sagt, was der Knopf tut („…: Regler dorthin setzen“), `name` nur, was dort beginnt */
export type Mark = { pos: number; name: string; label: string; onSelect: () => void }

/**
 * Bahn eines Reglers (Abschnitt 5): von links bis zum Daumen gefüllt, bei Spannungen von der 0 in der
 * Mitte bis zum Daumen. Marken über der Bahn zeigen, wo ein Effekt beginnt. Pfeiltasten, Bild auf/ab,
 * Pos1 und Ende; Ziehen mit Maus, Stift und Finger.
 */
export function Track({
  pos,
  onChange,
  zero = 0,
  marks = [],
  vertical = false,
  label,
  valueText,
  step = 0.01,
  stepped = false,
  disabled = false,
  className,
  onCommit,
  offEnd,
}: {
  pos: number
  onChange: (pos: number) => void
  zero?: number
  marks?: Mark[]
  vertical?: boolean
  label: string
  valueText: string
  step?: number
  /** Bahn mit Stufen: von einem Wert dazwischen führt eine Taste zur Nachbarstufe */
  stepped?: boolean
  disabled?: boolean
  className?: string
  /** Ende einer Geste (Loslassen, Taste) */
  onCommit?: () => void
  /** Regler mit „ohne“ am Anfang: darunter heißt es „ohne“; ein Pfeilschritt springt darüber */
  offEnd?: number
}) {
  const ref = useRef<HTMLDivElement>(null)
  // Der Zeiger, der zieht: ein zweiter Finger oder der Handballen auf der Bahn redet nicht mit
  const dragging = useRef<number | null>(null)
  // Ein Finger öffnet keinen Tooltip: der Name einer Marke kommt dann als Meldung. Gemerkt beim
  // Aufsetzen, weil ältere Safaris den Zeiger beim Klick nicht nennen
  const touched = useRef(false)
  const fromEvent = (e: PointerEvent) => {
    const el = ref.current
    if (!el) return pos
    const r = el.getBoundingClientRect()
    // 8 px Rand für den halben Daumen
    const p = vertical ? 1 - (e.clientY - r.top - 8) / (r.height - 16) : (e.clientX - r.left - 8) / (r.width - 16)
    return Math.min(1, Math.max(0, p))
  }
  const down = (e: PointerEvent) => {
    if (disabled || (e.pointerType === 'mouse' && e.button !== 0)) return
    if (dragging.current !== null) return
    dragging.current = e.pointerId
    e.currentTarget.setPointerCapture(e.pointerId)
    onChange(fromEvent(e))
  }
  const move = (e: PointerEvent) => {
    if (dragging.current === e.pointerId) onChange(fromEvent(e))
  }
  const up = (e: PointerEvent) => {
    if (dragging.current !== e.pointerId) return
    dragging.current = null
    onCommit?.()
  }
  const key = (e: KeyboardEvent) => {
    // Alt+Pfeil ist der Schritt der Anleitung, mit Strg oder ⌘ gehören die Tasten dem Browser
    if (e.altKey || e.ctrlKey || e.metaKey) return
    const by = (n: number) => (stepped ? stepFrom(pos, step, n) : pos + n * step)
    let next: number | null = null
    switch (e.key) {
      case 'ArrowRight':
      case 'ArrowUp':
        next = by(1)
        break
      case 'ArrowLeft':
      case 'ArrowDown':
        next = by(-1)
        break
      case 'PageUp':
        next = by(10)
        break
      case 'PageDown':
        next = by(-10)
        break
      case 'Home':
        next = 0
        break
      case 'End':
        next = 1
        break
    }
    if (next === null) return
    e.preventDefault()
    if (offEnd !== undefined && e.key !== 'Home' && e.key !== 'End') {
      if (next > pos && pos < offEnd) next = Math.max(next, offEnd)
      else if (next < pos && next < offEnd) next = 0
    }
    onChange(Math.min(1, Math.max(0, next)))
    onCommit?.()
  }
  const a = Math.min(zero, pos)
  const b = Math.max(zero, pos)
  const pct = (p: number) => `calc(8px + (100% - 16px) * ${p})`
  // Die Marken liegen neben dem Regler, nicht darin: Knöpfe in einem role="slider" sind verschachtelt
  // bedienbar, und die Pfeiltasten auf einer Marke bewegten den Regler. Waagrecht liegen sie zwischen
  // Wertfeld und Daumen, ohne einem die Fläche zu nehmen; mit dem Finger reichen sie nur weiter zur Seite
  return (
    <div className={cn('relative', vertical ? 'h-full w-7' : 'h-7 w-full', disabled && 'pointer-events-none opacity-50', className)}>
      <div
        ref={ref}
        role="slider"
        tabIndex={disabled ? -1 : 0}
        aria-label={label}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={Math.round(pos * 100)}
        aria-valuetext={valueText}
        aria-orientation={vertical ? 'vertical' : 'horizontal'}
        aria-disabled={disabled || undefined}
        onPointerDown={down}
        onPointerMove={move}
        onPointerUp={up}
        onPointerCancel={up}
        onLostPointerCapture={up}
        onKeyDown={key}
        className={cn('group/track absolute inset-0 touch-none select-none outline-none', vertical ? 'cursor-ns-resize' : 'cursor-ew-resize')}
      >
        <div
          className={cn('absolute rounded-full bg-muted ring-1 ring-border/70 forced-colors:border', vertical ? 'inset-y-2 left-1/2 w-1.5 -translate-x-1/2' : 'inset-x-2 top-1/2 h-1.5 -translate-y-1/2')}
        />
        <div
          className={cn('absolute rounded-full bg-foreground forced-colors:bg-[CanvasText]', vertical ? 'left-1/2 w-1.5 -translate-x-1/2' : 'top-1/2 h-1.5 -translate-y-1/2')}
          style={vertical ? { bottom: pct(a), top: `calc(100% - ${pct(b)})` } : { left: pct(a), right: `calc(100% - ${pct(b)})` }}
        />
        <div
          aria-hidden
          className={cn(
            'absolute size-4 rounded-full border border-foreground bg-white shadow-sm transition-shadow group-focus-visible/track:ring-3 group-focus-visible/track:ring-ring/50',
            vertical ? 'left-1/2 -translate-x-1/2 translate-y-1/2' : 'top-1/2 -translate-x-1/2 -translate-y-1/2',
          )}
          style={vertical ? { bottom: pct(pos) } : { left: pct(pos) }}
        />
      </div>
      {marks.map((m, i) => (
        <Tooltip key={i}>
          <TooltipTrigger
            render={
              <button
                type="button"
                // gehört zum Regler: eine offene Formel bleibt offen (Computed)
                data-mark
                aria-label={plainSub(m.label)}
                onPointerDown={(e) => {
                  e.stopPropagation()
                  touched.current = e.pointerType === 'touch'
                }}
                onClick={(e) => {
                  e.stopPropagation()
                  m.onSelect()
                  if (touched.current) {
                    // in der anderen Hälfte des Bildschirms: unten rechts verdeckte sie U_CE und U_DS
                    const r = e.currentTarget.getBoundingClientRect()
                    const low = r.top + r.bottom > window.innerHeight
                    toast(<Sub text={m.name} />, { id: 'mark', position: low ? 'top-center' : 'bottom-center', style: { marginTop: 'env(safe-area-inset-top)' } })
                  }
                  touched.current = false
                }}
                className={cn(
                  'absolute z-10 flex items-center justify-center pointer-coarse:after:absolute',
                  vertical ? 'left-0 h-3 w-3 translate-y-1/2 pointer-coarse:after:-inset-y-2 pointer-coarse:after:right-0 pointer-coarse:after:-left-2' : 'top-0 h-[7px] w-3 -translate-x-1/2 pointer-coarse:after:-inset-x-2 pointer-coarse:after:inset-y-0',
                )}
                style={vertical ? { bottom: pct(m.pos) } : { left: pct(m.pos) }}
              />
            }
          >
            <span aria-hidden className={cn('block rounded-[1px] bg-foreground forced-colors:bg-[CanvasText]', vertical ? 'h-0.5 w-[7px]' : 'h-[7px] w-0.5')} />
          </TooltipTrigger>
          {/* er schiebt sich beim Erscheinen kurz über die Marke: ein schneller Klick ginge an ihn */}
          <TooltipContent className="pointer-events-none"><Sub text={m.label} /></TooltipContent>
        </Tooltip>
      ))}
    </div>
  )
}
