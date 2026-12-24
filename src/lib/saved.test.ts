import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { loadConstants, loadPanels, loadPicked, loadShadows, loadSim, loadTempo, openedParams, openedWith } from '@/lib/saved'
import { save, tabStore } from '@/lib/storage'
import { DEFAULT_TEMPO } from '@/lib/tempo'
import { toHash } from '@/lib/url'
import { INITIALS, UIS } from '@/sims'

const memory = () => {
  const kept = new Map<string, string>()
  return { getItem: (k: string) => kept.get(k) ?? null, setItem: (k: string, v: string) => void kept.set(k, v) }
}

beforeEach(() => {
  vi.stubGlobal('localStorage', memory())
  vi.stubGlobal('sessionStorage', memory())
})
afterEach(() => vi.unstubAllGlobals())

const lenses = () => loadPicked('lens', (s) => UIS[s].lenses)

describe('a first visit', () => {
  it('starts with the defaults, as without any storage', () => {
    const start = () => [loadConstants(), loadSim(), loadPanels(['measure']), lenses(), loadTempo(), loadShadows(INITIALS), openedWith('', INITIALS)]
    const first = start()
    expect(first.slice(0, 3)).toEqual([{}, 'junction', ['measure']])
    expect(lenses().mosfet).toBe('cross')
    expect(loadTempo()).toEqual(DEFAULT_TEMPO)
    vi.stubGlobal('localStorage', undefined)
    expect(start()).toEqual(first)
  })
})

describe('what is stored', () => {
  it('comes back', () => {
    save('constants', { Wg_Si: 1.1 })
    save('sim', 'mosfet')
    save('panels', [])
    save('lens', { junction: 'field' })
    expect([loadConstants(), loadSim(), loadPanels(['measure']), lenses().junction]).toEqual([{ Wg_Si: 1.1 }, 'mosfet', [], 'field'])
  })

  it('that the app cannot use gives way to the default, one by one', () => {
    save('sim', 'laser')
    save('panels', ['measure', 'gone'])
    save('lens', { junction: 'gone', crystal: 'densities' })
    save('constants', { gone: 1, Wg_Si: 1e9 })
    expect([loadSim(), loadPanels([]), lenses().junction, lenses().crystal, loadConstants()]).toEqual(['junction', [], 'bands', 'densities', {}])
  })

  it('a slow motion of 0 is not taken, or the clock would divide by 0', () => {
    const usual = { slow: 100, step: 0.1, particles: 2, auto: false }
    save('tempo', { junction: { ...usual, slow: 0 }, mosfet: { ...usual, auto: 1 }, crystal: { ...usual, step: '1' }, bipolar: usual })
    expect(loadTempo()).toEqual({ ...DEFAULT_TEMPO, bipolar: usual })
  })
})

describe('the settings the app opens with', () => {
  const link = (U: number, constants = {}) => toHash('junction', { ...INITIALS.junction, U }, 'bands', constants)

  it('are those of the link; the other simulations keep what the tab remembers, checked', () => {
    save('params', { mosfet: { UGS: 1.5, UDS: 'much' }, junction: { U: -3 } }, tabStore)
    const params = openedParams(openedWith(link(0.3), INITIALS), INITIALS)
    expect(params.junction.U).toBe(0.3)
    expect(params.mosfet).toEqual({ ...INITIALS.mosfet, UGS: 1.5 })
    expect(params.bipolar).toEqual(INITIALS.bipolar)
  })

  it('are the initial ones without a link, whatever the tab remembers', () => {
    save('params', { mosfet: { UGS: 1.5 } }, tabStore)
    expect(openedParams(openedWith('', INITIALS), INITIALS)).toBe(INITIALS)
  })

  it('constants of a link are foreign only if they differ from the stored ones', () => {
    save('constants', { Wg_Si: 1.1 })
    expect(openedWith(link(0, { Wg_Si: 1.1 }), INITIALS).foreign).toBe(false)
    expect(openedWith(link(0), INITIALS).foreign).toBe(true)
    // It names no parameters, so it says nothing about constants either.
    expect(openedWith('#sim=junction', INITIALS).foreign).toBe(false)
  })
})
