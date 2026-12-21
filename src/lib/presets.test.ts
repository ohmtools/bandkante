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

describe('presets', () => {
  for (const sim of SIMS) {
    describe(sim, () => {
      it('start with the initial state and are only a few', () => {
        expect(PRESETS[sim][0].params).toEqual(INITIAL[sim])
        expect(PRESETS[sim].length).toBeGreaterThanOrEqual(4)
        expect(PRESETS[sim].length).toBeLessThanOrEqual(7)
      })
      it('differ and are recognised', () => {
        const ids = PRESETS[sim].map((p) => p.id)
        expect(new Set(ids).size).toBe(ids.length)
        for (const p of PRESETS[sim]) expect(presetOf(sim, p.params)).toBe(p.id)
      })
      it('lie within the ranges of the sliders', () => {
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
        it(`${p.id} shows ${p.expect}`, () => {
          const model = MODELS[sim]
          expect(model.detect(model.evaluate(p.params, C), C).case).toBe(p.expect)
        })
      }
    })
  }
})
