/**
 * Invalid input restores the starting value at once instead of on leaving the field: a press on the slider already
 * drags when the field loses focus, and a field that vanishes with its panel or simulation could no longer restore it.
 */
export function liveEntry() {
  let applied = false
  const cancel = (restore: () => void) => {
    if (!applied) return
    applied = false
    restore()
  }
  return {
    begin: () => {
      applied = false
    },
    /** `apply`: null if the input is unreadable or out of range */
    typed: (apply: (() => void) | null, restore: () => void) => {
      if (!apply) return cancel(restore)
      applied = true
      apply()
    },
    cancel,
  }
}
