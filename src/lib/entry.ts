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
