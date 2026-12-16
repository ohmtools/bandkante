import { useRef, type KeyboardEvent, type PointerEvent } from 'react'

import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import { cn } from '@/lib/utils'

export type Mark = { pos: number; label: string; onSelect: () => void }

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
  disabled?: boolean
  className?: string
  /** Ende einer Geste (Loslassen, Taste) */
  onCommit?: () => void
  /** Regler mit „ohne“ am Anfang: darunter heißt es „ohne“; ein Pfeilschritt springt darüber */
  offEnd?: number
}) {
  const ref = useRef<HTMLDivElement>(null)
  const dragging = useRef(false)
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
    dragging.current = true
    e.currentTarget.setPointerCapture(e.pointerId)
    onChange(fromEvent(e))
  }
  const move = (e: PointerEvent) => {
    if (dragging.current) onChange(fromEvent(e))
  }
  const up = () => {
    if (!dragging.current) return
    dragging.current = false
    onCommit?.()
  }
  const key = (e: KeyboardEvent) => {
    const big = step * 10
    let next: number | null = null
    switch (e.key) {
      case 'ArrowRight':
      case 'ArrowUp':
        next = pos + step
        break
      case 'ArrowLeft':
      case 'ArrowDown':
        next = pos - step
        break
      case 'PageUp':
        next = pos + big
        break
      case 'PageDown':
        next = pos - big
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
  // bedienbar, und die Pfeiltasten auf einer Marke bewegten den Regler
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
          className={cn('absolute rounded-full bg-muted ring-1 ring-border/70', vertical ? 'inset-y-2 left-1/2 w-1.5 -translate-x-1/2' : 'inset-x-2 top-1/2 h-1.5 -translate-y-1/2')}
        />
        <div
          className={cn('absolute rounded-full bg-foreground', vertical ? 'left-1/2 w-1.5 -translate-x-1/2' : 'top-1/2 h-1.5 -translate-y-1/2')}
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
                aria-label={m.label}
                onPointerDown={(e) => e.stopPropagation()}
                onClick={(e) => {
                  e.stopPropagation()
                  m.onSelect()
                }}
                className={cn('absolute z-10 flex items-center justify-center', vertical ? 'left-0 h-3 w-3 -translate-y-1/2' : 'top-[-6px] h-4 w-3 -translate-x-1/2')}
                style={vertical ? { bottom: pct(m.pos) } : { left: pct(m.pos) }}
              />
            }
          >
            <span aria-hidden className={cn('block rounded-[1px] bg-foreground', vertical ? 'h-0.5 w-[7px]' : 'h-[7px] w-0.5')} />
          </TooltipTrigger>
          <TooltipContent>{m.label}</TooltipContent>
        </Tooltip>
      ))}
    </div>
  )
}
