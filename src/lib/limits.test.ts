import { describe, expect, it } from 'vitest'

import { DEFAULTS as C, withChanges } from '@/lib/constants'
import { EFFECTS } from '@/lib/effects'
import { allowed, restrict, sanitize, violatedLimits } from '@/lib/limits'
import type { Params } from '@/lib/models'
import { PRESETS } from '@/lib/presets'
import { SIMS } from '@/lib/sims'
import { BIPOLAR_INITIAL, evaluateBipolar } from '@/lib/sims/bipolar'
import { CRYSTAL_INITIAL } from '@/lib/sims/crystal'
import { JUNCTION_INITIAL } from '@/lib/sims/junction'
import { MOSFET_INITIAL, evaluateMosfet } from '@/lib/sims/mosfet'

const INITIAL: Record<string, Params> = { crystal: CRYSTAL_INITIAL, junction: JUNCTION_INITIAL, bipolar: BIPOLAR_INITIAL, mosfet: MOSFET_INITIAL }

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
})
