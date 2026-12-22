import { afterEach, describe, expect, it, vi } from 'vitest'

import { lastOnly } from '@/lib/last-only'

afterEach(() => vi.useRealTimers())

describe('Notice at a limit', () => {
  it('shows once after a pile of key repeats: over 50 toasts in a row make React throw, and the picture stands still', () => {
    vi.useFakeTimers()
    const notify = lastOnly()
    const shown: number[] = []
    for (let i = 0; i < 90; i++) notify(() => shown.push(i))
    vi.runAllTimers()
    expect(shown).toEqual([89])
    notify(() => shown.push(90))
    vi.runAllTimers()
    expect(shown).toEqual([89, 90])
  })
})
