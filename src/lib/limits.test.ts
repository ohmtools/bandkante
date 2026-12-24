import { describe, expect, it, vi } from 'vitest'

import { DEF, DEFAULTS as C, JUNCTION_MATERIALS, withChanges } from '@/lib/constants'
import { EFFECTS } from '@/lib/effects'
import { allowed, changeParams, reachable, restrict, sanitize, violatedLimits } from '@/lib/limits'
import { axisCore, computeMap, FORBIDDEN, NX, NY, stepAxis } from '@/lib/mapgrid'
import { MODELS, type Params } from '@/lib/models'
import { spec } from '@/lib/params'
import { PRESETS } from '@/lib/presets'
import { SIMS, type Sim } from '@/lib/sims'
import { BIPOLAR_INITIAL, evaluateBipolar } from '@/lib/sims/bipolar'
import { CRYSTAL_INITIAL } from '@/lib/sims/crystal'
import { JUNCTION_INITIAL } from '@/lib/sims/junction'
import { MOSFET_INITIAL, evaluateMosfet } from '@/lib/sims/mosfet'
import { fromHash, toHash } from '@/lib/url'

const INITIAL: Record<Sim, Params> = { crystal: CRYSTAL_INITIAL, junction: JUNCTION_INITIAL, bipolar: BIPOLAR_INITIAL, mosfet: MOSFET_INITIAL }

describe('limits of the controls', () => {
  it('initial states, presets and every step of the guide lie inside', () => {
    for (const sim of SIMS) {
      expect(violatedLimits(sim, INITIAL[sim], C), sim).toEqual([])
      for (const p of PRESETS[sim]) expect(violatedLimits(sim, p.params, C), `${sim} ${p.id}`).toEqual([])
      for (const e of EFFECTS[sim] as { id: string; patch: Params; before?: Params }[]) {
        if (e.before) expect(violatedLimits(sim, { ...INITIAL[sim], ...e.before }, C), e.id).toEqual([])
        expect(violatedLimits(sim, { ...INITIAL[sim], ...e.patch }, C), e.id).toEqual([])
      }
    }
  })

  it('forbid what the script does not discuss or what would destroy the device', () => {
    const bjt = { ...BIPOLAR_INITIAL, NE: 1e20, NB: 1e18, NC: 1e18, UBE: 0.65, UCE: 5 }
    expect(violatedLimits('bipolar', bjt, C)).toContain('zener')
    expect(violatedLimits('bipolar', { ...BIPOLAR_INITIAL, NB: 1e15, NC: 3e15, UBE: 0.6, UCE: 10 }, C)).toContain('punch')
    expect(violatedLimits('bipolar', { ...BIPOLAR_INITIAL, NE: 1e17, NB: 1e18 }, C)).toContain('doping')
    expect(violatedLimits('bipolar', { ...BIPOLAR_INITIAL, NE: 1e19, NB: 1e18, NC: 1e16, UBE: -5, UCE: 0 }, C)).toContain('breakdown')
    expect(violatedLimits('junction', { ...JUNCTION_INITIAL, NA: 1e19, ND: 1e19, Wp: 0.1e-4, Wn: 0.1e-4, U: 1 }, C)).toContain('current')
    expect(violatedLimits('bipolar', { ...BIPOLAR_INITIAL, UBE: 0.9 }, C)).toContain('current')
    // the current of the excess carriers counts, too: these bars hardly conduct in the dark
    const lit = { ...CRYSTAL_INITIAL, ND: 0, length: 0.1, tau0: 1e-4, U: 20, light: 1 }
    expect(violatedLimits('crystal', { ...lit, material: 'GaN', T: 50, hnu: 3.5 }, C)).toEqual(['current'])
    expect(violatedLimits('crystal', { ...lit, material: 'GaAs', hnu: 1.6 }, C)).toEqual(['current'])
    expect(violatedLimits('crystal', { ...lit, material: 'GaAs', hnu: 1.6, light: 0 }, C)).toEqual([])
    expect(violatedLimits('mosfet', { ...MOSFET_INITIAL, dox: 2e-7, UGS: 3 }, C)).toContain('oxide')
    expect(violatedLimits('mosfet', { ...MOSFET_INITIAL, UGS: 0, UDS: -1, UBS: 0 }, C)).toContain('substrate')
  })

  it('a slider stops just before the limit, allowed changes apply exactly', () => {
    const prev = { ...BIPOLAR_INITIAL, UBE: 0.65 }
    const got = restrict('bipolar', prev, { UBE: 0.9 }, C)
    expect(allowed('bipolar', got, C)).toBe(true)
    expect(got.UBE as number).toBeGreaterThan(0.65)
    expect(got.UBE as number).toBeLessThan(0.9)
    const j = evaluateBipolar(got as typeof BIPOLAR_INITIAL, C, { quick: true }).j.E
    expect(j).toBeGreaterThan(0.95 * C.jMax)
    expect(restrict('bipolar', prev, { UBE: 0.7 }, C).UBE).toBe(0.7)
  })

  it('the oxide gets no thinner than j_max allows for the gate current, which the default constants never reach', () => {
    const prev = { ...MOSFET_INITIAL, dox: 4e-7 }
    const jG = (p: Params, k: typeof C) => evaluateMosfet(p as typeof MOSFET_INITIAL, k, { quick: true }).jG
    const c = withChanges({ dox0: 3.6e-7 })
    const got = restrict('mosfet', prev, { dox: 2e-7 }, c)
    expect(violatedLimits('mosfet', { ...prev, dox: 2e-7 }, c)).toEqual(['current'])
    expect(jG(got, c)).toBeLessThanOrEqual(c.jMax)
    expect(jG(got, c)).toBeGreaterThan(0.9 * c.jMax)
    for (let UGS = -3; UGS <= 3; UGS += 0.1) {
      const p = { ...prev, dox: 2e-7, UGS }
      if (allowed('mosfet', p, C)) expect(jG(p, C)).toBeLessThan(0.1 * C.jMax)
    }
  })

  it('with the limit exactly at 0 V the slider stops at 0 V, not just beside it', () => {
    for (const type of ['nfet', 'pfet']) {
      // U_BS − U_DS may reach 0.6 V
      const p = { ...MOSFET_INITIAL, type, UDS: -0.6 }
      expect(restrict('mosfet', { ...p, UBS: -1 }, { UBS: 0.5 }, C).UBS).toBe(0)
      expect(restrict('mosfet', { ...p, UBS: -3 }, { UBS: 0.1 }, C).UBS).toBe(0)
      expect(restrict('mosfet', { ...p, UBS: 0 }, { UBS: 0.5 }, C).UBS).toBe(0)
      // on the map, together with the other axis
      expect(restrict('mosfet', { ...p, UBS: -1, UGS: 1 }, { UBS: 0.5, UGS: 2 }, C).UBS).toBe(0)
    }
    const c = withChanges({ thSubDiode: 0.3 })
    expect(restrict('mosfet', { ...MOSFET_INITIAL, UBS: 0.3, UDS: 1 }, { UDS: -1 }, c).UDS).toBe(0)
    // a limit beside 0 V stays where it is
    const got = restrict('mosfet', { ...MOSFET_INITIAL, UDS: -0.5, UBS: -1 }, { UBS: 0.5 }, C)
    expect(Math.abs((got.UBS as number) - 0.1)).toBeLessThan(1e-4)
  })

  it('two axes of the map stop on the line towards the target', () => {
    const prev = { ...MOSFET_INITIAL, dox: 5e-7, UGS: 1 }
    const got = restrict('mosfet', prev, { dox: 2e-7, UGS: 3 }, C)
    expect(allowed('mosfet', got, C)).toBe(true)
    expect(got.dox as number).toBeLessThan(5e-7)
    expect(got.UGS as number).toBeGreaterThan(1)
    expect(Math.abs(evaluateMosfet(got as typeof MOSFET_INITIAL, C, { quick: true }).Eox)).toBeGreaterThan(0.95 * C.EoxBD)
  })

  it('a choice jumps, then the voltages move towards the middle until it is allowed', () => {
    const prev = { ...JUNCTION_INITIAL, material: 'Si', NA: 1e19, ND: 1e19, Wp: 0.1e-4, Wn: 0.1e-4, U: 0.5 }
    expect(allowed('junction', prev, C)).toBe(true)
    const got = restrict('junction', prev, { material: 'Ge' }, C)
    expect(got.material).toBe('Ge')
    expect(allowed('junction', got, C)).toBe(true)
  })

  it('a change applies as it is when the starting point is already forbidden (changed constants)', () => {
    const c = withChanges({ jMax: 10 })
    const prev = { ...BIPOLAR_INITIAL, UBE: 0.7 }
    expect(allowed('bipolar', prev, c)).toBe(false)
    expect(restrict('bipolar', prev, { UBE: 0.75 }, c).UBE).toBe(0.75)
  })

  it('a link beyond the limits: voltages towards the middle, else the initial state', () => {
    const tooMuch = { ...BIPOLAR_INITIAL, UBE: 0.9 }
    const fixed = sanitize('bipolar', tooMuch, C, BIPOLAR_INITIAL)
    expect(allowed('bipolar', fixed, C)).toBe(true)
    expect(fixed.UBE as number).toBeGreaterThan(0.65)
    expect(sanitize('bipolar', { ...BIPOLAR_INITIAL, NE: 1e17, NB: 1e18 }, C, BIPOLAR_INITIAL)).toBe(BIPOLAR_INITIAL)
  })

  it('a new material keeps U on its slider, so the link gives the same state', () => {
    for (const a of JUNCTION_MATERIALS) {
      const from = { ...JUNCTION_INITIAL, material: a, U: 0 }
      const prev = sanitize('junction', { ...from, U: spec('junction', 'U').fromPos(1, C, a) }, C, from)
      for (const b of JUNCTION_MATERIALS) {
        const got = restrict('junction', prev, { material: b }, C)
        expect(got.material).toBe(b)
        expect(got.U as number, `${a} → ${b}`).toBeLessThanOrEqual(spec('junction', 'U').fromPos(1, C, b))
        expect(fromHash(toHash('junction', got, null, {}), INITIAL)?.params, `${a} → ${b}`).toEqual(got)
      }
    }
    // from GaAs at 1.3 V: silicon ends at exactly 1 V, not just below
    expect(restrict('junction', { ...JUNCTION_INITIAL, material: 'GaAs', ND: 1e16, U: 1.3 }, { material: 'Si' }, C).U).toBe(1)
  })

  it('under changed constants the state stays on its sliders and within the limits, and resetting them brings back the wish', () => {
    const wish = { ...CRYSTAL_INITIAL, U: 20 }
    const low = withChanges({ jMax: 100 })
    const got = sanitize('crystal', wish, low, CRYSTAL_INITIAL)
    expect(allowed('crystal', got, low)).toBe(true)
    expect(got.U as number).toBeLessThan(2)
    // the same state after a reload (link and the same constants)
    const back = fromHash(toHash('crystal', got, null, { jMax: 100 }), INITIAL)
    expect(sanitize('crystal', back!.params, low, CRYSTAL_INITIAL)).toEqual(got)
    // the constant reset: the wish applies again, as the same object
    expect(sanitize('crystal', wish, C, CRYSTAL_INITIAL)).toBe(wish)
    // with a smaller W_g the slider ends earlier, although no limit forbids the voltage
    const gan = withChanges({ Wg_GaN: 2 })
    expect(sanitize('junction', { ...JUNCTION_INITIAL, material: 'GaN', U: 2.6 }, gan, JUNCTION_INITIAL).U).toBe(spec('junction', 'U').fromPos(1, gan, 'GaN'))
  })

  it('sliders still move when the constants forbid even the initial state', () => {
    const c = withChanges({ EoxBD: C.EoxBD / 1000 })
    expect(allowed('mosfet', MOSFET_INITIAL, c)).toBe(false)
    const next = restrict('mosfet', MOSFET_INITIAL, { L: 2e-4 }, c)
    expect(sanitize('mosfet', next, c, MOSFET_INITIAL)).toBe(next)
  })

  it('while dragging, the check computes the model only once per step', () => {
    const run = vi.spyOn(MODELS.junction, 'evaluate')
    try {
      let p: Params = sanitize('junction', { ...JUNCTION_INITIAL }, C, JUNCTION_INITIAL)
      run.mockClear()
      for (let i = 1; i <= 10; i++) p = sanitize('junction', restrict('junction', sanitize('junction', p, C, JUNCTION_INITIAL), { U: i / 100 }, C), C, JUNCTION_INITIAL)
      expect(p.U).toBe(0.1)
      expect(run).toHaveBeenCalledTimes(10)
    } finally {
      run.mockRestore()
    }
  })

  it('U_CE stays on its slider, also on the map with U_BC as an axis', async () => {
    for (const type of ['npn', 'pnp']) {
      const p = { ...BIPOLAR_INITIAL, type }
      // the ends belong to the slider (output characteristics), nothing beyond them does
      expect(violatedLimits('bipolar', { ...p, UBE: 0, UCE: -2 }, C)).toEqual([])
      expect(violatedLimits('bipolar', { ...p, UCE: 10 }, C)).toEqual([])
      expect(violatedLimits('bipolar', { ...p, UBE: -3, UCE: -4 }, C)).toContain('range')
      const got = restrict('bipolar', p, { UBE: -3.2, UCE: -4 }, C)
      expect(got.UCE as number).toBeGreaterThanOrEqual(-2)
      expect(fromHash(toHash('bipolar', got, null, {}), INITIAL)?.params).toEqual(got)
    }
    // U_CE follows from differences: 0 V stay 0 V after steps there and back
    for (const axis of [axisCore('bipolar', 'UBE', 'UBC'), axisCore('bipolar', 'UBC', 'UBE')]) {
      for (const n of [1, 2, 3, 5]) {
        let q: Params = { ...BIPOLAR_INITIAL, UBE: 0.65, UCE: 0 }
        for (let i = 0; i < 2 * n; i++) q = stepAxis(axis, q, i < n ? -0.02 : 0.02, C)
        expect(q.UCE).toBe(0)
      }
    }
    // at the limit the point stops: it does not run on along the edge, which would change the other axis
    for (const type of ['npn', 'pnp']) {
      const axis = axisCore('bipolar', 'UBE', 'UBC')
      let q: Params = { ...BIPOLAR_INITIAL, type, UBE: 0.3, UCE: 0.116 }
      const seen: Params[] = []
      for (let i = 0; i < 40; i++) {
        q = sanitize('bipolar', restrict('bipolar', q, stepAxis(axis, q, -0.02, C), C), C, BIPOLAR_INITIAL)
        expect(Math.abs(axisCore('bipolar', 'UBC').get(q) - 0.184)).toBeLessThan(1e-7)
        seen.push(q)
      }
      expect(Math.abs((q.UCE as number) + 2)).toBeLessThan(1e-6)
      expect(Math.abs((seen[25].UBE as number) - (q.UBE as number))).toBeLessThan(1e-6)
      expect(allowed('bipolar', q, C)).toBe(true)
    }
    let cells: string[] = []
    await computeMap({ sim: 'bipolar', axes: ['UBE', 'UBC'], params: BIPOLAR_INITIAL, constants: C }, (x) => (cells = x), () => false, 1000)
    // top left: U_BE = −5 V, U_BC = 0.9 V; the four modes remain
    expect(cells[(NY - 1) * NX]).toBe(FORBIDDEN)
    for (const k of ['active', 'saturation', 'cutoff', 'inverse']) expect(cells).toContain(k)
  })
})

describe('a change by hand', () => {
  const change = (sim: Sim, params: Params, patch: Params) => changeParams(sim, params, patch, C, INITIAL[sim])

  it('within the limits is taken whole and says nothing', () => {
    expect(change('junction', JUNCTION_INITIAL, { U: 0.45 })).toEqual({ params: { ...JUNCTION_INITIAL, U: 0.45 }, limit: null })
  })

  it('beyond them it stops before the limit and names it', () => {
    const { params, limit } = change('bipolar', BIPOLAR_INITIAL, { NB: 1e18, NE: 1e17 })
    expect(limit).toBe('doping')
    expect(allowed('bipolar', params, C)).toBe(true)
  })

  it('another material takes a voltage along to the end of its slider, which is no limit to name', () => {
    const wide = change('junction', JUNCTION_INITIAL, { material: 'GaN', U: 2.5 }).params
    const { params, limit } = change('junction', wide, { material: 'Si' })
    expect(params.U).toBe(spec('junction', 'U').fromPos(1, C, 'Si'))
    expect(limit).toBeNull()
  })
})

describe('marks on a slider', () => {
  it('beyond its track or a limit are left out: pressing one could not take the slider there', () => {
    const marks = [0.5, 5, 0.9].map((at) => ({ at }))
    expect(reachable('junction', 'U', marks, JUNCTION_INITIAL, C).map((x) => x.at)).toEqual([0.5, 0.9])
    const tight = withChanges({ jMax: DEF.jMax.min })
    expect(reachable('junction', 'U', marks, { ...JUNCTION_INITIAL, ND: 1e18 }, tight).map((x) => x.at)).toEqual([0.5])
  })
})
