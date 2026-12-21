import { describe, expect, it } from 'vitest'

import { DEFAULTS as C } from '@/lib/constants'
import { MODELS } from '@/lib/models'
import { PARAMS } from '@/lib/params'
import { PRESETS, presetOf } from '@/lib/presets'
import { SIMS } from '@/lib/sims'
import { BIPOLAR_INITIAL } from '@/lib/sims/bipolar'
import { CRYSTAL_INITIAL } from '@/lib/sims/crystal'
import { JUNCTION_INITIAL } from '@/lib/sims/junction'
import { MOSFET_INITIAL } from '@/lib/sims/mosfet'

const INITIAL = { crystal: CRYSTAL_INITIAL, junction: JUNCTION_INITIAL, bipolar: BIPOLAR_INITIAL, mosfet: MOSFET_INITIAL }

describe('Voreinstellungen', () => {
  it('der Lesekopf und eine dunkle Lampe ändern nicht, welche eingestellt ist', () => {
    expect(presetOf('mosfet', { ...MOSFET_INITIAL, cut: 0.6 })).toBe('initial')
    expect(presetOf('junction', { ...JUNCTION_INITIAL, lamp: 0.2 })).toBe('initial')
    const solar = PRESETS.junction.find((p) => p.id === 'solar')!.params
    expect(presetOf('junction', { ...solar, lamp: 0.2 })).toBeNull()
    expect(presetOf('mosfet', { ...MOSFET_INITIAL, UGS: 0.3 })).toBeNull()
  })
  for (const sim of SIMS) {
    describe(sim, () => {
      it('beginnen mit dem Ausgangszustand und sind ein paar wenige', () => {
        expect(PRESETS[sim][0].params).toEqual(INITIAL[sim])
        expect(PRESETS[sim].length).toBeGreaterThanOrEqual(4)
        expect(PRESETS[sim].length).toBeLessThanOrEqual(7)
      })
      it('sind verschieden und werden wiedererkannt', () => {
        const ids = PRESETS[sim].map((p) => p.id)
        expect(new Set(ids).size).toBe(ids.length)
        for (const p of PRESETS[sim]) expect(presetOf(sim, p.params)).toBe(p.id)
      })
      it('liegen in den Bereichen der Regler', () => {
        for (const p of PRESETS[sim]) {
          for (const sp of PARAMS[sim]) {
            const v = p.params[sp.key]
            if (sp.kind === 'choice') {
              if (typeof v === 'string') expect(sp.choices).toContain(v)
              continue
            }
            if (sp.kind === 'voltage') continue
            expect(v as number, `${p.id}.${sp.key}`).toBeGreaterThanOrEqual(sp.min)
            expect(v as number, `${p.id}.${sp.key}`).toBeLessThanOrEqual(sp.max)
          }
        }
      })
      for (const p of PRESETS[sim]) {
        it(`${p.id} zeigt ${p.expect}`, () => {
          const model = MODELS[sim]
          expect(model.detect(model.evaluate(p.params, C), C).case).toBe(p.expect)
        })
      }
    })
  }
})
