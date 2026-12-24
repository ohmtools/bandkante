type Pointed = { currentTarget: Pick<Element, 'hasPointerCapture'> }

/**
 * Whether the pointer still drags the element. One that a turn moves to another place in the page loses it, and
 * only the document hears of that.
 */
export const holds = (e: Pointed, pointer: number | null) => pointer !== null && e.currentTarget.hasPointerCapture(pointer)
