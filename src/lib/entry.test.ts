import { describe, expect, it } from 'vitest'

import { liveEntry } from '@/lib/entry'
import { parseNumber } from '@/lib/format'

/** Ein Feld von 0 bis `max`, in das Zeichen für Zeichen getippt wird: der geltende Wert nach jedem Zeichen */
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

describe('Tippen in ein Wertfeld', () => {
  it('Gültiges gilt mit jedem Zeichen', () => {
    expect(field(2, 5).keys('1,5')).toEqual([1, 1, 1.5])
  })

  it('von einer ungültigen Eingabe bleibt kein gültiger Anfang stehen', () => {
    expect(field(2, 5).keys('30')).toEqual([3, 2])
    expect(field(300, 450).keys('4500')).toEqual([4, 45, 450, 300])
    expect(field(0.5, 5).keys('0,4x').at(-1)).toBe(0.5)
    const f = field(2, 5)
    f.keys('3')
    expect(f.type('')).toBe(2)
  })

  it('zurück zum Gültigen gilt die Eingabe wieder', () => {
    const f = field(2, 5)
    f.keys('30')
    expect(f.type('3')).toBe(3)
    // über „30“ und „300“ (zu groß) bis „300m“
    expect(field(2, 5).keys('300m')).toEqual([3, 2, 2, 0.3])
  })

  it('zurückgestellt wird nur, was galt, und nur einmal: danach gehört der Wert wieder dem Regler', () => {
    const f = field(2, 5)
    f.keys('300')
    expect(f.f.sets).toBe(2)
    // ein Druck auf den Regler, während die Eingabe noch falsch dasteht
    f.f.value = 4
    f.type('3000')
    f.entry.cancel(f.restore)
    expect(f.f.value).toBe(4)
  })

  it('Esc stellt Getipptes zurück', () => {
    const f = field(2, 5)
    f.keys('3')
    f.entry.cancel(f.restore)
    expect(f.f.value).toBe(2)
  })
})
