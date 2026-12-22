import { describe, expect, it } from 'vitest'

import { DEFS } from '@/lib/constants'
import { EFFECTS } from '@/lib/effects'
import { FORMULAS } from '@/lib/formulas'
import { PRESETS } from '@/lib/presets'
import { QUANTITIES } from '@/lib/quantities'
import { SIMS } from '@/lib/sims'
import { BIPOLAR_INITIAL, detectBipolar, evaluateBipolar } from '@/lib/sims/bipolar'
import { CRYSTAL_INITIAL, detectCrystal, evaluateCrystal } from '@/lib/sims/crystal'
import { JUNCTION_INITIAL, detectJunction, evaluateJunction } from '@/lib/sims/junction'
import { MOSFET_INITIAL, detectMosfet, evaluateMosfet } from '@/lib/sims/mosfet'
import { DEFAULTS as C } from '@/lib/constants'
import { de, en } from '@/messages'

function keysDeep(o: unknown, prefix = ''): string[] {
  if (typeof o !== 'object' || o === null) return [prefix]
  return Object.entries(o).flatMap(([k, v]) => (typeof v === 'function' ? [`${prefix}.${k}`] : keysDeep(v, `${prefix}.${k}`)))
}

describe('Texts', () => {
  it('en and de have the same keys', () => {
    expect(keysDeep(en).sort()).toEqual(keysDeep(de).sort())
  })

  it('every preset has a name and a description, and there are no others', () => {
    for (const sim of SIMS) {
      const ids = PRESETS[sim].map((p) => p.id).sort()
      for (const t of [de, en]) {
        expect(Object.keys(t.presetList[sim]).sort()).toEqual(ids)
        for (const id of ids) for (const s of t.presetList[sim][id]) expect(s.length, `${sim}.${id}`).toBeGreaterThan(1)
      }
    }
  })

  it('every effect, case and hint has a text', () => {
    const keys = new Set<string>()
    for (const sim of SIMS) for (const e of EFFECTS[sim]) for (const k of [e.key, ...(e.also ?? [])]) keys.add(`${sim}.${k}`)
    const collectDetected = (sim: string, d: { case: string; hints: string[] }) => [d.case, ...d.hints].forEach((k) => keys.add(`${sim}.${k}`))
    for (const U of [-16, -5, -0.5, 0, 0.1, 0.3, 0.6, 0.9]) collectDetected('junction', detectJunction(evaluateJunction({ ...JUNCTION_INITIAL, U }, C, { quick: true }), C))
    for (const T of [50, 100, 300, 600, 800]) collectDetected('crystal', detectCrystal(evaluateCrystal({ ...CRYSTAL_INITIAL, T, U: T > 500 ? 5 : 0 }, C, { quick: true }), C))
    for (const UCE of [-1, 0, 0.1, 5, 10]) collectDetected('bipolar', detectBipolar(evaluateBipolar({ ...BIPOLAR_INITIAL, UCE }, C, { quick: true }), C))
    for (const UGS of [-1, 0.3, 1, 2]) collectDetected('mosfet', detectMosfet(evaluateMosfet({ ...MOSFET_INITIAL, UGS }, C), C))
    for (const k of keys) {
      expect(de.effects[k], k).toBeDefined()
      expect(en.effects[k], k).toBeDefined()
      expect(de.effects[k].text.length, k).toBeGreaterThan(10)
    }
  })

  it('every constant has a name, every group a title', () => {
    for (const d of DEFS) {
      expect(de.constNames[d.base], d.base).toBeTruthy()
      expect(en.constNames[d.base], d.base).toBeTruthy()
      expect(de.groupNames[d.group]).toBeTruthy()
    }
  })

  it('every quantity has a name, every formula names known quantities', () => {
    for (const k of Object.keys(QUANTITIES)) {
      expect(de.quantityNames[k], k).toBeTruthy()
      expect(en.quantityNames[k], k).toBeTruthy()
    }
    for (const f of Object.values(FORMULAS)) {
      for (const v of f.vars) {
        const known = v.key in QUANTITIES || DEFS.some((d) => d.base === v.key || d.key === v.key) || v.key === 'epsox'
        expect(known, `${f.result}: ${v.key}`).toBe(true)
      }
    }
  })

  it('every step of the guide has a text', () => {
    for (const k of Object.keys(de.guideTexts)) expect(en.guideTexts[k], k).toBeDefined()
  })
})

describe('Computed values', () => {
  it('none is in the register of constants', () => {
    const computed = Object.entries(QUANTITIES).filter(([, q]) => q.kind === 'computed').map(([k]) => k)
    for (const k of computed) expect(DEFS.some((d) => d.key === k), k).toBe(false)
  })
})
