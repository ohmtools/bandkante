import { describe, expect, it } from 'vitest'

import { cv, DEFAULTS as C } from '@/lib/constants'
import { allowed } from '@/lib/limits'
import { junctionU } from '@/lib/sims/common'
import { bipolarUI } from '@/sims/bipolar'
import { junctionUI } from '@/sims/junction'
import { mosfetUI } from '@/sims/mosfet'
import type { Params, SimUI } from '@/sims/types'

describe('Values of the measurement', () => {
  const gains = (patch: Params) => bipolarUI.rows(bipolarUI.evaluate({ ...bipolarUI.initial, ...patch }, C)).map((r) => r.value)

  it('B, γ and α_T are left out where the emitter does not inject: they would be ratios of tiny currents', () => {
    expect(gains({}).every(Number.isFinite)).toBe(true)
    expect(gains({ UBE: -1 }).every(Number.isNaN)).toBe(true)
    expect(gains({ UBE: 0, UCE: -0.6 }).every(Number.isNaN)).toBe(true)
  })
})

describe('Characteristics', () => {
  const junctionScale = junctionU(cv(C, 'Wg', 'Si'))
  const cases: [SimUI<unknown>, string, Params, (x: number) => Params][] = [
    [junctionUI as SimUI<unknown>, 'iv', { NA: 1e19, ND: 1e19, Wp: 0.1e-4, Wn: 0.1e-4 }, (x) => ({ U: junctionScale.toU(x) })],
    [bipolarUI as SimUI<unknown>, 'output', { NC: 1e17 }, (x) => ({ UCE: x })],
    [mosfetUI as SimUI<unknown>, 'output', {}, (x) => ({ UDS: x })],
  ]
  for (const [ui, chart, patch, paramAt] of cases) {
    it(`${ui.sim}: the curve ends where the controls stop, since nobody can get there`, () => {
      const p = { ...ui.initial, ...patch }
      const { series } = ui.chart(chart, ui.evaluate(p, C), p, C, { log: false })
      const curve = series.find((s) => s.color === 'fg')!
      const shown = curve.y.map(Number.isFinite)
      expect(shown).toEqual(curve.x.map((x) => allowed(ui.sim, { ...p, ...paramAt(x) }, C)))
      expect(new Set(shown).size).toBe(2)
    })
  }
})
