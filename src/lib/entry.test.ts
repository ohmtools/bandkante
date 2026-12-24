import { afterEach, describe, expect, it, vi } from 'vitest'

import { liveEntry, readEntry } from '@/lib/entry'
import { parseNumber } from '@/lib/format'

/** A field from 0 to `max`; `keys` gives the value that applies after each character typed */
function field(start: number, max: number) {
  const f = { value: start, sets: 0 }
  const entry = liveEntry<number>()
  const set = (v: number) => {
    f.value = v
    f.sets++
  }
  const type = (text: string) => {
    const v = parseNumber(text)
    entry.typed(f.value, Number.isFinite(v) && v >= 0 && v <= max ? () => set(v) : null, set)
    return f.value
  }
  return { f, entry, restore: set, keys: (text: string) => [...text].map((_, i) => type(text.slice(0, i + 1))), type }
}

describe('reading a value field', () => {
  const volts = { min: -16, max: 1, unit: 'V' }

  it('says why something is not taken', () => {
    expect(readEntry('much', volts)).toBe('notANumber')
    expect(readEntry('3', volts)).toBe('outOfRange')
    expect(readEntry('300m', volts)).toBe(0.3)
  })

  it('calculates in the unit of the model, without the error of the conversion', () => {
    const micro = { min: 1e-9, max: 1e-4, unit: 'µs', toInternal: (v: number) => v * 1e-6 }
    expect(readEntry('5', micro)).toBe(5e-6)
  })

  it('an end typed as it is shown counts as that end, although it is rounded', () => {
    expect(readEntry('1,0000000001', volts)).toBe(1)
    expect(readEntry('1,001', volts)).toBe('outOfRange')
  })

  it('0 stands for none, also below the smallest value, but only where there is a none', () => {
    const doping = { min: 1e13, max: 1e19 }
    expect(readEntry('0', { ...doping, allowZero: true })).toBe(0)
    expect(readEntry('5', { ...doping, allowZero: true })).toBe('outOfRange')
    expect(readEntry('0', doping)).toBe('outOfRange')
  })
})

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

  it('a value set from elsewhere before typing (another tab, the reset button) is the one that comes back', () => {
    const f = field(2, 5)
    f.f.value = 1
    expect(f.keys('30')).toEqual([3, 1])
    f.keys('4')
    f.entry.end()
    f.f.value = 0.5
    expect(f.keys('30')).toEqual([3, 0.5])
  })
})

describe('leaving a value field', () => {
  afterEach(() => vi.unstubAllGlobals())

  function typedInto() {
    const f = field(2, 5)
    f.keys('3')
    const element = {} as Element
    const close = vi.fn()
    const frames: (() => void)[] = []
    vi.stubGlobal('requestAnimationFrame', (then: () => void) => frames.push(then))
    return {
      ...f,
      close,
      focus: (inField: boolean) => vi.stubGlobal('document', { activeElement: inField ? element : null }),
      blur: () => f.entry.left(element, close),
      frame: () => frames.splice(0).forEach((then) => then()),
    }
  }

  it('a turn, which takes the focus and gives it back within two frames, leaves the field and its entry open', () => {
    const f = typedInto()
    f.focus(false)
    f.blur()
    f.frame()
    f.focus(true)
    f.frame()
    expect(f.close).not.toHaveBeenCalled()
    expect(f.type('3x')).toBe(2)
  })

  it('closes a field that does not get the focus back, also one that is only hidden: what was typed stays', () => {
    const f = typedInto()
    f.focus(false)
    f.blur()
    f.frame()
    f.frame()
    expect(f.close).toHaveBeenCalledOnce()
    expect(f.keys('40')).toEqual([4, 3])
  })

  it('closes at once with the window, or it would hide what another tab changes meanwhile', () => {
    const f = typedInto()
    f.focus(true)
    f.blur()
    expect(f.close).toHaveBeenCalledOnce()
    expect(f.keys('40')).toEqual([4, 3])
  })
})
