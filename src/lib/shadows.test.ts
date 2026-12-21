import { describe, expect, it } from 'vitest'

import { DEFAULTS, withChanges } from '@/lib/constants'
import { addShadow, differingParams, findShadow, isShadow, MAX_SHADOWS, nextColor, readShadows, SHADOW_COLORS, type Shadow } from '@/lib/shadows'
import { evaluateJunction, JUNCTION_INITIAL } from '@/lib/sims/junction'

const J = JUNCTION_INITIAL as Record<string, unknown>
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

  it('ein Rundungsrest ist kein Unterschied, eine sichtbare Änderung schon', () => {
    const p = { NA: 4.5e14, dox: 2.6e-7, tau0: 1e-8, U: 0.65, UBS: 0 }
    const a = addShadow([], p, DEFAULTS, 'a')
    const dust = { NA: 450000000000000.25, dox: 2.6000000000000005e-7, tau0: 1.0000000000000002e-8, U: 0.6500000000000001, UBS: 1.1e-16 }
    expect(addShadow(a.list, dust, DEFAULTS, 'b').reason).toBe('duplicate')
    expect(differingParams(a.added as Shadow, dust)).toEqual([])
    const near = { NA: 4.50001e14, dox: 2.60001e-7, tau0: 1.00001e-8, U: 0.65001, UBS: 1e-9 }
    expect(differingParams(a.added as Shadow, near)).toEqual(Object.keys(p))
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

  it('liest gespeicherte Schatten geprüft: Unbrauchbares fällt auf den Ausgangszustand, das Bild rechnet', () => {
    const raw = (params: unknown, constants: object = {}, id = 'a') => ({ id, params, constants, color: 'grey' })
    const stored = [raw({ material: 'InP', U: 0.4 }), raw({ NA: null, ND: -5, T: 0, metal: 'x', foo: 1, U: 0.3 }, { foo: 3 }, 'b'), raw([], {}, 'c')]
    const list = readShadows('junction', stored, J)
    expect(list.map((s) => s.params)).toEqual([{ ...J, U: 0.4 }, { ...J, U: 0.3 }, J])
    expect(list[1].constants).toEqual({})
    for (const s of list) expect(evaluateJunction(s.params as typeof JUNCTION_INITIAL, withChanges(s.constants)).j.total).toBeTypeOf('number')
    for (const x of [undefined, null, 'x', {}, [null, 3]]) expect(readShadows('junction', x, J)).toEqual([])
    // nie zwei mit denselben Einstellungen, auch nicht nach dem Prüfen
    expect(readShadows('junction', [raw({ NA: -1 }), raw({ NA: -2 }, {}, 'b')], J)).toHaveLength(1)
  })

  it('liest gültige Schatten unverändert, mit den Bereichen ihrer eigenen Konstanten', () => {
    const c = withChanges({ Wg_GaAs: 1.5 })
    const list = addShadow([], { ...J, material: 'GaAs', ND: 1e16, U: 1.55 }, c, 'a').list
    expect(readShadows('junction', JSON.parse(JSON.stringify(list)), J)).toEqual(list)
  })
})
