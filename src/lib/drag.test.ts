import { describe, expect, it } from 'vitest'

import { holds } from '@/lib/drag'

const event = (captured: number[]) => ({ currentTarget: { hasPointerCapture: (id: number) => captured.includes(id) } })

describe('the pointer that drags', () => {
  it('holds the element only while that has captured it: a turn that moves the element ends the drag', () => {
    expect(holds(event([7]), 7)).toBe(true)
    expect(holds(event([]), 7)).toBe(false)
  })

  it('no pointer holds anything, a second finger neither', () => {
    expect(holds(event([7]), null)).toBe(false)
    expect(holds(event([7]), 8)).toBe(false)
  })
})
