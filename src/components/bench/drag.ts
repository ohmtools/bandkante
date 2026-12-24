import type { PointerEvent } from 'react'

/**
 * Whether the pointer still drags the element. One that a turn moves to another place in the page loses it, and
 * only the document hears of that.
 */
export const holds = (e: PointerEvent, pointer: number | null) => pointer !== null && e.currentTarget.hasPointerCapture(pointer)
