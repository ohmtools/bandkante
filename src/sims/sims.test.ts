import { describe, expect, it } from 'vitest'

import { cv, DEFAULTS as C, DEFS, withChanges, type Constants } from '@/lib/constants'
import type { Palette } from '@/lib/draw/common'
import { formatQuantity } from '@/lib/format'
import { allowed } from '@/lib/limits'
import { junctionU } from '@/lib/sims/common'
import { bipolarUI } from '@/sims/bipolar'
import { crystalUI } from '@/sims/crystal'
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

describe('Constants', () => {
  it('every constant of the MOSFET changes something the interface shows, or setting it would seem to do nothing', () => {
    const states = [{}, { type: 'pfet' }, { dox: 2e-7, UGS: 2 }, { L: 0.05e-4, UGS: 0.8 }, { NK: 1e18, UGS: 0 }, { T: 450, UGS: 0, UDS: 0, UBS: 0.55 }].map((patch): Params => ({ ...mosfetUI.initial, ...patch }))
    const values = (p: Params, c: Constants) => {
      const s = mosfetUI.evaluate(p, c)
      const { scalars } = mosfetUI.frame(s)
      return [...mosfetUI.rows(s).map((r) => formatQuantity(r.value, r.quantity)), ...mosfetUI.badges.map((b) => formatQuantity(scalars[b.scalar], b.quantity))].join()
    }
    const charts = (p: Params, c: Constants) => {
      const s = mosfetUI.evaluate(p, c)
      return JSON.stringify(mosfetUI.charts.map((key) => mosfetUI.chart(key, s, p, c, { log: true })))
    }
    for (const p of states) expect(allowed('mosfet', p, C), JSON.stringify(p)).toBe(true)
    for (const d of DEFS.filter((d) => d.group === 'mosfet')) {
      const c = withChanges({ [d.key]: d.value * (d.value > 0 ? 1.3 : 0.7) })
      expect([values, charts].some((shown) => states.some((p) => shown(p, c) !== shown(p, C))), d.key).toBe(true)
    }
  })
})

describe('Values at the read head', () => {
  const symbols = (ui: SimUI<unknown>, patch: Params, lens: string) => {
    const s = ui.evaluate({ ...ui.initial, ...patch }, C)
    return ui.readout(s, ui.frame(s), 0.7, lens).map((r) => r.q.replace(/\u00a0/g, ' '))
  }
  it('name the Fermi level as the lens does: W_Fn as soon as the two part', () => {
    const pn = junctionUI as SimUI<unknown>
    expect(symbols(pn, { U: 0 }, 'bands')).toContain('W_L − W_F')
    expect(symbols(pn, { U: -8 }, 'bands')).toContain('W_L − W_Fn')
    expect(symbols(bipolarUI as SimUI<unknown>, {}, 'bands')).toContain('W_L − W_Fn')
    expect(symbols(crystalUI as SimUI<unknown>, { light: 0.5 }, 'bands')).toContain('W_L − W_Fn')
  })
})

describe('Picture of the transistor', () => {
  it('leaves the arrow of the diffusion length out where it would run under the name of the effect: it is whole or not there', () => {
    const texts = (H: number) => {
      const drawn: string[] = []
      const ctx = new Proxy({} as Record<string, unknown>, {
        get: (own, key: string) => own[key] ?? (key === 'measureText' ? () => ({ width: 7 }) : (t: unknown) => void (key === 'fillText' && drawn.push(String(t)))),
      }) as unknown as CanvasRenderingContext2D
      const s = bipolarUI.evaluate(bipolarUI.initial, C)
      const pal = new Proxy({}, { get: () => '#000' }) as Palette
      bipolarUI.drawDevice({ ctx, pal, W: 300, H, frame: bipolarUI.frame(s), dots: [], flashes: [], readhead: null, fade: 1, nameBottom: 32 }, s, bipolarUI.initial)
      return drawn
    }
    expect(texts(48)).toEqual(['L', 'n'])
    expect(texts(45)).toEqual([])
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
