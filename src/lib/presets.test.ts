import { describe, expect, it } from 'vitest'

import { DEFAULTS as C, type Material } from '@/lib/constants'
import { MODELS } from '@/lib/models'
import { PARAMS, spec } from '@/lib/params'
import { PRESETS, presetOf } from '@/lib/presets'
import { addShadow } from '@/lib/shadows'
import { SIMS } from '@/lib/sims'
import { BIPOLAR_INITIAL } from '@/lib/sims/bipolar'
import { CRYSTAL_INITIAL } from '@/lib/sims/crystal'
import { JUNCTION_INITIAL } from '@/lib/sims/junction'
import { MOSFET_INITIAL } from '@/lib/sims/mosfet'
import { keyPos } from '@/lib/tempo'

const INITIAL = { crystal: CRYSTAL_INITIAL, junction: JUNCTION_INITIAL, bipolar: BIPOLAR_INITIAL, mosfet: MOSFET_INITIAL }

describe('presets', () => {
  it('stay recognised wherever the cut and a dark lamp stand, as neither place changes the device', () => {
    expect(presetOf('mosfet', { ...MOSFET_INITIAL, cut: 0.6 })).toBe('initial')
    expect(presetOf('junction', { ...JUNCTION_INITIAL, lamp: 0.2 })).toBe('initial')
    const solar = PRESETS.junction.find((p) => p.id === 'solar')!.params
    expect(presetOf('junction', { ...solar, lamp: 0.2 })).toBeNull()
    expect(presetOf('mosfet', { ...MOSFET_INITIAL, UGS: 0.3 })).toBeNull()
  })
  it('arrow steps there and back leave only rounding: still the same preset and no second shadow', () => {
    let dusty = 0
    for (const sim of SIMS) {
      for (const p of PRESETS[sim]) {
        const mat = p.params.material as Material | undefined
        for (const sp of PARAMS[sim]) {
          // from 0 a step leads to the smallest value and back to exactly 0
          if (sp.kind === 'choice' || p.params[sp.key] === 0) continue
          for (const n of [1, 5]) {
            const start = sp.toPos(p.params[sp.key] as number, C, mat)
            const d = start + n * sp.step > 1 ? -sp.step : sp.step
            let v = p.params[sp.key] as number
            for (let i = 0; i < 2 * n; i++) v = sp.fromPos(sp.toPos(v, C, mat) + (i < n ? d : -d), C, mat)
            if (v !== p.params[sp.key]) dusty++
            const back = { ...p.params, [sp.key]: v }
            expect(presetOf(sim, back), `${sim} ${p.id} ${sp.key}`).toBe(p.id)
            expect(addShadow(addShadow([], p.params, C, 'a').list, back, C, 'b').reason, `${sim} ${p.id} ${sp.key}`).toBe('duplicate')
            // a single step is another setting
            expect(presetOf(sim, { ...p.params, [sp.key]: sp.fromPos(start + d, C, mat) })).not.toBe(p.id)
          }
        }
      }
    }
    // the steps do leave rounding errors, so the test covers them
    expect(dusty).toBeGreaterThan(50)
  })
  it('keys there and back return to the preset from any slider, also from a value between two steps', () => {
    for (const sim of SIMS) {
      for (const p of PRESETS[sim]) {
        const mat = p.params.material as Material | undefined
        for (const sp of PARAMS[sim]) {
          if (sp.kind === 'choice') continue
          const none = sp.low === undefined ? undefined : sp.toPos(sp.low)
          const home = sp.toPos(p.params[sp.key] as number, C, mat)
          for (const [there, back, size] of [['ArrowRight', 'ArrowLeft', 1], ['ArrowLeft', 'ArrowRight', -1], ['PageUp', 'PageDown', 10], ['PageDown', 'PageUp', -10]] as const) {
            for (const n of [1, 2, 7]) {
              const end = home + n * size * sp.step
              if (end > 1 || end < (none ?? 0)) continue
              let v = p.params[sp.key] as number
              for (let i = 0; i < 2 * n; i++) {
                v = sp.fromPos(keyPos(i < n ? there : back, sp.toPos(v, C, mat), sp.step, none, home)!, C, mat)
                if (i === n - 1) expect(presetOf(sim, { ...p.params, [sp.key]: v })).not.toBe(p.id)
              }
              expect(presetOf(sim, { ...p.params, [sp.key]: v }), `${sim} ${p.id} ${sp.key} ${n} ${there}`).toBe(p.id)
            }
          }
        }
      }
    }
  })
  it('ten arrow steps down from 10 % light end in the dark, not at 10⁻¹⁷ with the lamp still on', () => {
    const sp = spec('crystal', 'light')
    for (const from of [0.1, 0.11, 0.12, 0.13, 0.14]) {
      let v = from
      for (let i = 0; i < Math.round(from * 100); i++) v = sp.fromPos(sp.toPos(v) - 0.01)
      expect(v, `from ${from}`).toBe(0)
    }
  })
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
