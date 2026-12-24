import { describe, expect, it } from 'vitest'

import { DEFAULTS as C } from '@/lib/constants'
import { evaluateJunction, JUNCTION_INITIAL } from '@/lib/sims/junction'
import { cutToU, junctionFrame, lampToU, shownGlow, uToCut, uToLamp } from '@/lib/view'

const junction = (patch = {}) => {
  const params = { ...JUNCTION_INITIAL, ...patch }
  const state = evaluateJunction(params, C)
  return { params, state, frame: junctionFrame(state) }
}

describe('what one drags over the device', () => {
  it('the cut comes back from the place it is drawn at, and stays between the wells', () => {
    for (const cut of [0, 0.3, 1]) expect(uToCut(cutToU(cut))).toBeCloseTo(cut)
    expect([uToCut(0), uToCut(1)]).toEqual([0, 1])
  })

  it('the lamp too, also over a junction, whose depletion zone is drawn stretched', () => {
    const { params, frame } = junction()
    for (const lamp of [0, 0.2, 0.9, 1]) {
      const at = { ...params, lamp }
      expect(uToLamp('junction', at, frame.zones, lampToU('junction', at, frame.zones)!)).toBeCloseTo(lamp)
      expect(uToLamp('crystal', at, frame.zones, lampToU('crystal', at, frame.zones)!)).toBeCloseTo(lamp)
    }
    expect(uToLamp('crystal', params, frame.zones, 1.2)).toBe(1)
  })

  it('transistors have no lamp', () => {
    const { params, frame } = junction()
    expect(lampToU('bipolar', params, frame.zones)).toBeNull()
  })
})

describe('the light of a junction', () => {
  const glow = (patch: object, fading = false) => {
    const { state, frame } = junction(patch)
    return shownGlow(state, frame, fading)
  }

  it('comes from a direct semiconductor in forward bias, in the colour of its band gap', () => {
    expect(glow({ material: 'GaAs', ND: 1e16, U: 1.3 })).toMatchObject({ light: 'ir' })
    expect(glow({ material: 'GaN', ND: 1e16, U: 3.2 })).toMatchObject({ light: 'uv' })
    expect(glow({ material: 'GaAs', ND: 1e16, U: 0 })).toBeNull()
    expect(glow({ U: 0.7 })).toBeNull()
  })

  it('is that of the new device while this fades in, not of the picture before', () => {
    const { state } = junction({ material: 'GaAs', ND: 1e16, U: 1.3 })
    const { frame } = junction()
    expect(shownGlow(state, frame, true)?.nm).toBeCloseTo(state.lambda * 1e7)
    expect(shownGlow(state, frame, false)).toBeNull()
  })
})
