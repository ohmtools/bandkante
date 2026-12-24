import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { holding } from '@/lib/holding'

beforeEach(() => void vi.useFakeTimers())
afterEach(() => void vi.useRealTimers())

describe('a held button', () => {
  it('acts at once and repeats after a pause, so a tap is one step', () => {
    const action = vi.fn()
    const { start, stop } = holding()
    start(action)
    vi.advanceTimersByTime(400)
    expect(action).toHaveBeenCalledTimes(1)
    vi.advanceTimersByTime(20 + 3 * 90)
    expect(action).toHaveBeenCalledTimes(5)
    stop()
    vi.advanceTimersByTime(1000)
    expect(action).toHaveBeenCalledTimes(5)
  })

  it('a second press takes the place of the first, or both would go on', () => {
    const [first, second] = [vi.fn(), vi.fn()]
    const { start } = holding()
    start(first)
    start(second)
    vi.advanceTimersByTime(1000)
    expect(first).toHaveBeenCalledTimes(1)
    expect(second.mock.calls.length).toBeGreaterThan(5)
  })
})
