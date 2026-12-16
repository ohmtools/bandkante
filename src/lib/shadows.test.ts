import { describe, expect, it } from 'vitest'

import { DEFAULTS, withChanges } from '@/lib/constants'
import { addShadow, differingParams, findShadow, isShadow, MAX_SHADOWS, nextColor, SHADOW_COLORS, type Shadow } from '@/lib/shadows'

const P = { material: 'Si', NA: 1e18, ND: 4.5e14, U: 0 }

describe('Schatten', () => {
  it('legt keinen zweiten mit denselben Einstellungen an, auch bei anderer Reihenfolge der Schlüssel', () => {
    const a = addShadow([], P, DEFAULTS, 'a')
    expect(a.added).not.toBeNull()
    const b = addShadow(a.list, { U: 0, ND: 4.5e14, NA: 1e18, material: 'Si' }, DEFAULTS, 'b')
    expect(b.reason).toBe('duplicate')
    expect(b.list).toHaveLength(1)
  })

  it('andere Konstanten sind andere Einstellungen', () => {
    const a = addShadow([], P, DEFAULTS, 'a')
    const k = Object.keys(DEFAULTS)[0]
    const b = addShadow(a.list, P, withChanges({ [k]: DEFAULTS[k] * 1.1 }), 'b')
    expect(b.added).not.toBeNull()
    expect(findShadow(b.list, P, DEFAULTS)?.id).toBe('a')
  })

  it('höchstens MAX_SHADOWS, jede Farbe zuerst einmal', () => {
    let list: Shadow[] = []
    for (let i = 0; i < MAX_SHADOWS + 2; i++) list = addShadow(list, { ...P, U: i / 10 }, DEFAULTS, `s${i}`).list
    expect(list).toHaveLength(MAX_SHADOWS)
    expect(new Set(list.map((s) => s.color)).size).toBe(MAX_SHADOWS)
    expect(addShadow(list, { ...P, U: 9 }, DEFAULTS, 'x').reason).toBe('full')
    expect(SHADOW_COLORS.length).toBeGreaterThanOrEqual(MAX_SHADOWS)
  })

  it('nach dem Löschen bekommt der nächste die freie Farbe', () => {
    let list: Shadow[] = []
    for (let i = 0; i < 3; i++) list = addShadow(list, { ...P, U: i / 10 }, DEFAULTS, `s${i}`).list
    const freed = list[1].color
    expect(nextColor(list.filter((s) => s.id !== 's1'))).toBe(freed)
  })

  it('nennt die Parameter, die sich unterscheiden', () => {
    const s = addShadow([], P, DEFAULTS, 'a').added as Shadow
    expect(differingParams(s, { ...P, U: 0.6 })).toEqual(['U'])
    expect(differingParams(s, P)).toEqual([])
  })

  it('erkennt gespeicherte Schatten und verwirft kaputte', () => {
    const s = addShadow([], P, DEFAULTS, 'a').added
    expect(isShadow(JSON.parse(JSON.stringify(s)))).toBe(true)
    expect(isShadow({ id: 'x', params: {}, constants: {}, color: 'pink' })).toBe(false)
    expect(isShadow(null)).toBe(false)
  })
})
