import { useLayoutEffect, useRef, type KeyboardEvent } from 'react'

import { keyPos } from '@/lib/tempo'

/** The keys of every slider of the bench (`keyPos`). It remembers the last position not set by a key, unless `onlySteps`. */
export function useSliderKeys({ pos, step, noneBelow, onlySteps = false, onKey }: { pos: number; step: number; noneBelow?: number; onlySteps?: boolean; onKey: (pos: number) => void }) {
  const home = useRef(pos)
  const shown = useRef(pos)
  const byKey = useRef(false)
  useLayoutEffect(() => {
    if (pos !== shown.current && !byKey.current) home.current = pos
    shown.current = pos
    byKey.current = false
  })
  return (e: KeyboardEvent) => {
    // Alt+arrow is the guide's step, Ctrl and Cmd+arrow belong to the browser.
    if (e.altKey || e.ctrlKey || e.metaKey) return
    const next = keyPos(e.key, pos, step, noneBelow, onlySteps ? pos : home.current)
    if (next === null) return
    e.preventDefault()
    byKey.current = true
    onKey(next)
  }
}
