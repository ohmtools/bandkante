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

const INITIAL = { crystal: CRYSTAL_INITIAL, junction: JUNCTION_INITIAL, bipolar: BIPOLAR_INITIAL, mosfet: MOSFET_INITIAL }

describe('Voreinstellungen', () => {
  it('der Lesekopf und eine dunkle Lampe ändern nicht, welche eingestellt ist', () => {
    expect(presetOf('mosfet', { ...MOSFET_INITIAL, cut: 0.6 })).toBe('initial')
    expect(presetOf('junction', { ...JUNCTION_INITIAL, lamp: 0.2 })).toBe('initial')
    const solar = PRESETS.junction.find((p) => p.id === 'solar')!.params
    expect(presetOf('junction', { ...solar, lamp: 0.2 })).toBeNull()
    expect(presetOf('mosfet', { ...MOSFET_INITIAL, UGS: 0.3 })).toBeNull()
  })
  it('Pfeilschritte hin und zurück: dieselbe Voreinstellung und kein zweiter Schatten', () => {
    let dusty = 0
    for (const sim of SIMS) {
      for (const p of PRESETS[sim]) {
        const mat = p.params.material as Material | undefined
        for (const sp of PARAMS[sim]) {
          // von „ohne“ führt ein Schritt zum kleinsten Wert und zurück genau auf 0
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
            // ein Schritt allein ist eine andere Einstellung
            expect(presetOf(sim, { ...p.params, [sp.key]: sp.fromPos(start + d, C, mat) })).not.toBe(p.id)
          }
        }
      }
    }
    // die Schritte hinterlassen wirklich Reste
    expect(dusty).toBeGreaterThan(50)
  })
  it('zehn Pfeilschritte ab 10 % Licht enden im Dunkeln, nicht bei 10⁻¹⁷', () => {
    const sp = spec('crystal', 'light')
    for (const from of [0.1, 0.11, 0.12, 0.13, 0.14]) {
      let v = from
      for (let i = 0; i < Math.round(from * 100); i++) v = sp.fromPos(sp.toPos(v) - 0.01)
      expect(v, `ab ${from}`).toBe(0)
    }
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
