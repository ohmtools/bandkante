import { describe, expect, it } from 'vitest'

import { modelWarnings, violated } from '@/lib/checks'
import { DEF, DEFAULTS as C, DEFS, ORDERED, changed, trusted, valueWarnings, withChanges, withinLimits } from '@/lib/constants'
import { formatTrim, parseNumber } from '@/lib/format'
import { allFinite } from '@/lib/physics/numeric'
import { headerRoom, pickTimeLevel, spread } from '@/lib/layout'
import { sanitize, violatedLimits } from '@/lib/limits'
import { onTrack, PARAMS, spec } from '@/lib/params'
import { axisCore } from '@/lib/mapgrid'
import { BIPOLAR_INITIAL, evaluateBipolar } from '@/lib/sims/bipolar'
import { CRYSTAL_INITIAL, evaluateCrystal } from '@/lib/sims/crystal'
import { JUNCTION_INITIAL, evaluateJunction } from '@/lib/sims/junction'
import { MOSFET_INITIAL, evaluateMosfet } from '@/lib/sims/mosfet'
import { SIMS, type Sim } from '@/lib/sims'
import { autoSlow, DEFAULT_TEMPO, keyPos, nextSlow, PARTICLE_FACTORS, processScreenTime, SCREEN_MAX, SCREEN_MIN, SLOW_STEPS, stepFrom } from '@/lib/tempo'
import { fromHash, toHash } from '@/lib/url'

const INITIALS = {
  crystal: CRYSTAL_INITIAL,
  junction: JUNCTION_INITIAL,
  bipolar: BIPOLAR_INITIAL,
  mosfet: MOSFET_INITIAL,
} as Record<Sim, Record<string, unknown>>

describe('state in the link', () => {
  it('there and back gives the same state', () => {
    for (const sim of SIMS) {
      const params = { ...INITIALS[sim] }
      for (const spec of PARAMS[sim]) {
        if (spec.kind === 'choice') continue
        params[spec.key] = spec.fromPos(0.37)
      }
      const hash = toHash(sim, params, 'bands', { Wg_Si: 1.2 })
      const back = fromHash(hash, INITIALS)
      expect(back?.sim).toBe(sim)
      expect(back?.lens).toBe('bands')
      expect(back?.constants).toEqual({ Wg_Si: 1.2 })
      for (const spec of PARAMS[sim]) {
        const a = back?.params[spec.key]
        const b = params[spec.key]
        if (typeof b === 'number') expect(Math.abs((a as number) - b) / Math.max(Math.abs(b), 1e-30)).toBeLessThan(1e-5)
        else expect(a).toBe(b)
      }
    }
  })
  it('broken values fall back to the initial state', () => {
    const back = fromHash('#sim=junction&NA=abc&ND=1e30&T=-5&material=Unobtainium&c.Wg_Si=-3&c.foo=2', INITIALS)
    expect(back?.params).toEqual(JUNCTION_INITIAL)
    expect(back?.constants).toEqual({})
    // empty values, as in a link that was cut off, are not 0
    expect(fromHash('#sim=crystal&ND=', INITIALS)?.params).toEqual(CRYSTAL_INITIAL)
    expect(fromHash('#sim=mosfet&UGS=&UDS=+&cut=', INITIALS)?.params).toEqual(MOSFET_INITIAL)
    expect(fromHash('#sim=junction&c.PhiMH=', INITIALS)?.constants).toEqual({})
    expect(fromHash('#sim=crystal&ND=0', INITIALS)?.params.ND).toBe(0)
    expect(fromHash('#sim=unknown', INITIALS)).toBeNull()
    expect(fromHash('', INITIALS)).toBeNull()
  })
})

describe('marks and widths stay inside their frame', () => {
  const uth = (prm: Partial<typeof MOSFET_INITIAL>) => evaluateMosfet({ ...MOSFET_INITIAL, ...prm }, C).Uth
  it('a threshold voltage beyond the slider of the gate voltage is not on its track, the ends of the slider are', () => {
    const UGS = spec('mosfet', 'UGS')
    const high = uth({ NA: 1e18, dox: 20e-7 })
    const low = uth({ NA: 1e17, NK: 1e18, dox: 20e-7 })
    expect(high).toBeGreaterThan(3)
    expect(low).toBeLessThan(-3)
    expect(onTrack(UGS, high, C)).toBe(false)
    expect(onTrack(UGS, low, C)).toBe(false)
    expect(onTrack(UGS, uth({}), C)).toBe(true)
    expect(onTrack(UGS, 3, C) && onTrack(UGS, -3, C)).toBe(true)
  })
  it('the track of the pn junction depends on the material', () => {
    const U = spec('junction', 'U')
    const end = U.fromPos(1, C, 'GaN')
    expect(onTrack(U, end, C, 'GaN')).toBe(true)
    expect(onTrack(U, end, C, 'Ge')).toBe(false)
  })
  it('widths that overlap or stick out move apart within the row, all others stay in their place', () => {
    expect(spread([10, 100, 200], [50, 60, 40], 300, 4)).toEqual([10, 100, 200])
    // out on the left, and two overlapping
    expect(spread([-20, 41, 200], [66, 82, 66], 328, 4)).toEqual([0, 70, 200])
    // out on the right: the neighbours move left
    expect(spread([10, 230, 290], [50, 60, 40], 300, 4)).toEqual([10, 196, 260])
  })
  it('when the header keeps the time controls in its row, the shell does not wrap them', () => {
    const [views, others, gap, hang] = [422, 295.4, 16, 8]
    const widths = [221.3, 179.3, 99.3]
    const seen = new Set<number>()
    for (let content = 880; content < 1140; content++) {
      const at = { content, brand: 119, views: views + 1 + 2 * gap, gap, others, hang }
      const level = pickTimeLevel(widths, headerRoom(at), false)
      // as AppShell (`need`): the buttons rounded; never tighter than necessary, up to that rounding
      const need = (i: number) => at.brand + views + Math.round(others + widths[i]) + 41
      if (level < 2) expect(need(level), `${content} px, level ${level}`).toBeLessThanOrEqual(content)
      if (level > 0) expect(need(level - 1), `${content} px, level ${level}`).toBeGreaterThan(content - 2)
      const low = pickTimeLevel(widths, headerRoom(at), true)
      if (low < 3) expect(need(low)).toBeLessThanOrEqual(content)
      seen.add(level).add(low)
    }
    expect([...seen].sort()).toEqual([0, 1, 2, 3])
  })
})

describe('constants', () => {
  it('every entry has a unit, limits, a trusted range and a source', () => {
    for (const d of DEFS) {
      expect(d.min, d.key).toBeLessThan(d.max)
      expect(d.value, d.key).toBeGreaterThanOrEqual(d.min)
      expect(d.value, d.key).toBeLessThanOrEqual(d.max)
      expect(d.trust[0], d.key).toBeLessThanOrEqual(d.value)
      expect(d.trust[1], d.key).toBeGreaterThanOrEqual(d.value)
      expect(d.source.length, d.key).toBeGreaterThan(0)
      expect(typeof d.unit).toBe('string')
      expect(d.tex.length).toBeGreaterThan(0)
    }
  })

  it('every constant accepts its own limits as the input rounds them', () => {
    for (const d of DEFS) {
      expect(withinLimits(d.key, Number(d.min.toPrecision(12))), `${d.key} min`).toBe(true)
      expect(withinLimits(d.key, Number(d.max.toPrecision(12))), `${d.key} max`).toBe(true)
    }
  })

  it('no warning with the defaults, at any position of the sliders', () => {
    expect(valueWarnings(C)).toEqual([])
    // Without a change the app checks nothing: first the assumptions themselves, then a change that has no effect
    // (at the ends of the sliders some assumptions are violated even with the defaults)
    for (const [a, b] of ORDERED) expect(C[a], `${a} < ${b}`).toBeLessThan(C[b])
    const c = withChanges({ thCutDrain: C.thCutDrain * (1 + 1e-9) })
    expect(changed(c)).toEqual(['thCutDrain'])
    for (const sim of SIMS) {
      // the emitter is doped so heavily on purpose that Boltzmann holds only approximately
      expect(violated(sim, INITIALS[sim], C), sim).toEqual(sim === 'bipolar' ? ['boltzmann'] : [])
      for (const pos of [0, 0.5, 1]) {
        const params = { ...INITIALS[sim] }
        for (const spec of PARAMS[sim]) if (spec.kind !== 'choice') params[spec.key] = spec.fromPos(pos)
        expect(modelWarnings(sim, params, c), `${sim} ${pos}`).toEqual([])
      }
    }
  })

  it('a warning just outside every trusted range', () => {
    for (const d of DEFS) {
      const outside = d.trust[1] * (d.trust[1] >= 0 ? 1.01 : 0.99) + (d.trust[1] === 0 ? 1e-6 : 0)
      const v = outside <= d.max ? outside : d.trust[0] * (d.trust[0] >= 0 ? 0.99 : 1.01)
      expect(trusted(d.key, v), d.key).toBe(false)
      expect(valueWarnings(withChanges({ [d.key]: v })), d.key).toContain(d.key)
    }
  })

  it('a limit of the trusted range belongs to it, typed in as the warning shows it', () => {
    for (const d of DEFS)
      for (const limit of d.trust) {
        const typed = Number((parseNumber(formatTrim(limit / d.scale, 6), d.unit) * d.scale).toPrecision(15))
        expect(trusted(d.key, typed), `${d.key} ${limit}`).toBe(true)
      }
  })

  it('thresholds in the wrong order warn', () => {
    expect(valueWarnings(withChanges({ thShort: 4 }))).toContain('thShort')
  })

  it('μ_min above μ_max warns, even if each value alone is within its trusted range', () => {
    expect(valueWarnings(withChanges({ muMinP_Si: 550 }))).toEqual(['muMinP_Si'])
    expect(valueWarnings(withChanges({ muMaxN_GaN: 100, muMinN_GaN: 150 }))).toEqual(['muMinN_GaN', 'muMaxN_GaN'])
  })

  it('every constant changes at least one result within its limits, without NaN', () => {
    const probes: { sim: Sim; p: Record<string, unknown> }[] = [
      { sim: 'crystal', p: { ...CRYSTAL_INITIAL, light: 0.3, U: 5, T: 300 } },
      { sim: 'crystal', p: { ...CRYSTAL_INITIAL, ND: 1e15, T: 60 } },
      { sim: 'crystal', p: { ...CRYSTAL_INITIAL, ND: 0, NA: 1e15, T: 60 } },
      ...(['Ge', 'GaAs', 'GaN', 'AlN'] as const).flatMap((material) => [
        { sim: 'crystal' as Sim, p: { ...CRYSTAL_INITIAL, material, light: 0.3, hnu: 3.5, U: 20, length: 1e-4, ND: 1e15, T: 300 } },
        { sim: 'crystal' as Sim, p: { ...CRYSTAL_INITIAL, material, ND: 1e16, T: 60 } },
        { sim: 'crystal' as Sim, p: { ...CRYSTAL_INITIAL, material, ND: 0, NA: 1e16, T: 200 } },
      ]),
      { sim: 'crystal', p: { ...CRYSTAL_INITIAL, material: 'SiO2' } },
      { sim: 'crystal', p: { ...CRYSTAL_INITIAL, U: 20, length: 1e-4 } },
      { sim: 'crystal', p: { ...CRYSTAL_INITIAL, ND: 0, NA: 1e16, U: 20, length: 1e-4 } },
      { sim: 'junction', p: { ...JUNCTION_INITIAL, U: 0.4, light: 0.5 } },
      { sim: 'junction', p: { ...JUNCTION_INITIAL, NA: 5e18, ND: 5e18, U: 0.1 } },
      { sim: 'junction', p: { ...JUNCTION_INITIAL, NA: 1e19, ND: 1e19, U: -1 } },
      { sim: 'junction', p: { ...JUNCTION_INITIAL, NA: 1e18, ND: 1e17, U: -16 } },
      { sim: 'junction', p: { ...JUNCTION_INITIAL, NA: 5e17, ND: 5e17, U: -8 } },
      // below U_BR: beyond it the series resistance sets the current, not the share of the avalanche (UAval)
      { sim: 'junction', p: { ...JUNCTION_INITIAL, NA: 5e17, ND: 5e17, U: -5.4 } },
      { sim: 'junction', p: { ...JUNCTION_INITIAL, ND: 1e15, tau0: 10e-9, T: 450, U: -16 } },
      ...(['Si', 'Ge', 'GaAs', 'GaN'] as const).map((material) => ({
        sim: 'junction' as Sim,
        p: { ...JUNCTION_INITIAL, material, metal: true, ND: 1e16, U: 0.2 },
      })),
      { sim: 'bipolar', p: { ...BIPOLAR_INITIAL } },
      { sim: 'bipolar', p: { ...BIPOLAR_INITIAL, NB: 5e17, NC: 5e17, UCE: 10 } },
      { sim: 'mosfet', p: { ...MOSFET_INITIAL, UBS: -1, NK: 1e17, L: 0.1e-4, UDS: 1.5, UGS: 2, T: 350, dox: 2e-7 } },
      { sim: 'mosfet', p: { ...MOSFET_INITIAL, UDS: -2, UGS: 0, UBS: 0 } },
      { sim: 'mosfet', p: { ...MOSFET_INITIAL, UDS: 0.3, UGS: 2 } },
      { sim: 'mosfet', p: { ...MOSFET_INITIAL, type: 'pfet' } },
    ]
    const signature = (sim: Sim, p: Record<string, unknown>, c: typeof C): number[] => {
      switch (sim) {
        case 'crystal': {
          const s = evaluateCrystal(p as never, c, { profiles: false })
          return [s.eq.n, s.eq.p, s.j, s.sigma, s.maxExcess, s.L, s.eq.eta, s.ionized]
        }
        case 'junction': {
          const s = evaluateJunction(p as never, c, { profiles: false })
          return [s.j.total, s.UD, s.w, s.Tj, s.gd, s.lambda, s.CD, s.Emax]
        }
        case 'bipolar': {
          const s = evaluateBipolar(p as never, c, { profiles: false })
          return [s.j.C, s.j.B, s.wB, s.B]
        }
        case 'mosfet': {
          const s = evaluateMosfet(p as never, c, { profiles: false })
          return [s.ID, s.Uth, s.CGS, s.CDB, s.jG, s.Eox, s.cross!.psis, s.IBD]
        }
      }
    }
    const base = probes.map(({ sim, p }) => signature(sim, p, C))
    for (const d of DEFS.filter((d) => d.group !== 'detection' && d.group !== 'limits' && d.key !== 'RV')) {
      const v = d.value === 0 ? 0.1 : d.value * (d.value > 0 ? 1.3 : 0.7)
      const v2 = Math.min(d.max, Math.max(d.min, v))
      const c = withChanges({ [d.key]: v2 })
      let differs = false
      probes.forEach(({ sim, p }, i) => {
        const sig = signature(sim, p, c)
        expect(allFinite(sig), `${d.key} in ${sim}`).toBe(true)
        if (sig.some((x, k) => Math.abs(x - base[i][k]) > 1e-9 * Math.abs(base[i][k]) + 1e-300)) differs = true
      })
      expect(differs, `${d.key} changes no result`).toBe(true)
    }
  })

  it('a reset restores exactly the defaults', () => {
    expect(changed(withChanges({}))).toEqual([])
    expect(withChanges({})).toEqual(C)
  })

  it('every assumption of the second check can be violated, and the constants responsible are named', () => {
    const w = (sim: Sim, p: object, ch: Record<string, number>) => modelWarnings(sim, p as Record<string, unknown>, withChanges(ch)).map((x) => x.assumption)
    expect(w('junction', JUNCTION_INITIAL, { Wg_Si: 0.5, NL_Si: 1e21, NV_Si: 1e21 })).toContain('doping')
    expect(w('crystal', { ...CRYSTAL_INITIAL, ND: 1e16 }, { NL_Si: 1e15 })).toContain('boltzmann')
    expect(w('junction', JUNCTION_INITIAL, { Wg_Si: 0.5, NL_Si: 1e21, NV_Si: 1e21 })).toContain('barrier')
    expect(w('junction', { ...JUNCTION_INITIAL, Wn: 10e-4 }, { muMaxP_Si: 48000, muMinP_Si: 5500 })).toContain('collisions')
    expect(violated('junction', { ...JUNCTION_INITIAL, NA: Number.NaN }, C)).toContain('solver')
    const mw = modelWarnings('crystal', { ...CRYSTAL_INITIAL } as Record<string, unknown>, withChanges({ NL_Si: 1e15, q: 1.7e-19 }))
    expect(mw.find((x) => x.assumption === 'boltzmann')?.constants).toEqual(['NL_Si'])
  })

  it('an infinite gate current density, or one beyond j_max, warns like every other current density', () => {
    const w = (p: object, ch: Record<string, number>) => modelWarnings('mosfet', { ...MOSFET_INITIAL, ...p }, withChanges(ch))
    expect(evaluateMosfet(MOSFET_INITIAL, withChanges({ dox0: DEF.dox0.max }), { quick: true }).jG).toBe(Infinity)
    expect(w({}, { dox0: DEF.dox0.max })).toEqual([{ assumption: 'solver', constants: ['dox0'] }])
    // still inside its trusted range, 10¹¹⁵ A/cm²
    expect(w({}, { dox0: DEF.dox0.trust[1] })).toEqual([{ assumption: 'limits', constants: ['dox0'] }])
  })

  it('constants within their trusted range that forbid even the initial state warn', () => {
    // W_g,0 = 11 eV: the collector breaks down at 2 V already, so every setting is forbidden
    const c = withChanges({ WgBR: 11, q: 1.7e-19 })
    const p = sanitize('bipolar', INITIALS.bipolar, c, INITIALS.bipolar)
    expect(violatedLimits('bipolar', p, c)).toEqual(['zener'])
    expect(modelWarnings('bipolar', p, c)).toEqual([{ assumption: 'limits', constants: ['WgBR'] }])
    for (const sim of SIMS) {
      for (const d of DEFS) {
        for (const v of d.trust) {
          const c = withChanges({ [d.key]: v })
          const p = sanitize(sim, INITIALS[sim], c, INITIALS[sim])
          if (violatedLimits(sim, p, c).length > 0) expect(modelWarnings(sim, p, c), `${sim} ${d.key} = ${v}`).not.toEqual([])
        }
      }
    }
  })

  it('Boltzmann for pnp and pFET with mirrored bands (p emitter against N_V, n substrate against N_L)', () => {
    const c = withChanges({ NV_Si: 5e18 })
    expect(violated('bipolar', { ...BIPOLAR_INITIAL, type: 'pnp', NE: 1e18 }, c)).toContain('boltzmann')
    expect(violated('bipolar', { ...BIPOLAR_INITIAL, type: 'npn', NE: 1e18 }, c)).not.toContain('boltzmann')
    const n = withChanges({ NL_Si: 5e17 })
    expect(violated('mosfet', { ...MOSFET_INITIAL, type: 'pfet', NA: 1e17 }, n)).toContain('boltzmann')
    expect(violated('mosfet', { ...MOSFET_INITIAL, type: 'nfet', NA: 1e17 }, n)).not.toContain('boltzmann')
  })
})

describe('voltage sliders', () => {
  it('key steps hit 0 V exactly: Home and ten times Page Up, and single steps away and back', () => {
    for (const sim of SIMS) {
      for (const sp of PARAMS[sim]) {
        if (sp.kind !== 'voltage') continue
        const go = (v: number, key: string) => sp.fromPos(keyPos(key, sp.toPos(v), sp.step)!)
        let v = go(1, 'Home')
        for (let i = 0; i < 10; i++) v = go(v, 'PageUp')
        expect(v, `${sim} ${sp.key} Page Up`).toBe(0)
        for (const n of [1, 7, 45, 67, 99]) {
          for (const [there, back] of [['ArrowRight', 'ArrowLeft'], ['ArrowDown', 'ArrowUp']]) {
            for (let i = 0; i < n; i++) v = go(v, there)
            for (let i = 0; i < n; i++) v = go(v, back)
            expect(v, `${sim} ${sp.key} ${n} steps`).toBe(0)
          }
        }
      }
    }
  })
  it('from a typed value an arrow key goes to the next step, so 0 V stays within reach', () => {
    const U = spec('junction', 'U')
    const press = (key: string, v: number) => U.fromPos(keyPos(key, U.toPos(v), U.step)!)
    expect(press('ArrowLeft', 0.005)).toBe(0)
    expect(press('ArrowRight', 0.005)).toBeCloseTo(0.01, 12)
    expect(press('ArrowRight', -0.0001)).toBe(0)
    expect(press('PageDown', 0.105)).toBeCloseTo(0.01, 12)
  })
  it('a typed value is a step of its own on the way back, and only there', () => {
    const U = spec('junction', 'U')
    const home = U.toPos(0.005)
    const press = (key: string, v: number) => U.fromPos(keyPos(key, U.toPos(v), U.step, 0, home)!)
    expect(press('ArrowRight', 0)).toBeCloseTo(0.005, 12)
    expect(press('ArrowLeft', 0.01)).toBeCloseTo(0.005, 12)
    expect(press('ArrowLeft', 0.005)).toBe(0)
    expect(press('ArrowRight', 0.005)).toBeCloseTo(0.01, 12)
    expect(press('ArrowRight', 0.01)).toBeCloseTo(0.02, 12)
  })
  it('every slider moves by exactly one step from each of its steps, and stops at its ends', () => {
    for (const sim of SIMS) {
      for (const sp of PARAMS[sim]) {
        if (sp.kind === 'choice') continue
        const none = sp.low === undefined ? undefined : sp.toPos(sp.low)
        const n = Math.round(1 / sp.step)
        const first = none === undefined ? 0 : Math.round(none / sp.step)
        const to = (key: string, i: number) => sp.toPos(sp.fromPos(keyPos(key, sp.toPos(sp.fromPos(i * sp.step)), sp.step, none)!)) * n
        for (let i = first; i <= n; i++) {
          expect(to('ArrowRight', i), `${sim} ${sp.key} ${i}`).toBeCloseTo(Math.min(n, i + 1), 6)
          expect(to('ArrowLeft', i), `${sim} ${sp.key} ${i}`).toBeCloseTo(i === first ? 0 : i - 1, 6)
        }
        if (first) expect(to('ArrowRight', 0)).toBeCloseTo(first, 6)
      }
    }
  })
  it('the point of the map hits U_BC = 0 exactly', () => {
    const ax = axisCore('bipolar', 'UBC')
    for (let n = 1; n < 25; n++) {
      let v = ax.fromPos(0.5 + n * 0.02, C)
      for (let i = 0; i < n; i++) v = ax.fromPos(ax.toPos(v, C) - 0.02, C)
      expect(v, `${n} steps`).toBe(0)
    }
  })
})

describe('speed', () => {
  it('an arrow key moves one step, from between two steps to the neighbour, and stops at the ends', () => {
    for (const steps of [SLOW_STEPS, PARTICLE_FACTORS]) {
      const n = steps.length - 1
      const to = (pos: number, by: number) => Math.round(Math.min(1, Math.max(0, stepFrom(pos, 1 / n, by))) * n)
      for (let i = 0; i <= n; i++) {
        expect(to(i / n, 1)).toBe(Math.min(n, i + 1))
        expect(to(i / n, -1)).toBe(Math.max(0, i - 1))
        if (i === n) continue
        for (const between of [0.05, 0.4, 0.5, 0.6, 0.95]) {
          expect(to((i + between) / n, 1)).toBe(i + 1)
          expect(to((i + between) / n, -1)).toBe(i)
        }
      }
    }
  })
  it('"Adjust automatically" keeps the main time between 0.15 and 2 s for every lifetime and base width', () => {
    for (let i = 0; i <= 40; i++) {
      const tau0 = 10 ** (-8 + (4 * i) / 40)
      const s = evaluateJunction({ ...JUNCTION_INITIAL, tau0 }, C, { quick: true })
      const slow = autoSlow(DEFAULT_TEMPO.junction.slow, s.tauMain)
      expect(s.tauMain * slow).toBeGreaterThanOrEqual(SCREEN_MIN)
      expect(s.tauMain * slow).toBeLessThanOrEqual(SCREEN_MAX)
    }
    for (let i = 0; i <= 40; i++) {
      const WB = 10 ** (Math.log10(0.05e-4) + ((Math.log10(20e-4) - Math.log10(0.05e-4)) * i) / 40)
      const s = evaluateBipolar({ ...BIPOLAR_INITIAL, WB }, C, { quick: true })
      const slow = autoSlow(DEFAULT_TEMPO.bipolar.slow, s.tauMain)
      expect(s.tauMain * slow).toBeGreaterThanOrEqual(SCREEN_MIN)
      expect(s.tauMain * slow).toBeLessThanOrEqual(SCREEN_MAX)
    }
  })
  it('a change during a process speeds up one that would stand still for hours, but never slows down a short one', () => {
    const active = evaluateBipolar(BIPOLAR_INITIAL, C, { quick: true })
    const saturated = evaluateBipolar({ ...BIPOLAR_INITIAL, UCE: 0.04 }, C, { quick: true })
    const slow = DEFAULT_TEMPO.bipolar.slow
    expect(saturated.tauMain * slow).toBeGreaterThan(1000)
    expect(nextSlow(slow, active.tauMain, true)).toBe(slow)
    const fast = nextSlow(slow, saturated.tauMain, true)
    expect(saturated.tauMain * fast).toBeLessThanOrEqual(SCREEN_MAX)
    expect(nextSlow(fast, active.tauMain, true)).toBe(fast)
    expect(nextSlow(fast, active.tauMain, false)).toBeGreaterThan(fast)
  })
  it('with the defaults a process takes one to two seconds', () => {
    const j = evaluateJunction(JUNCTION_INITIAL, C, { quick: true })
    expect(processScreenTime(j.tauMain, DEFAULT_TEMPO.junction.slow)).toBeGreaterThan(1)
    expect(processScreenTime(j.tauMain, DEFAULT_TEMPO.junction.slow)).toBeLessThan(2)
    const b = evaluateBipolar(BIPOLAR_INITIAL, C, { quick: true })
    expect(b.tauMain * DEFAULT_TEMPO.bipolar.slow).toBeGreaterThan(0.2)
    expect(b.tauMain * DEFAULT_TEMPO.bipolar.slow).toBeLessThan(0.7)
    const m = evaluateMosfet(MOSFET_INITIAL, C, { quick: true })
    expect(m.tauMain * DEFAULT_TEMPO.mosfet.slow).toBeGreaterThan(0.2)
    expect(m.tauMain * DEFAULT_TEMPO.mosfet.slow).toBeLessThan(0.7)
  })
})
