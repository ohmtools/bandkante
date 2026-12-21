export const LG_QUERY = '(width >= 64rem)'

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

/** `canLeave`: the time controls have another place to go to */
export function pickTimeLevel(widths: readonly number[], room: number, canLeave: boolean): TimeLevel {
  for (let i = 0; i < (canLeave ? 2 : 3); i++) if (widths[i] <= room + 0.5) return i as TimeLevel
  return canLeave ? 3 : 2
}
