import { parseNumber } from '@/lib/format'

/** `toInternal`: from the unit of the field to the one calculated in, like `min` and `max` */
type Range = { min: number; max: number; allowZero?: boolean; unit?: string; toInternal?: (v: number) => number }

/** The value typed, or why it is not taken */
export function readEntry(text: string, { min, max, allowZero = false, unit, toInternal = (v) => v }: Range): number | 'notANumber' | 'outOfRange' {
  const shown = parseNumber(text, unit)
  if (!Number.isFinite(shown)) return 'notANumber'
  // 5 µs would be 4.9999999999999996·10⁻⁶ s, and a shadow with 5 µs count as different.
  const v = Number(toInternal(shown).toPrecision(15))
  if (allowZero && v === 0) return 0
  const roundingSlack = 1e-9 * Math.max(Math.abs(min), Math.abs(max))
  if (v < min - roundingSlack || v > max + roundingSlack) return 'outOfRange'
  return Math.min(max, Math.max(min, v))
}

/**
 * Invalid input restores the starting value at once instead of on leaving the field: a press on the slider already
 * drags when the field loses focus, and a field that vanishes with its panel or simulation could no longer restore it.
 */
export function liveEntry<T>() {
  let start: { value: T } | null = null
  const end = () => {
    start = null
  }
  const cancel = (restore: (before: T) => void) => {
    const applied = start
    end()
    if (applied) restore(applied.value)
  }
  return {
    /** `apply`: null if the input is unreadable or out of range */
    typed: (current: T, apply: (() => void) | null, restore: (before: T) => void) => {
      if (!apply) return cancel(restore)
      start ??= { value: current }
      apply()
    },
    cancel,
    end,
    /** On blur. `Kept` and Base UI take the focus too as the device turns, and give it back within two frames. */
    left: (field: Element, close: () => void) => {
      const leave = () => {
        end()
        close()
      }
      // The window lost the focus, not the field: another tab may change the value meanwhile.
      if (document.activeElement === field) return leave()
      requestAnimationFrame(() =>
        requestAnimationFrame(() => {
          if (document.activeElement !== field) leave()
        }),
      )
    },
  }
}
