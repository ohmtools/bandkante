import { describe, expect, it } from 'vitest'

import { liveEntry } from '@/lib/entry'
import { parseNumber } from '@/lib/format'

/** A field from 0 to `max`; `keys` gives the value that applies after each character typed */
function field(start: number, max: number) {
  const f = { value: start, sets: 0 }
  const entry = liveEntry()
  const original = f.value
  entry.begin()
  const restore = () => {
    f.value = original
    f.sets++
  }
  const type = (text: string) => {
    const v = parseNumber(text)
    entry.typed(
      Number.isFinite(v) && v >= 0 && v <= max
        ? () => {
            f.value = v
            f.sets++
          }
        : null,
      restore,
    )
    return f.value
  }
  return { f, entry, restore, keys: (text: string) => [...text].map((_, i) => type(text.slice(0, i + 1))), type }
}

describe('typing into a value field', () => {
  it('valid input applies with every character', () => {
    expect(field(2, 5).keys('1,5')).toEqual([1, 1, 1.5])
  })

  it('invalid input leaves no valid beginning behind, such as the 3 of 30', () => {
    expect(field(2, 5).keys('30')).toEqual([3, 2])
    expect(field(300, 450).keys('4500')).toEqual([4, 45, 450, 300])
    expect(field(0.5, 5).keys('0,4x').at(-1)).toBe(0.5)
    const f = field(2, 5)
    f.keys('3')
    expect(f.type('')).toBe(2)
  })

  it('the input applies again once it is valid again', () => {
    const f = field(2, 5)
    f.keys('30')
    expect(f.type('3')).toBe(3)
    // through "30" and "300" (too large) to "300m"
    expect(field(2, 5).keys('300m')).toEqual([3, 2, 2, 0.3])
  })

  it('restores only what applied, and only once: then the value belongs to the slider again', () => {
    const f = field(2, 5)
    f.keys('300')
    expect(f.f.sets).toBe(2)
    // a press on the slider while the input is still invalid
    f.f.value = 4
    f.type('3000')
    f.entry.cancel(f.restore)
    expect(f.f.value).toBe(4)
  })

  it('Esc restores the value from before typing', () => {
    const f = field(2, 5)
    f.keys('3')
    f.entry.cancel(f.restore)
    expect(f.f.value).toBe(2)
  })
})
