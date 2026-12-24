import type { Step } from '@/lib/ohmtools/steps'

/** Bench of the desktop, of an iPad upright, of a phone sideways (and of a wide window as low) and of a phone upright */
export type BenchLayout = 'wide' | 'compact' | 'sideways' | 'upright'

export function benchLayout(step: Step, short: boolean): BenchLayout {
  if (step === 'narrow') return 'upright'
  return short ? 'sideways' : step
}

/** The same side padding as the header of `AppShell` */
export const GUTTER =
  'pr-[max(1rem,env(safe-area-inset-right))] pl-[max(1rem,env(safe-area-inset-left))] compact:pr-[max(1.5rem,env(safe-area-inset-right))] compact:pl-[max(1.5rem,env(safe-area-inset-left))]'

/** px */
export const PANEL_WIDTHS = {
  measure: { min: 280, max: 560, initial: 330 },
  map: { min: 300, max: 560, initial: 360 },
  guide: { min: 280, max: 480, initial: 340 },
} as const

/** 0: everything; 1: the speed button shows only the ratio; 2: no step buttons either; 3: not at this place */
export type TimeLevel = 0 | 1 | 2 | 3

let trimWidth = 42

/** Measured from the buttons on screen, in px, for levels 0, 1 and 2; `null` while they are nowhere */
export function timeWidths(): [number, number, number] | null {
  const pause = document.querySelector('[data-time-pause]')
  const speed = document.querySelector('[data-time-speed]')
  if (!pause || !speed) return null
  const p = pause.getBoundingClientRect().width
  const trim = speed.querySelectorAll('[data-time-trim]')
  if (trim.length) {
    const gap = parseFloat(getComputedStyle(speed).columnGap || '0')
    trimWidth = Array.from(trim).reduce((w, e) => w + e.getBoundingClientRect().width + gap, 0)
  }
  const s = speed.getBoundingClientRect().width + (trim.length ? 0 : trimWidth)
  const buttonGap = 4
  const full = 3 * (p + buttonGap) + s
  return [full, full - trimWidth, full - trimWidth - 2 * (p + buttonGap)]
}

/**
 * `others`: the buttons on the right plus the divider and gaps of the time controls; `hang`: how far those buttons reach into the padding (-mr-2).
 * 1 px stays free: the shell rounds the widths it adds up, and by its sum the tabs would move to a second row.
 */
export function headerRoom(w: { content: number; brand: number; views: number; gap: number; others: number; hang: number }): number {
  return w.content - w.brand - w.views - w.gap - w.others + w.hang - 1
}

/** `canLeave`: the time controls have another place to go to */
export function pickTimeLevel(widths: readonly number[], room: number, canLeave: boolean): TimeLevel {
  for (let i = 0; i < (canLeave ? 2 : 3); i++) if (widths[i] <= room + 0.5) return i as TimeLevel
  return canLeave ? 3 : 2
}

/** Left edges of boxes in one row, as close to `home` as possible: pushed apart to the right, then back from the right end */
export function spread(home: readonly number[], widths: readonly number[], room: number, gap: number): number[] {
  const x = [...home]
  for (let i = 0; i < x.length; i++) x[i] = Math.max(x[i], i ? x[i - 1] + widths[i - 1] + gap : 0)
  for (let i = x.length - 1; i >= 0; i--) x[i] = Math.min(x[i], (i < x.length - 1 ? x[i + 1] - gap : room) - widths[i])
  return x
}

/** Slider position after dragging the edge of a region by `dx`: at the outer left end the region lies on the right, so the way outwards is to the left */
export function draggedPos(start: number, dx: number, width: number, outerEnd: 'left' | 'right' | null): number {
  return Math.min(1, Math.max(0, start + ((outerEnd === 'left' ? -1 : 1) * dx) / width))
}
