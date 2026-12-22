import { useRef, type KeyboardEvent, type PointerEvent } from 'react'

import { Sub } from '@/components/sub'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import { plainSub } from '@/lib/format'
import { toast } from '@/lib/ohmtools/toast'
import { stepFrom } from '@/lib/tempo'
import { cn } from '@/lib/utils'

// `label` says what the button does, `name` only what begins there, for the toast.
export type Mark = { pos: number; name: string; label: string; onSelect: () => void }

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
  stepped = false,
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
  // From a value between the steps a key leads to the neighbouring step.
  stepped?: boolean
  disabled?: boolean
  className?: string
  onCommit?: () => void
  noneBelow?: number
}) {
  const ref = useRef<HTMLDivElement>(null)
  // The pointer that drags: a second finger or the palm on the track does not count.
  const dragging = useRef<number | null>(null)
  // A finger opens no tooltip, so the name of a mark comes as a toast. Noted when it touches down, as
  // older Safaris do not name the pointer of a click.
  const touched = useRef(false)
  const fromEvent = (e: PointerEvent) => {
    const el = ref.current
    if (!el) return pos
    const r = el.getBoundingClientRect()
    const p = vertical ? 1 - (e.clientY - r.top - HALF_THUMB) / (r.height - 2 * HALF_THUMB) : (e.clientX - r.left - HALF_THUMB) / (r.width - 2 * HALF_THUMB)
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
    // Alt+arrow is the guide's step, Ctrl and Cmd+arrow belong to the browser.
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
  // Horizontal ones lie between value field and thumb, and for a finger reach further only sideways.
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
            // The ring is a shadow, and forced colours take shadows away.
            'forced-colors:group-focus-visible/track:outline-2 forced-colors:group-focus-visible/track:outline-offset-2',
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
                // Part of the slider: an open formula stays open (Computed).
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
                    // In the other half of the screen: at the bottom right it would cover U_CE and U_DS.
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
          {/* While appearing it slides over the mark and would take a quick click. */}
          <TooltipContent className="pointer-events-none"><Sub text={m.label} /></TooltipContent>
        </Tooltip>
      ))}
    </div>
  )
}
