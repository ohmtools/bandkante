import { useRef, type KeyboardEvent, type PointerEvent } from 'react'

import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import { cn } from '@/lib/utils'

export type Mark = { pos: number; label: string; onSelect: () => void }

const HALF_THUMB = 8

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
  noneBelow,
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
  onCommit?: () => void
  noneBelow?: number
}) {
  const ref = useRef<HTMLDivElement>(null)
  const dragging = useRef(false)
  const fromEvent = (e: PointerEvent) => {
    const el = ref.current
    if (!el) return pos
    const r = el.getBoundingClientRect()
    const p = vertical ? 1 - (e.clientY - r.top - HALF_THUMB) / (r.height - 2 * HALF_THUMB) : (e.clientX - r.left - HALF_THUMB) / (r.width - 2 * HALF_THUMB)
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
    if (noneBelow !== undefined && e.key !== 'Home' && e.key !== 'End') {
      if (next > pos && pos < noneBelow) next = Math.max(next, noneBelow)
      else if (next < pos && next < noneBelow) next = 0
    }
    onChange(Math.min(1, Math.max(0, next)))
    onCommit?.()
  }
  const a = Math.min(zero, pos)
  const b = Math.max(zero, pos)
  const pct = (p: number) => `calc(${HALF_THUMB}px + (100% - ${2 * HALF_THUMB}px) * ${p})`
  // Marks beside the slider, not in it: a button nested in role="slider" would also move it by arrow key.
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
