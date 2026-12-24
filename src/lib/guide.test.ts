import { describe, expect, it } from 'vitest'

import { DEFAULTS as C } from '@/lib/constants'
import { EFFECTS } from '@/lib/effects'
import { betweenParams, guidePlan } from '@/lib/guide'
import { SIMS } from '@/lib/sims'
import { m } from '@/i18n'
import { INITIALS, UIS } from '@/sims'

describe('the steps of the guide', () => {
  it('show every effect once, in the order of the notes', () => {
    for (const sim of SIMS) expect(guidePlan(sim).flatMap((s) => (s.effect ? [s.effect.id] : [])), sim).toEqual(EFFECTS[sim].map((e) => e.id))
  })

  it('a step of the guide\'s own stands before its effect, the others open the guide', () => {
    const keys = guidePlan('crystal').map((s) => s.effect?.id ?? s.key)
    expect(keys.slice(0, 4)).toEqual(['bandsForm', 'classes', 'bond', 'dopants'])
    expect(keys[keys.indexOf('K2.1') - 1]).toBe('diffusionBox')
  })

  it('each has a text, and a lens and a chart that exist', () => {
    for (const sim of SIMS)
      for (const { key, effect, lens, chart } of guidePlan(sim)) {
        expect((effect ? m.effects : m.guideTexts)[`${sim}.${key}`]?.text, `${sim}.${key}`).toBeTruthy()
        if (lens) expect(UIS[sim].lenses).toContain(lens)
        if (chart) expect(UIS[sim].charts).toContain(chart)
      }
  })
})

describe('the way to a step', () => {
  const from = { ...INITIALS.junction, U: 0, NA: 1e18 }
  const between = (to: object, k: number) => betweenParams('junction', from, { ...from, ...to }, k, C)

  it('ends exactly at its settings, without a rounding through the slider', () => {
    const to = { U: 0.35, NA: 3e17, material: 'GaAs', metal: true, lamp: 0.2 }
    expect(between(to, 1)).toEqual({ ...from, ...to })
  })

  it('moves a slider evenly: a doping by its logarithm', () => {
    expect(between({ NA: 1e16 }, 0.5).NA).toBeCloseTo(1e17, -10)
  })

  it('switches a choice halfway', () => {
    expect([between({ metal: true }, 0.4).metal, between({ metal: true }, 0.6).metal]).toEqual([false, true])
  })

  it('to another material the voltage itself moves evenly, or it would jump with the scale of its slider', () => {
    expect(between({ material: 'GaN', U: 2 }, 0.25).U).toBe(0.5)
    expect(between({ U: 0.8 }, 0.5).U).not.toBe(0.4)
  })
})
