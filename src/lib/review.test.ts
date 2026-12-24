import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it, vi } from 'vitest'

import { ConstantsSettings } from '@/components/constants-settings'
import { Chart } from '@/components/chart'
import { guideSteps } from '@/components/guide'
import { DEFAULTS as C, DEF, sameChanges, validChanges, withChanges, type Material } from '@/lib/constants'
import type { Palette } from '@/lib/draw/common'
import { lerpFrame, type Frame } from '@/lib/frame'
import { drawBands, fieldCurve } from '@/lib/draw/lens'
import { formatInput, formatNumber, formatPrefixed, formatQuantity, formatTrim, parseNumber } from '@/lib/format'
import { fillFormula, FORMULAS, mosfetFormulas, shownFormula } from '@/lib/formulas'
import { MIRROR, shownQuantity } from '@/lib/quantities'
import { effectText, m } from '@/i18n'
import { EFFECTS, mirroredTexts } from '@/lib/effects'
import { de, en } from '@/messages'
import { allowed, restrict, within } from '@/lib/limits'
import { diffusionAtFrequency } from '@/lib/physics/devices'
import * as diffusion from '@/lib/physics/diffusion'
import { gradedGrid, makeGrid } from '@/lib/physics/diffusion'
import { MODELS } from '@/lib/models'
import { reanchor } from '@/lib/particles'
import { junctionPlan, mosfetPlan } from '@/lib/plans'
import { BIPOLAR_INITIAL, evaluateBipolar } from '@/lib/sims/bipolar'
import { CRYSTAL_INITIAL, detectCrystal, evaluateCrystal } from '@/lib/sims/crystal'
import { detectJunction, evaluateJunction, JUNCTION_INITIAL } from '@/lib/sims/junction'
import { capacitanceCurve, detectMosfet, evaluateMosfet, MOSFET_INITIAL, type MosfetParams } from '@/lib/sims/mosfet'
import { crystalTransient, junctionTransient } from '@/lib/transient'
import { fromHash, toHash } from '@/lib/url'
import { bipolarFrame, junctionFrame, mosfetFrame } from '@/lib/view'
import { JUNCTION_INITIAL as J0 } from '@/lib/sims/junction'
import { mosfetUI } from '@/sims/mosfet'
import { bipolarUI, currentParts } from '@/sims/bipolar'
import { crystalUI } from '@/sims/crystal'
import { PARAMS } from '@/lib/params'
import { PRESETS } from '@/lib/presets'
import type { Sim } from '@/lib/sims'
import { axisCore, CASE_COLORS, cellEdges, computeMap, fillFromCoarse, FORBIDDEN, HATCHED, labelSpots, mapCell, mapOrder, NX, NY, stepAxis, type Dot, type LabelSpot } from '@/lib/mapgrid'
import { badgeFormula, type Params, type SimUI } from '@/sims/types'
import type { ChartSpec } from '@/lib/chart'
import { junctionUI } from '@/sims/junction'
import { computeStored } from '@/lib/stored'
import { makeProcess, zoneProgress } from '@/lib/process'
import { expectRel } from '@/lib/test-utils'
import { effectsMirroredDe, effectsMirroredEn } from '@/texts/effects'
import { TransientChart } from '@/components/measurement'

const finite = (a: ArrayLike<number>) => Array.from(a).every(Number.isFinite)
const monotonic = (a: ArrayLike<number>) => Array.from(a).every((v, i, arr) => i === 0 || v >= arr[i - 1])

describe('reading and showing numbers', () => {
  it('reads "100" as a hundred, not as 10⁰', () => {
    expect(parseNumber('100')).toBe(100)
    expect(parseNumber('1000')).toBe(1000)
    expect(parseNumber('105')).toBe(105)
    expect(parseNumber('-100')).toBe(-100)
    expect(parseNumber('1 000')).toBe(1000)
    expect(parseNumber('0,00105')).toBe(0.00105)
  })
  it('reads powers of ten only with ^, a times sign or superscripts, and exactly', () => {
    expect(parseNumber('4,5e14')).toBe(4.5e14)
    expect(parseNumber('4,5·10^14')).toBe(4.5e14)
    expect(parseNumber('4,5×10¹⁴')).toBe(4.5e14)
    expect(parseNumber('10^14')).toBe(1e14)
    expect(parseNumber('10⁻⁵')).toBe(1e-5)
    expect(parseNumber('−10³')).toBe(-1000)
    expect(parseNumber('10')).toBe(10)
  })
  it('writes European numbers whatever the language and never cuts zeros off thousands', () => {
    expect(formatTrim(1000)).toBe('1\u202f000')
    expect(formatTrim(1500)).toBe('1\u202f500')
    expect(formatTrim(1.5)).toBe('1,5')
    expect(formatNumber(0.5)).toBe('0,500')
    expect(formatPrefixed(50000)).toBe('50k')
    expect(formatPrefixed(2500)).toBe('2,5k')
  })
  it('keeps the decimals above 1 000 when more digits are asked for', () => {
    expect(formatNumber(1234.5, 6)).toBe('1 234,50')
    expect(formatNumber(1234)).toBe('1 230')
  })
  it('fills the input field so that it reads back as the same number', () => {
    for (const v of [1e18, 4.5e14, 1e-4, 1000, 0.03, -16, 300, 9.9996e20]) {
      expect(parseNumber(formatInput(v))).toBeCloseTo(v, -Math.floor(Math.log10(Math.abs(v))) + 3)
    }
    expect(formatInput(1e18)).toBe('1e18')
    expect(formatInput(4.5e14)).toBe('4,5e14')
  })
})

describe('link and stored constants', () => {
  const initials = { crystal: CRYSTAL_INITIAL, junction: JUNCTION_INITIAL, bipolar: BIPOLAR_INITIAL, mosfet: MOSFET_INITIAL } as Record<string, Record<string, unknown>>
  it('returns parameters and constants exactly, even when the exponent ends in 0', () => {
    const params = { ...JUNCTION_INITIAL, NA: 1.23456789e18, U: -6.60691e-10, Wp: 0.0123456789 }
    const constants = { c: 2.99792458e10, NTunnel: 1.23456e20 }
    const back = fromHash(toHash('junction', params, 'bands', constants), initials as never)
    expect(back?.params).toEqual(params)
    expect(back?.constants).toEqual(constants)
  })
  it('checks voltages against the slider of the material and constants in the link, dopings against "none" or the range', () => {
    expect(fromHash('#sim=junction&material=Si&U=3.5', initials as never)?.params.U).toBe(J0.U)
    expect(fromHash('#sim=junction&material=GaN&U=3.5', initials as never)?.params.U).toBe(3.5)
    expect(fromHash('#sim=junction&material=GaN&U=5.25&c.Wg_GaN=5', initials as never)?.params.U).toBe(5.25)
    expect(fromHash('#sim=junction&U=-16', initials as never)?.params.U).toBe(-16)
    expect(fromHash('#sim=crystal&ND=1', initials as never)?.params.ND).toBe(CRYSTAL_INITIAL.ND)
    expect(fromHash('#sim=crystal&ND=0', initials as never)?.params.ND).toBe(0)
  })
  it('recognises its own link after a reload by the same constants, ignoring invalid and default entries', () => {
    expect(sameChanges({ c: 3e10 }, { c: 3e10 })).toBe(true)
    expect(sameChanges({ c: 3e10 }, {})).toBe(false)
    expect(sameChanges({ c: DEF.c.value, foo: 1 }, {})).toBe(true)
    expect(validChanges({ c: null, q: 'x', NTunnel: 1e19 } as never)).toEqual({ NTunnel: 1e19 })
  })
})

describe('formula behind a value', () => {
  it('fills in only the quantities of the legend, U_{th} keeps its subscript', () => {
    const sub = fillFormula(FORMULAS.Uth, (k) => (k === 'Ut0' ? '0{,}5' : '1'))
    expect(sub).toContain('U_{th}')
    expect(sub).toContain('0{,}5')
  })
  it('every template names exactly the quantities of its legend', () => {
    for (const [name, f] of Object.entries(FORMULAS)) {
      const vars = f.vars.map((v) => v.key)
      const used = [...f.sub.matchAll(/\{([A-Za-z0-9_]+)\}/g)].map((x) => x[1]).filter((k) => vars.includes(k))
      expect(new Set(used), name).toEqual(new Set(vars))
    }
  })
  it('negative numbers stand in brackets after an operator ("j_B + (−139)"), or the formula would read "+ −139"', () => {
    const states: [SimUI<never>, Params[]][] = [
      [crystalUI, [{}, { ND: 0, NA: 1e16, U: -1 }, { U: -1, light: 0.5 }]],
      [junctionUI, [{ U: -5 }, { U: 0.6 }, { U: -2, light: 0.6 }, { U: -4, metal: true, light: 0.5 }, { U: 0.3, metal: true }]],
      [bipolarUI, [{}, { UBE: -1 }, { type: 'pnp' }, { type: 'pnp', UBE: -1 }, { UBE: 0.65, UCE: -1 }]],
      [mosfetUI, (['nfet', 'pfet'] as const).flatMap((type) => [{ type }, { type, UGS: -1 }, { type, UDS: -0.4 }, { type, UDS: -0.4, UGS: -1 }, { type, UBS: -1, NK: 1e18 }])],
    ] as never
    let negative = 0
    for (const [ui, list] of states)
      for (const p of list) {
        const params = { ...ui.initial, ...p }
        const s = ui.evaluate(params, C)
        const v = ui.values(s, C)
        const mirrored = params.type === 'pnp' || params.type === 'pfet'
        for (const key of [...ui.rows(s).map((r) => r.formula), ...ui.badges.map((b) => badgeFormula(b, params, s))]) {
          const sub = fillFormula(shownFormula(key, mirrored)!, (k) => {
            if (v[k] < 0) negative++
            return v[k] < 0 ? '-1' : '1'
          })
          expect(sub, `${key} ${JSON.stringify(p)}`).not.toMatch(/([+-]|\\cdot)\s*-/)
        }
      }
    expect(negative).toBeGreaterThan(20)
  })
})

describe('models at the edges of their range', () => {
  it('Schottky: finite quasi-Fermi levels, in the metal both are its Fermi level', () => {
    for (const U of [0.2, 0, -16]) {
      const s = evaluateJunction({ ...JUNCTION_INITIAL, metal: true, U }, C)
      const pr = s.profiles!
      expect(finite(pr.WFn) && finite(pr.WFp), `U = ${U}`).toBe(true)
      expect(pr.WFn[0]).toBe(pr.WFp[0])
    }
  })
  it('Schottky: fewer electrons and more holes towards the metal (n·p stays)', () => {
    const s = evaluateJunction({ ...JUNCTION_INITIAL, metal: true, ND: 1e16, U: 0.25 }, C)
    const pr = s.profiles!
    const i0 = pr.x.findIndex((x) => x >= s.params.Wp)
    expect(pr.p[i0]).toBeGreaterThan(pr.p[i0 + 100])
    expect(pr.n[i0]).toBeLessThan(pr.n[i0 + 100])
  })
  it('the band lens draws a Schottky diode in finitely many steps', () => {
    let calls = 0
    const ctx = new Proxy({} as CanvasRenderingContext2D, {
      get: (_t, key) => (key === 'measureText' ? () => ({ width: 10 }) : () => void calls++),
      set: () => true,
    })
    const pal = new Proxy({} as Palette, { get: () => '#000000' })
    const s = evaluateJunction({ ...JUNCTION_INITIAL, metal: true }, C)
    drawBands(ctx, pal, { W: 600, H: 300, frame: junctionFrame(s), shadows: [], edges: [], readhead: null, dots: [], axes: { x: 'x', y: 'W', fmt: String } } as never)
    expect(calls).toBeLessThan(1e5)
  })
  it('punch-through: the depletion zone ends at the contacts and the picture stays ordered', () => {
    for (const p of [{ NA: 1e14, ND: 1e19, Wp: 0.1e-4, U: -16 }, { NA: 1e19, ND: 1e14, Wn: 0.1e-4, U: -16 }, { ND: 1e14, Wn: 1e-4, U: 0 }]) {
      const s = evaluateJunction({ ...JUNCTION_INITIAL, ...p }, C)
      const fr = junctionFrame(s)
      expect(monotonic(s.profiles!.x), JSON.stringify(p)).toBe(true)
      for (const z of fr.zones) expect(z.x1 >= z.x0 && z.x0 >= 0 && z.x1 <= s.params.Wp + s.params.Wn + 1e-12, JSON.stringify(p)).toBe(true)
      expect(finite(s.profiles!.WFn) && finite(s.profiles!.WFp)).toBe(true)
    }
    const b = evaluateBipolar({ ...BIPOLAR_INITIAL, NC: 1e14, WC: 0.1e-4, UCE: 10 }, C)
    expect(monotonic(b.profiles!.x)).toBe(true)
    for (const z of bipolarFrame(b).zones) expect(z.x1 >= z.x0).toBe(true)
  })
  it('transistor in reverse far into forward bias (U_CE = −2 V): finite currents, and U_BE controls next to nothing', () => {
    const at = (UBE: number, UCE = -2) => evaluateBipolar({ ...BIPOLAR_INITIAL, UBE, UCE }, C)
    for (const UBE of [0, 0.3, 0.65]) {
      const s = at(UBE)
      expect(Math.abs(s.j.C)).toBeLessThan(1e4)
      expect(s.j.E).toBeLessThan(0)
      // the emitter only collects: its junction blocks compared with the one at the collector, so g_m all but vanishes
      expect(Math.abs(s.gm)).toBeLessThan(0.05 * at(0.65, 5).gm)
      expect(bipolarUI.chart('betaF', s, s.params as never, C, { log: true }).note).toBe(m.noGain)
    }
  })
  it('MOSFET: a cross-section without NaN even when the drain is forward biased', () => {
    const s = evaluateMosfet({ ...MOSFET_INITIAL, UDS: -1, UBS: 0, cut: 1 }, C)
    expect(finite(s.cross!.y) && finite(s.cross!.WL)).toBe(true)
  })
  it('MOSFET: the substrate diode follows the diode equation at small voltages too, without a drop over its resistance', () => {
    const small = evaluateMosfet({ ...MOSFET_INITIAL, UBS: 0.05 }, C).IBS
    const larger = evaluateMosfet({ ...MOSFET_INITIAL, UBS: 0.1 }, C).IBS
    const UT = evaluateMosfet(MOSFET_INITIAL, C).mat.UT
    expect(larger / small).toBeCloseTo(Math.expm1(0.1 / UT) / Math.expm1(0.05 / UT), 2)
  })
  it('semiconductor: with U > 0 the bands rise to the right (E = U/l points to the right)', () => {
    const s = evaluateCrystal({ ...CRYSTAL_INITIAL, U: 5 }, C)
    const pr = s.profiles!
    expect(pr.WL[pr.WL.length - 1]).toBeGreaterThan(pr.WL[0])
    expect(s.E).toBeGreaterThan(0)
  })
  it('semiconductor: the bands tilt by less than W_g, or the band gap would be lost at 20 V', () => {
    for (const U of [-20, 20]) {
      const s = evaluateCrystal({ ...CRYSTAL_INITIAL, U }, C)
      const { WL } = s.profiles!
      expect(Math.abs(WL[WL.length - 1] - WL[0])).toBeLessThan(s.mat.Wg)
    }
  })
  it('Schottky in reverse: W_Fn and W_Fp lie U_j apart in the depletion zone, though p_n0 + p′ cancels to 0', () => {
    const s = evaluateJunction({ ...JUNCTION_INITIAL, metal: true, U: -5 }, C)
    const pr = s.profiles!
    const inside = Array.from(pr.x.keys()).filter((i) => pr.x[i] > s.params.Wp && pr.x[i] < s.params.Wp + s.wn)
    expect(inside.length).toBeGreaterThan(10)
    for (const i of inside) expect(pr.WFn[i] - pr.WFp[i]).toBeCloseTo(s.Uj, 2)
  })
  it('tunnel diode: the differential conductance is negative on its falling branch', () => {
    const at = (U: number) => evaluateJunction({ ...JUNCTION_INITIAL, NA: 1e19, ND: 1e19, U }, C).gd
    expect(at(0.05)).toBeGreaterThan(0)
    expect(at(0.2)).toBeLessThan(0)
  })
  it('U_P and c_T keep their sign, and the exponents b and x_M stay above 0', () => {
    expect(DEF.UP.min).toBeGreaterThan(0)
    expect(DEF.cT.max).toBeLessThan(0)
    for (const key of ['bN', 'bP', 'expAval']) expect(DEF[key].min, key).toBeGreaterThan(0)
    expect(withChanges({ UP: 0 }).UP).toBe(DEF.UP.value)
  })
})

describe('processes in time', () => {
  const J = (p: Record<string, unknown>) => evaluateJunction({ ...JUNCTION_INITIAL, ...p }, C)
  it('light on: the current ends at the steady state (photocurrent not counted twice)', () => {
    const to = J({ light: 1 })
    const tr = junctionTransient(J({}), to, C)
    expect(tr.j[tr.j.length - 1] / to.j.total).toBeCloseTo(1, 1)
  })
  it('switching to reverse: no density below 0, the current ends near the steady state', () => {
    for (const [a, b] of [[0.75, -1], [0.8, -0.1]]) {
      const from = J({ U: a })
      const to = J({ U: b })
      const tr = junctionTransient(from, to, C)
      for (const side of ['p', 'n'] as const) {
        const floor = -to[side].minor0 * (1 + 1e-6)
        let low = Infinity
        for (const snap of tr.snaps[side]) for (const v of snap) if (v < low) low = v
        expect(low, side).toBeGreaterThanOrEqual(floor)
      }
      expect(Number.isFinite(tr.ts)).toBe(true)
      expect(Math.abs(tr.j[tr.j.length - 1] / to.j.total - 1)).toBeLessThan(0.2)
    }
  })
  it('semiconductor: even a long, highly doped bar computes its process quickly', () => {
    const p = { ...CRYSTAL_INITIAL, length: 0.1, ND: 1e19, tau0: 10e-9 }
    // counts the work, not the time, which depends on the machine: 600 steps on at most 4000 intervals
    const run = vi.spyOn(diffusion, 'diffusionStep')
    try {
      crystalTransient(evaluateCrystal(p, C), evaluateCrystal({ ...p, light: 1 }, C), C)
      const points = run.mock.calls.reduce((n, [x]) => n + x.length, 0)
      expect(points).toBeGreaterThan(600 * 400)
      expect(points).toBeLessThanOrEqual(600 * 4001)
    } finally {
      run.mockRestore()
    }
  })
})

describe('particles', () => {
  it('while particle time stands still, epochs do not pile up with every change', () => {
    const s1 = evaluateMosfet({ ...MOSFET_INITIAL, UGS: 1 }, C)
    const s2 = evaluateMosfet({ ...MOSFET_INITIAL, UGS: 1.5 }, C)
    let an = reanchor(null, mosfetPlan(s1, mosfetFrame(s1)), 3)
    for (let i = 0; i < 200; i++) {
      const s = i % 2 ? s1 : s2
      an = reanchor(an, mosfetPlan(s, mosfetFrame(s)), 3, true)
    }
    for (const a of Object.values(an.anchors)) expect(a.epochs.length).toBeLessThan(5)
  })
  it('the accumulation holes are always in the plan, or they would come out of nowhere', () => {
    const acc = evaluateMosfet({ ...MOSFET_INITIAL, UGS: -2 }, C)
    const inv = evaluateMosfet({ ...MOSFET_INITIAL, UGS: 1 }, C)
    expect(mosfetPlan(acc, mosfetFrame(acc)).pops.find((p) => p.id === 'acc')?.count).toBeGreaterThan(0)
    expect(mosfetPlan(inv, mosfetFrame(inv)).pops.find((p) => p.id === 'acc')?.count).toBe(0)
  })
})

describe('profiles, zones and grids', () => {
  const span = (a: Float64Array) => [Math.min(...a), Math.max(...a)]
  it('transistor: the quasi-Fermi levels stay near the bands in every operation', () => {
    for (const p of [{}, { type: 'pnp' as const }, { UBE: -1 }, { UCE: -2 }, { UCE: 0 }]) {
      const s = evaluateBipolar({ ...BIPOLAR_INITIAL, ...p }, C)
      const pr = s.profiles!
      const [lo, hi] = [span(pr.WV)[0], span(pr.WL)[1]]
      for (const f of [pr.WFn, pr.WFp]) {
        const [a, b] = span(f)
        expect(a, JSON.stringify(p)).toBeGreaterThan(lo - 0.5)
        expect(b, JSON.stringify(p)).toBeLessThan(hi + 0.5)
      }
      expect(Math.min(...pr.n, ...pr.p), JSON.stringify(p)).toBeGreaterThanOrEqual(0)
    }
  })
  it('transistor: profiles and zones ascend when the base-emitter zone reaches across the base', () => {
    const s = evaluateBipolar({ ...BIPOLAR_INITIAL, NB: 1e15, WB: 0.2e-4, UBE: 0, UCE: 5 }, C)
    expect(monotonic(s.profiles!.x)).toBe(true)
    for (const z of s.zones) expect(z.to).toBeGreaterThanOrEqual(z.from)
    for (const z of bipolarFrame(s).zones) expect(z.x1).toBeGreaterThanOrEqual(z.x0)
  })
  it('MOSFET along the channel: W_Fn follows U_BS as in the cross-section and stays near W_L in strong inversion', () => {
    const s = evaluateMosfet({ ...MOSFET_INITIAL, UGS: 2, UBS: -2 }, C)
    expect(s.profiles!.WFn[0]).toBeCloseTo(-2, 6)
    expect(Math.abs(s.profiles!.WFn[0] - s.profiles!.WL[0])).toBeLessThan(0.3)
  })
  it('Schottky: the current does not depend on the hidden N_A', () => {
    const at = (NA: number) => evaluateJunction({ ...JUNCTION_INITIAL, metal: true, ND: 1e16, NA, U: 1 }, C, { quick: true }).j.total
    expect(at(1e19) / at(1e14)).toBeCloseTo(1, 9)
  })
  it('grids end exactly at the contact', () => {
    for (const len of [27.819e-4, 3.3e-4, 0.1]) {
      const x = makeGrid(len, len / 50)
      expect(x[x.length - 1]).toBe(len)
      const g = gradedGrid(len, len / 1e5)
      expect(g[g.length - 1]).toBe(len)
    }
  })
  it('map of the semiconductor: the quick computation finds the same case', () => {
    const p = { ...CRYSTAL_INITIAL, ND: 1e16, length: 203e-4, tau0: 74e-6, light: 0.2, lamp: 0.92 }
    const full = evaluateCrystal(p, C)
    const quick = evaluateCrystal(p, C, { quick: true })
    expect(detectCrystal(quick, C).case).toBe(detectCrystal(full, C).case)
    expect(quick.maxExcess / full.maxExcess).toBeGreaterThan(0.5)
    expect(quick.maxExcess / full.maxExcess).toBeLessThan(2)
  })
  it('pFET: the numbers filled into the formulas carry the same signs as the values', () => {
    const s = evaluateMosfet({ ...MOSFET_INITIAL, type: 'pfet' }, C)
    const v = mosfetUI.values(s, C)
    const f = mosfetFormulas(s)
    expect(f.UDSsat).toBe('UDSsatP')
    expect(Math.min(v.UGS - v.Uth, 0)).toBeCloseTo(s.sign * s.UDSsat, 9)
    expect(v.Uth).toBeLessThan(0)
    expect(f.ID).toBe('IDP')
  })
})

describe('picture and processes', () => {
  it('pFET: the read head shows holes at the surface and a negative ψ_s', () => {
    const s = evaluateMosfet({ ...MOSFET_INITIAL, type: 'pfet', UGS: 2 }, C)
    const r = Object.fromEntries(mosfetUI.readout(s, mosfetFrame(s), 0.5, 'cross').map((x) => [x.q, x.v]))
    expect(r['ψ_s']).toBeLessThan(0)
    expect(r.p).toBeGreaterThan(r.n)
  })
  it('MOSFET: a finite main time below the threshold too, or switching off would jump', () => {
    const s = evaluateMosfet({ ...MOSFET_INITIAL, UGS: 0 }, C)
    expect(s.tauMain).toBeGreaterThan(0)
    expect(Number.isFinite(s.tauMain)).toBe(true)
  })
  it('transistor: a neutral base stays visible', () => {
    const s = evaluateBipolar({ ...BIPOLAR_INITIAL, NC: 1e18, UCE: 10 }, C)
    expect(s.punch).toBe(false)
    const z = bipolarFrame(s).zones
    expect(z[2].u1 - z[2].u0).toBeGreaterThan(0.02)
  })
  it('punched-through transistor: the edge on screen splits the depletion zone like the real one', () => {
    const s = evaluateBipolar({ ...BIPOLAR_INITIAL, NE: 1.2e18, WE: 2.1e-4, NB: 1e15, WB: 0.088e-4, NC: 5.7e16, WC: 300e-4, UBE: 0.62, UCE: 10 }, C)
    expect(s.punch).toBe(true)
    const z = bipolarFrame(s).zones
    const shareX = (z[1].x1 - z[1].x0) / (z[3].x1 - z[1].x0)
    const shareU = (z[1].u1 - z[1].u0) / (z[3].u1 - z[1].u0)
    expect(Math.abs(shareX - shareU)).toBeLessThan(0.05)
  })
  it('no stored process for the Schottky diode or for a lamp without light', () => {
    const a = evaluateJunction({ ...JUNCTION_INITIAL, metal: true, U: 0.3 }, C)
    const b = evaluateJunction({ ...JUNCTION_INITIAL, metal: true, U: -5 }, C)
    expect(junctionUI.stored!.needed(a, b)).toBe(false)
    const c = evaluateJunction({ ...JUNCTION_INITIAL, U: -2, lamp: 0.2 }, C)
    const d = evaluateJunction({ ...JUNCTION_INITIAL, U: -2, lamp: 0.7 }, C)
    expect(junctionUI.stored!.needed(c, d)).toBe(false)
    expect(junctionUI.stored!.needed(c, evaluateJunction({ ...JUNCTION_INITIAL, U: 0.6 }, C))).toBe(true)
  })
})

describe('pnp and pFET: mirrored symbols', () => {
  const carrier = /j_\{n|L_n|D_n|\\mu_n|\\tau_n|N_A|U_\{GS\}-U_\{th\}/
  it('every formula with electron symbols has a mirrored version without them', () => {
    for (const [key, f] of Object.entries(FORMULAS)) {
      if (!carrier.test(f.tex)) continue
      if (['UD', 'w', 'wS', 'EmaxReach', 'j', 'js', 'Dn', 'Ln', 'n0p', 'pMaj', 'nMaj', 'sigma', 'jCrystal', 'jEparts', 'ID', 'UDSsat', 'UDSsatP'].includes(key)) continue
      expect(f.mirror, key).toBeDefined()
      if (key !== 'Bshort') expect(carrier.test(f.mirror!.tex), key).toBe(false)
      else expect(f.mirror!.tex).not.toBe(f.tex)
    }
  })
  it('every quantity has a counterpart and back', () => {
    for (const [a, b] of Object.entries(MIRROR)) expect(MIRROR[b!], a).toBe(a)
    expect(shownQuantity('jnE', true)).toBe('jpE')
    expect(shownQuantity('NSub', true)).toBe('NSubD')
    expect(shownQuantity('jnE', false)).toBe('jnE')
  })
  it('the formula behind a value shows L_p and j_pE for the pnp', () => {
    expect(shownFormula('LB', true)!.tex).toContain('L_p')
    expect(shownFormula('gamma', true)!.tex).toContain('j_{pE}')
    expect(shownFormula('gamma', false)!.tex).toContain('j_{nE}')
    expect(shownFormula('gmSatRev', true)!.tex).toContain('-K')
  })
  it('effect texts: holes for the pnp, N_D for the pFET', () => {
    expect(effectText('bipolar', 'active', true)!.text).toMatch(/Löcher|holes/)
    expect(effectText('bipolar', 'active', false)!.text).toMatch(/Elektronen|electrons/)
    expect(effectText('mosfet', 'substrate', true)!.text).toContain('N_D')
  })
  it('semiconductor with mostly acceptors: the texts name holes, acceptors and p instead of n', () => {
    expect(mirroredTexts('crystal', { ...CRYSTAL_INITIAL, ND: 0, NA: 1e16 })).toBe(true)
    expect(mirroredTexts('crystal', { ...CRYSTAL_INITIAL })).toBe(false)
    expect(mirroredTexts('bipolar', { ...BIPOLAR_INITIAL, type: 'pnp' })).toBe(true)
    expect(mirroredTexts('mosfet', { ...MOSFET_INITIAL })).toBe(false)
    // in the junction acceptors always prevail on one side: nothing to mirror
    expect(mirroredTexts('junction', { ...JUNCTION_INITIAL })).toBe(false)
    for (const t of [de, en]) {
      expect(t.effects['crystal.freezeout'].text).toMatch(/sinkender Temperatur rückt W_F zum Donatorniveau|temperature falls, W_F moves to the donor level/)
      expect(t.effectsMirrored['crystal.freezeout']).toMatch(/sinkender Temperatur rückt W_F zum Akzeptorniveau|temperature falls, W_F moves to the acceptor level/)
      expect(t.effectsMirrored['crystal.exhaustion']).toContain('p ≈ N_A')
      expect(t.effectsMirrored['crystal.ptc']).toMatch(/bleibt p|p stays/)
    }
  })
})

describe('freeze-out: where W_F lies', () => {
  /** distances of W_F and of the dopant level from the band edge of the majority carriers */
  const at = (material: 'Si' | 'Ge' | 'GaAs', type: 'n' | 'p', other: number, T: number) => {
    const [ND, NA] = type === 'n' ? [1e16, other] : [other, 1e16]
    const s = evaluateCrystal({ ...CRYSTAL_INITIAL, material, ND, NA, T }, C, { profiles: false })
    return { WF: type === 'n' ? s.mat.Wg - s.eq.eta : s.eq.eta, level: type === 'n' ? s.eq.dWD : s.eq.dWA, case: detectCrystal(s, C).case }
  }
  it('as it gets colder W_F moves to the dopant level, and lies between level and band only without the other doping, never when freeze-out begins', () => {
    for (const type of ['n', 'p'] as const) {
      const start = at('Si', type, 0, 80)
      expect(start.case).toBe('freezeout')
      expect(start.WF).toBeGreaterThan(start.level)
      for (const material of ['Si', 'Ge', 'GaAs'] as const) {
        const pure = at(material, type, 0, 5)
        expect(pure.WF, `${material} ${type}`).toBeGreaterThan(0)
        expect(pure.WF, `${material} ${type}`).toBeLessThan(pure.level)
        const both = at(material, type, 5e15, 5)
        expect(Math.abs(both.WF - both.level) / both.level, `${material} ${type}`).toBeLessThan(0.12)
      }
    }
  })
})

describe('semiconductor: charts and readings', () => {
  const at = (p: object) => evaluateCrystal({ ...CRYSTAL_INITIAL, ...p }, C)
  const chart = (key: string, p: object) => {
    const s = at(p)
    return crystalUI.chart(key, s, s.params as never, C, { log: true })
  }
  it('density over T shows the majority carriers: p with its plateau for a p-type semiconductor', () => {
    const p = chart('densityT', { ND: 0, NA: 1e16 })
    expect(p.series[0].label).toBe('p')
    // the axis also serves the shadows, which show their own majority carriers: n and p
    expect(p.y.label).toMatch(/ n, p in cm⁻³$/)
    expect(chart('densityT', {}).y.label).toBe(p.y.label)
    expect(p.point!.y / 1e16).toBeCloseTo(1, 1)
    expect(p.description).toContain('p = ')
    expect(chart('densityT', {}).series[0].label).toBe('n')
  })
  it('with light, densities and curves are named what they are: equilibrium, without light', () => {
    expect(crystalUI.rows(at({ light: 0.5 })).map((r) => r.quantity)).toEqual(['n0', 'p0', 'ni'])
    expect(crystalUI.rows(at({})).map((r) => r.quantity)).toEqual(['n', 'p', 'ni'])
    for (const key of ['densityT', 'sigmaT']) {
      expect(chart(key, { light: 0.5 }).note).toBe(m.withoutLight)
      expect(chart(key, { light: 0.5 }).description).toContain(m.withoutLight)
      expect(chart(key, {}).note).toBeUndefined()
    }
  })
  it('SiO₂: fixed axes, no invented values and no formula with 0²/0', () => {
    for (const key of ['densityT', 'sigmaT', 'drift', 'mobility']) {
      const spec = chart(key, { material: 'SiO2', U: 5 })
      expect(spec.y.min, key).toBeGreaterThan(0)
      expect(spec.y.max, key).toBeGreaterThan(spec.y.min!)
      expect(Math.max(...spec.series.flatMap((s) => s.y)), key).toBe(0)
    }
    expect(crystalUI.rows(at({ material: 'SiO2' })).map((r) => r.formula)).toEqual(['nMaj', 'pMaj', 'ni'])
  })
})

describe('Schottky diode', () => {
  const at = (U: number) => evaluateJunction({ ...JUNCTION_INITIAL, metal: true, ND: 1e16, U }, C)
  it('the electrons over the barrier carry the current, the holes only a tiny part', () => {
    const s = at(0.4)
    expect(s.j.therm / s.j.total).toBeGreaterThan(0.99)
    expect(s.j.diffN).toBeGreaterThan(0)
    expect(s.j.diffN / s.j.therm).toBeLessThan(1e-3)
  })
  it('the particles show electrons running into the metal (in reverse out of it) and no visible recombination', () => {
    for (const U of [0.4, -5]) {
      const s = at(U)
      const plan = junctionPlan(s, junctionFrame(s))
      const therm = plan.streams.find((x) => x.id === 'therm')!
      expect(therm.count, String(U)).toBeGreaterThan(5)
      const legs = therm.legs(0)
      expect(legs.map((l) => l.kind)).toEqual(['e'])
      const end = legs[0].path[legs[0].path.length - 1].u
      expect(U > 0 ? end < 0.5 : end > 0.9).toBe(true)
      for (const id of ['injN', 'rlz', 'gen']) expect(plan.streams.find((x) => x.id === id)?.count ?? 0, `${U} ${id}`).toBeLessThan(0.5)
    }
  })
})

describe('current lens in every operation', () => {
  const parts = (p: object) => currentParts(evaluateBipolar({ ...BIPOLAR_INITIAL, ...p }, C))
  it('active: ① prevails, cut off: ④, inverse: mirrored with ② into the lightly doped collector', () => {
    expect(parts({}).inverse).toBe(false)
    expect(parts({}).parts.one).toBeGreaterThan(0.9)
    expect(parts({ UBE: 0 }).parts.four).toBeGreaterThan(0.99)
    expect(parts({ UBE: 0 }).parts.one).toBeLessThan(0.01)
    const inv = parts({ UBE: 0, UCE: -0.65 })
    expect(inv.inverse).toBe(true)
    expect(inv.parts.two).toBeGreaterThan(inv.parts.one)
    for (const p of [{}, { UBE: 0 }, { UCE: 0.1 }, { UBE: 0, UCE: -0.65 }, { UCE: -2 }, { type: 'pnp' }])
      for (const v of Object.values(parts(p).parts)) expect(v >= 0 && v <= 1, JSON.stringify(p)).toBe(true)
  })
})

/** a canvas that records texts and lines with their colour (px in the lens) */
function recorder() {
  const texts: { t: string; x: number; y: number; color: string }[] = []
  const halos: { t: string; x: number; y: number }[] = []
  const lines: { color: string; pts: [number, number][] }[] = []
  const props: Record<string, unknown> = {}
  let pts: [number, number][] = []
  const calls: Record<string, unknown> = {
    measureText: (t: string) => ({ width: 7 * t.length }),
    beginPath: () => (pts = []),
    moveTo: (x: number, y: number) => pts.push([x, y]),
    lineTo: (x: number, y: number) => pts.push([x, y]),
    stroke: () => lines.push({ color: String(props.strokeStyle), pts }),
    strokeText: (t: string, x: number, y: number) => halos.push({ t, x, y }),
    fillText: (t: string, x: number, y: number) => texts.push({ t, x, y, color: String(props.fillStyle) }),
  }
  const ctx = new Proxy(props, {
    get: (o, k: string) => calls[k] ?? o[k] ?? (() => undefined),
    set: (o, k: string, v) => {
      o[k] = v
      return true
    },
  }) as unknown as CanvasRenderingContext2D
  return { ctx, texts, lines, halos }
}

describe('lens: scales, peak values and shadows', () => {
  const names = new Proxy({} as Palette, { get: (_t, key) => (key === 'card' ? '#ffffff' : String(key)) })
  const lens = (ui: unknown, state: unknown, name: string, opts: { W?: number; H?: number; shadows?: { state: unknown; color: string }[] } = {}) => {
    const u = ui as { frame: (s: unknown) => Frame; drawLens: (l: unknown, s: unknown) => void }
    const r = recorder()
    const shadows = (opts.shadows ?? []).map((sh) => ({ ...sh, frame: u.frame(sh.state) }))
    u.drawLens({ ctx: r.ctx, pal: names, W: opts.W ?? 900, H: opts.H ?? 290, frame: u.frame(state), dots: [], shadows, lens: name, readhead: null }, state)
    return r
  }
  const peak = (a: ArrayLike<number>) => Math.max(...Array.from(a, Math.abs))
  const heights = (pts: [number, number][]) => pts.map((p) => p[1])

  it('ϱ and E enter the picture exactly, even where the highly doped side falls between two grid points', () => {
    const q = 1.602e-19
    for (const p of [{}, { U: 0.6 }, { U: -16 }, { NA: 1e19, ND: 1e16 }, { NA: 1e17, ND: 1e17 }, { ND: 1e14, Wn: 1e-4 }, { metal: true }]) {
      const s = evaluateJunction({ ...JUNCTION_INITIAL, ...p }, C)
      const bs = junctionFrame(s).blocks!
      expect(bs.length, JSON.stringify(p)).toBe('metal' in p ? 1 : 2)
      expectRel(peak(bs.map((b) => b.rho)), q * ('metal' in p ? s.params.ND : Math.max(s.params.NA, s.params.ND)), 1e-3)
      expectRel(peak(bs.map((b) => b.E0)), s.Emax, 1e-9)
      // neutral: the same charge on both sides, unless the zone reaches the contact
      if (!('metal' in p) && !s.reach) expectRel(-bs[0].rho * (bs[0].u1 - bs[0].u0), bs[1].rho * (bs[1].u1 - bs[1].u0), 1e-6)
    }
    for (const type of ['npn', 'pnp'] as const) {
      const s = evaluateBipolar({ ...BIPOLAR_INITIAL, type }, C)
      const bs = bipolarFrame(s).blocks!
      const sg = type === 'npn' ? 1 : -1
      expect(bs.map((b) => Math.sign(b.rho) * sg)).toEqual([1, -1, -1, 1])
      expectRel(peak(bs.map((b) => b.rho)), q * 1e19, 1e-3)
      // both sides meet at the junction with the same field, and the grid misses this peak
      for (const i of [0, 2]) expectRel(bs[i].E1, bs[i + 1].E0, 1e-6)
      expect(Math.sign(bs[0].E1)).toBe(sg)
      expect(peak(bs.map((b) => b.E1))).toBeGreaterThan(peak(bipolarFrame(s).E))
    }
  })
  it('transistor: the line of E also shows j·R in the neutral collector, like the readout', () => {
    for (const type of ['npn', 'pnp'] as const) {
      const f = bipolarFrame(evaluateBipolar({ ...BIPOLAR_INITIAL, type, UBE: 0.6, UCE: -1 }, C))
      const line = fieldCurve(f)
      const i = Math.round(0.9 * (f.u.length - 1))
      expect(Math.abs(f.E[i])).toBeGreaterThan(500)
      expect(line.v[line.u.indexOf(f.u[i])]).toBe(f.E[i])
      expect(monotonic(line.u)).toBe(true)
    }
  })
  it('transistor: equal currents have equal widths, so at U_CE = 0 ④ balances ①', () => {
    const s = evaluateBipolar({ ...BIPOLAR_INITIAL, UBE: 0.86, UCE: 0 }, C)
    const { one, four } = currentParts(s).parts
    expectRel(one, four, 0.1)
    const H = 290
    const ends: number[] = []
    const ctx = new Proxy({} as CanvasRenderingContext2D, {
      get: (_o, k) => (k === 'measureText' ? () => ({ width: 7 }) : (x: number, y: number) => void (k === 'lineTo' && x === 900 && ends.push(y))),
      set: () => true,
    })
    bipolarUI.drawLens({ ctx, pal: names, W: 900, H, frame: bipolarFrame(s), dots: [], shadows: [], lens: 'currents', readhead: null } as never, s)
    expectRel(ends[1] - ends[0], ends[2] - 0.8 * H, 0.1)
  })
  it('the blocks stay in ascending order, even when the base is punched through', () => {
    for (const p of [{ WB: 0.05e-4, NB: 1e15, UCE: 40 }, { WB: 0.05e-4, NB: 1e15, UBE: -2, UCE: 5 }, { WB: 0.3e-4, NB: 1e16, UCE: 40 }]) {
      const bs = bipolarFrame(evaluateBipolar({ ...BIPOLAR_INITIAL, ...p }, C)).blocks!
      expect(monotonic(bs.flatMap((b) => [b.u0, b.u1])), JSON.stringify(p)).toBe(true)
    }
  })
  it('during a process every block glides; when their number changes (metal), the new ones apply', () => {
    const f = (p: object) => junctionFrame(evaluateJunction({ ...JUNCTION_INITIAL, ...p }, C))
    const [a, b] = [f({}), f({ U: -5 })]
    const mid = lerpFrame(a, b, 0.25).blocks!
    mid.forEach((z, i) => {
      for (const k of ['u0', 'u1', 'rho', 'E0', 'E1'] as const) expect(z[k]).toBeCloseTo(0.75 * a.blocks![i][k] + 0.25 * b.blocks![i][k], 6)
    })
    const metal = f({ metal: true })
    expect(lerpFrame(a, metal, 0.5).blocks).toBe(metal.blocks)
  })
  it('field and charge: the peak value stands beside them, ϱ has shadows too, the narrow side stays visible', () => {
    const s = evaluateJunction(JUNCTION_INITIAL, C)
    const other = evaluateJunction({ ...JUNCTION_INITIAL, NA: 1e19, U: -2 }, C)
    const r = lens(junctionUI, s, 'field')
    const ts = r.texts.map((x) => x.t)
    for (const t of ['+0,16', '−0,16', '+10', '−10', '+0,73']) expect(ts, t).toContain(t)
    // the p side: a box 1.5 px wide that ends at the junction
    const box = r.lines.find((l) => l.color === 'el')!.pts.map((p) => p[0])
    expect(Math.max(...box) - Math.min(...box)).toBeCloseTo(1.5, 6)
    expect(Math.max(...box)).toBeCloseTo(0.42 * 900, 3)
    const sh = lens(junctionUI, s, 'field', { shadows: [{ state: other, color: 'teal' }] })
    // an outline for each side, plus E and φ; the scale includes the shadow
    expect(sh.lines.filter((l) => l.color === 'teal').length).toBe(4)
    expect(sh.texts.map((x) => x.t)).toContain('+1,6')
  })
  it('low lens: no two numbers overlap', () => {
    const cases = [
      [junctionUI, evaluateJunction(JUNCTION_INITIAL, C), 'field'],
      [junctionUI, evaluateJunction(JUNCTION_INITIAL, C), 'bands'],
      [mosfetUI, evaluateMosfet(MOSFET_INITIAL, C), 'cross'],
      [mosfetUI, evaluateMosfet(MOSFET_INITIAL, C), 'along'],
    ] as const
    for (const [ui, s, name] of cases)
      for (const H of [100, 136, 172, 200, 290]) {
        const ys = lens(ui, s, name, { W: 326, H })
          .texts.filter((x) => x.x === 322 && /^[+−]?[\d,]/.test(x.t))
          .map((x) => x.y)
          .sort((p, q) => p - q)
        for (let i = 1; i < ys.length; i++) expect(ys[i] - ys[i - 1], `${name} ${H}`).toBeGreaterThan(12)
      }
  })
  it('along the channel: without a channel Q_K lies at 0 and W_L is flat, at U_DS = 0 the true value is shown', () => {
    const off = lens(mosfetUI, evaluateMosfet({ ...MOSFET_INITIAL, UGS: 0 }, C), 'along')
    const y = heights(off.lines.find((l) => l.color === 'el')!.pts)
    // a row is 82.7 px high: the line lies in its lowest tenth
    expect(Math.min(...y)).toBeGreaterThan(24 + 2 * 82.6 - 12)
    const WL = heights(off.lines.filter((l) => l.color === 'fg').at(-1)!.pts)
    expect(Math.max(...WL) - Math.min(...WL)).toBeLessThan(0.1)
    const flat = lens(mosfetUI, evaluateMosfet({ ...MOSFET_INITIAL, UDS: 0 }, C), 'along').texts.map((x) => x.t)
    expect(flat).toContain('8,6·10⁻⁷')
    expect(flat.some((t) => /0,65/.test(t))).toBe(false)
    const on = lens(mosfetUI, evaluateMosfet(MOSFET_INITIAL, C), 'along').texts.map((x) => x.t)
    for (const t of ['1', '0', '8,6·10⁻⁷']) expect(on, t).toContain(t)
    // swapped source: U starts at 0, not at a rounding residue
    expect(lens(mosfetUI, evaluateMosfet({ ...MOSFET_INITIAL, UDS: -0.5 }, C), 'along').texts.some((x) => /⁻¹⁶/.test(x.t))).toBe(false)
  })
  it('along the channel: Q_K has the colour of the holes for the pFET', () => {
    const colors = (type: 'nfet' | 'pfet') => lens(mosfetUI, evaluateMosfet({ ...MOSFET_INITIAL, type }, C), 'along').lines.map((l) => l.color)
    expect(colors('nfet')).toContain('el')
    expect(colors('pfet')).toContain('ho')
    expect(colors('pfet')).not.toContain('el')
  })
  it('across the channel: shadows share the depth axis and reach the right edge, the depletion zone of a more highly doped substrate is narrower', () => {
    const [state, sh] = [1e16, 1e17].map((NA) => evaluateMosfet({ ...MOSFET_INITIAL, NA }, C))
    const r = lens(mosfetUI, state, 'cross', { shadows: [{ state: sh, color: 'teal' }] })
    // end of the depletion zone: from here on W_L has its last value
    const flatFrom = (pts: [number, number][]) => pts.find((p) => Math.abs(p[1] - pts[pts.length - 1][1]) < 0.1)![0] - 0.18 * 900
    const now = flatFrom(r.lines.filter((l) => l.color === 'fg' && l.pts.length > 5)[0].pts)
    const then = r.lines.filter((l) => l.color === 'teal')[0].pts
    expect(flatFrom(then) / now).toBeCloseTo(sh.cross!.wd / state.cross!.wd, 1)
    expect(then[then.length - 1][0]).toBe(900)
  })
  it('symbols are drawn in text colours, only the line carries the colour', () => {
    // n and p at the left edge (the n of n_i is on the right)
    const color = (r: ReturnType<typeof lens>, t: string, x?: number) => r.texts.find((q) => q.t === t && (x === undefined || q.x === x))?.color
    const s = evaluateJunction({ ...JUNCTION_INITIAL, U: 0.5 }, C)
    const dens = lens(junctionUI, s, 'densities')
    expect([color(dens, 'n', 6), color(dens, 'p', 6)]).toEqual(['fg', 'fg'])
    const bands = lens(junctionUI, s, 'bands')
    expect([color(bands, 'Fn'), color(bands, 'Fp')]).toEqual(['mutedFg', 'mutedFg'])
    expect(bands.texts.some((x) => x.color === 'fermi')).toBe(false)
  })
  it('bands: no band runs through W_Fn, W_Fp or a number, and where there is no room a halo keeps them readable', () => {
    const states: [unknown, unknown, string][] = [
      ...(['npn', 'pnp'] as const).flatMap((type) => [[0, 5], [0.65, 5], [0.65, 1], [0, 3]].map(([UBE, UCE]): [unknown, unknown, string] => [bipolarUI, evaluateBipolar({ ...BIPOLAR_INITIAL, type, UBE, UCE }, C), `${type} ${UBE} ${UCE}`])),
      ...[0, 0.5, -1, -5].map((U): [unknown, unknown, string] => [junctionUI, evaluateJunction({ ...JUNCTION_INITIAL, U }, C), `pn ${U}`]),
    ]
    for (const [ui, s, name] of states)
      for (const H of [170, 290, 500]) {
        const r = lens(ui, s, 'bands', { H })
        const bands = r.lines.filter((l) => l.color === 'fg' && l.pts.length > 5).map((l) => l.pts[l.pts.length - 1][1])
        const symbols = r.texts.filter((q) => /^F[np]?$/.test(q.t) && q.y > 20).map((q) => ({ ...q, y: q.y - 4 }))
        const numbers = r.texts.filter((q) => q.color === 'hour')
        expect(symbols.length, name).toBeGreaterThan(0)
        for (const q of symbols) expect(r.halos.some((h) => h.t === q.t && h.x === q.x && h.y === q.y + 4), `${name} ${H} ${q.t}`).toBe(true)
        for (const q of numbers) expect(r.halos, `${name} ${H}`).toContainEqual({ t: q.t, x: q.x, y: q.y })
        // the number of the lowest step has no room below its line
        if (H > 170) for (const q of [...symbols, ...numbers.filter((v) => v.t.endsWith('5'))]) expect(bands.filter((b) => b > q.y - 9 && b < q.y + 3), `${name} ${H} ${q.t}`).toEqual([])
        // side by side, never one on the other
        const [a, b] = symbols
        if (b && Math.abs(a.y - b.y) < 12) expect(Math.abs(a.x - b.x), `${name} ${H}`).toBeGreaterThan(20)
      }
  })
  it('densities: n and p stand beside their own line, never on each other, and not in the metal', () => {
    const states: [unknown, unknown, string][] = [
      ...[300, 480, 500, 520, 540, 560, 600, 700].flatMap((T) => [{ ND: 0, NA: 1e15 }, { ND: 1e15, NA: 0 }, { ND: 0, NA: 0 }].map((d): [unknown, unknown, string] => [crystalUI, evaluateCrystal({ ...CRYSTAL_INITIAL, ...d, T }, C), `${T} K ${JSON.stringify(d)}`])),
      ...[{}, { U: -8 }, { U: 0.6 }, { material: 'GaN' as const, U: -8 }, { metal: true, ND: 1e16, U: 0.25 }, { metal: true, U: -5 }].map((o): [unknown, unknown, string] => [junctionUI, evaluateJunction({ ...JUNCTION_INITIAL, ...o }, C), JSON.stringify(o)]),
      ...(['npn', 'pnp'] as const).map((type): [unknown, unknown, string] => [bipolarUI, evaluateBipolar({ ...BIPOLAR_INITIAL, type }, C), type]),
    ]
    for (const [ui, s, name] of states)
      for (const H of [130, 200, 290]) {
        const r = lens(ui, s, 'densities', { H })
        const label = (t: string) => r.texts.find((x) => x.t === t && x.x < 800)!
        // the middle of the letter and the line above or below it
        const at = (color: string, x: number) => r.lines.filter((l) => l.color === color && l.pts.length > 5).flatMap((l) => l.pts).reduce((a, b) => (Math.abs(b[0] - x) < Math.abs(a[0] - x) ? b : a), [Infinity, Infinity])[1]
        const [n, p] = [label('n'), label('p')]
        const where = `${name} ${H}`
        if (n.x === p.x) expect(Math.abs(n.y - p.y), where).toBeGreaterThan(11)
        for (const [q, own, other] of [[n, 'el', 'ho'], [p, 'ho', 'el']] as const) {
          const [a, b] = [own, other].map((k) => Math.abs(at(k, q.x) - (q.y - 4)))
          expect(a, where).toBeLessThan(15)
          expect(a, where).toBeLessThan(b + 0.01)
          if (name.includes('metal')) expect(q.x, where).toBeGreaterThan(0.42 * 900)
        }
      }
  })
  it('insulator and metal: no invented densities of 10⁻³⁰⁰ cm⁻³, neither read off nor on the axis nor as a line', () => {
    const oxide = evaluateCrystal({ ...CRYSTAL_INITIAL, material: 'SiO2', ND: 0, NA: 0 }, C)
    const values = (r: { q: string; v: number }[]) => Object.fromEntries(r.map((x) => [x.q, x.v]))
    expect(values(crystalUI.readout(oxide, crystalUI.frame(oxide), 0.4, 'densities'))).toMatchObject({ n: 0, p: 0 })
    const curves = (r: ReturnType<typeof lens>) => r.lines.filter((l) => (l.color === 'el' || l.color === 'ho') && l.pts.length > 0)
    const empty = lens(crystalUI, oxide, 'densities')
    expect(curves(empty)).toEqual([])
    expect(empty.texts.filter((x) => /^10⁻?[²³]\S\S$/.test(x.t))).toEqual([])
    const schottky = evaluateJunction({ ...JUNCTION_INITIAL, metal: true, ND: 1e16, U: 0.25 }, C)
    const f = junctionFrame(schottky)
    const edge = f.zones[0].u1
    for (const u of [0, 0.2, edge - 1e-3]) expect(values(junctionUI.readout(schottky, f, u, 'bands'))).toEqual({ E: 0 })
    // the first values behind the metal are those of the depletion zone, not mixed with the metal
    for (const u of [edge + 1e-4, edge + 5e-3]) expect(values(junctionUI.readout(schottky, f, u, 'bands')).n).toBeGreaterThan(1e12)
    const xs = curves(lens(junctionUI, schottky, 'densities')).flatMap((l) => l.pts.map((q) => q[0]))
    expect(xs.length).toBeGreaterThan(200)
    expect(Math.min(...xs)).toBeGreaterThanOrEqual(edge * 900)
  })
  it('semiconductor: where "Besetzung f" does not fit into the inset, only f stands there', () => {
    const s = evaluateCrystal(CRYSTAL_INITIAL, C)
    const titles = (W: number) => lens(crystalUI, s, 'bands', { W }).texts.map((x) => x.t)
    expect(titles(900).some((t) => / f$/.test(t))).toBe(true)
    expect(titles(302).some((t) => / f$/.test(t))).toBe(false)
    for (const t of ['f', '0', '1']) expect(titles(302), t).toContain(t)
  })
})

describe('MOSFET in cross-section', () => {
  const draw = (p: object) => {
    const s = evaluateMosfet({ ...MOSFET_INITIAL, ...p }, C)
    const order: string[] = []
    const solid = new Set<number>()
    const props: Record<string, unknown> = { globalAlpha: 1 }
    const calls: Record<string, unknown> = {
      measureText: (t: string) => ({ width: 7 * t.length }),
      fillText: (t: string) => order.push(t),
      arc: (_x: number, y: number, r: number) => {
        // ions (r = 5) in the substrate at full opacity are depleted (the dot of the read head lies above it)
        if (r === 5 && props.globalAlpha === 1 && y > 0.35 * 234) solid.add(y)
        if (r === 4) order.push('dot')
      },
    }
    const ctx = new Proxy(props, {
      get: (o, k: string) => calls[k] ?? o[k] ?? (() => undefined),
      set: (o, k: string, v) => {
        o[k] = v
        return true
      },
    })
    const pal = new Proxy({}, { get: () => '#000000' })
    const dots = [{ u: 0.95, v: 0.92, kind: 'e', alpha: 1 }]
    mosfetUI.drawDevice({ ctx, pal, W: 900, H: 234, frame: mosfetFrame(s), dots, flashes: [], readhead: null, fade: 1 } as never, s, s.params as never)
    return { rows: solid.size, order }
  }
  it('no depletion zone under the gate in accumulation, a deep one once the bands bend', () => {
    for (const type of ['nfet', 'pfet']) {
      expect(draw({ type, UGS: -2 }).rows).toBe(0)
      expect(draw({ type, UGS: 1 }).rows).toBeGreaterThan(2)
    }
    expect(draw({ UGS: -2, UDS: 5 }).rows).toBe(0)
  })
  it('the names lie above the particles, or they could not be read', () => {
    const { order } = draw({})
    expect(order.filter((t) => t !== 'dot').length).toBeGreaterThan(4)
    expect(order.lastIndexOf('dot')).toBeLessThan(order.findIndex((t) => t !== 'dot'))
  })
})

describe('map: only pairs worth showing', () => {
  it('every pair names two axes once, in one direction, and the default is one of them', () => {
    for (const ui of [crystalUI, junctionUI, bipolarUI, mosfetUI] as SimUI<unknown>[]) {
      const keys = new Set(PARAMS[ui.sim].map((sp) => sp.key).concat(ui.sim === 'bipolar' ? ['UBC'] : []))
      for (const [x, y] of ui.mapPairs) {
        expect(x).not.toBe(y)
        for (const k of [x, y]) expect(keys.has(k), `${ui.sim}.${k}`).toBe(true)
      }
      expect(ui.mapPairs.some(([x, y]) => x === ui.mapDefault[0] && y === ui.mapDefault[1])).toBe(true)
      const seen = new Set(ui.mapPairs.map(([a, b]) => [a, b].sort().join('|')))
      expect(seen.size).toBe(ui.mapPairs.length)
    }
  })
})

describe('map: arrow keys at the point', () => {
  const ui: SimUI<unknown>[] = [crystalUI, junctionUI, bipolarUI, mosfetUI] as SimUI<unknown>[]
  it('every axis that starts with "none" steps out to its smallest value and back again', () => {
    let seen = 0
    for (const u of ui) {
      for (const [x, y] of u.mapPairs) {
        for (const [k, other] of [[x, y], [y, x]]) {
          const low = PARAMS[u.sim].find((s) => s.key === k)?.low
          if (low === undefined) continue
          seen++
          const axis = axisCore(u.sim, k, other)
          const p0 = { ...u.initial, [k]: 0 } as Record<string, unknown>
          const p1 = stepAxis(axis, p0, 0.02, C)
          expectRel(p1[k] as number, low, 1e-12)
          const p2 = stepAxis(axis, p1, 0.02, C)
          expect(p2[k] as number).toBeGreaterThan(low)
          expectRel(stepAxis(axis, p2, -0.02, C)[k] as number, low, 1e-12)
          expect(stepAxis(axis, p1, -0.02, C)[k]).toBe(0)
        }
      }
    }
    expect(seen).toBeGreaterThan(0)
  })
  it('a step changes only the axis of its key and does not even round the other one', () => {
    for (const u of ui) {
      for (const [x, y] of u.mapPairs) {
        for (const [k, other] of [[x, y], [y, x]]) {
          const p0 = u.initial as unknown as Record<string, unknown>
          const p1 = stepAxis(axisCore(u.sim, k, other), p0, 0.02, C)
          // U_BC sets U_CE; next to U_BC, U_BE keeps it and U_CE follows
          const moves = k === 'UBC' ? ['UCE'] : k === 'UBE' && other === 'UBC' ? ['UBE', 'UCE'] : [k]
          for (const key of Object.keys(p0)) if (!moves.includes(key)) expect(p1[key], `${u.sim} ${k}: ${key}`).toBe(p0[key])
        }
      }
    }
  })
  it('at N_E = N_B U_CE still moves, or a rounded N_B would count as a limit', () => {
    const p0 = { ...BIPOLAR_INITIAL, NE: 3e17, NB: 3e17, UCE: 5 } as unknown as Record<string, unknown>
    const p1 = restrict('bipolar', p0, stepAxis(axisCore('bipolar', 'UCE', 'NB'), p0, -0.02, C), C)
    expect(p1.UCE as number).toBeLessThan(4.6)
    expect(p1.NB).toBe(3e17)
  })
})

describe('map: axes and order of the cells', () => {
  it('U_BE next to U_BC keeps U_BC (U_CE follows), next to any other axis it keeps U_CE', () => {
    const p = { ...BIPOLAR_INITIAL, UBE: 0.6, UCE: 2 }
    const withUBC = axisCore('bipolar', 'UBE', 'UBC').set(p, 0.7)
    expect((withUBC.UBE as number) - (withUBC.UCE as number)).toBeCloseTo(0.6 - 2, 12)
    expect(axisCore('bipolar', 'UBE', 'NB').set(p, 0.7).UCE).toBe(2)
  })
  it('coarse cells come first and fill the gaps, so the whole map shows early', () => {
    const [nx, ny] = [16, 8]
    const known = new Uint8Array(nx * ny)
    const cells = new Array<string>(nx * ny).fill('')
    for (const k of mapOrder(nx, ny).slice(0, 2)) {
      known[k] = 1
      cells[k] = `case ${k}`
    }
    expect(new Set(fillFromCoarse(cells, known, nx))).toEqual(new Set(['case 0', 'case 8']))
  })
})

describe('map: the area under the point', () => {
  const ui: SimUI<unknown>[] = [crystalUI, junctionUI, bipolarUI, mosfetUI] as SimUI<unknown>[]
  const under = async (u: SimUI<unknown>, axes: [string, string], params: Record<string, unknown>) => {
    let cells: string[] = []
    await computeMap({ sim: u.sim, axes, params, constants: C }, (x) => (cells = x), () => false, 1000)
    const [px, py] = axes.map((k, i) => {
      const axis = axisCore(u.sim, k, axes[1 - i])
      return axis.toPos(axis.get(params), C, params.material as Material)
    })
    const ix = Math.min(NX - 1, Math.floor(px * NX))
    const iy = Math.min(NY - 1, Math.floor(py * NY))
    return { cell: cells[iy * NX + ix], here: MODELS[u.sim].detect(MODELS[u.sim].evaluate(params, C), C).case }
  }
  it('without light and with the smallest light it has the name shown below the map', async () => {
    for (const u of ui) {
      for (const axes of u.mapPairs.filter((pair) => pair.includes('light'))) {
        for (const light of [0, 0.01]) {
          const { cell, here } = await under(u, [axes[0], axes[1]], { ...u.initial, light })
          expect(cell, `${u.sim} ${axes.join()} light ${light}`).toBe(here)
        }
      }
    }
  }, 60_000)
  it('at 0 V it has the name shown below the map, however narrow that area is', async () => {
    const zero: Record<string, [[string, string], Record<string, unknown>][]> = {
      crystal: [[['U', 'length'], { U: 0 }]],
      junction: [[['U', 'ND'], { U: 0 }], [['U', 'T'], { U: 0, material: 'Ge', T: 260 }]],
      bipolar: [[['UBE', 'UBC'], { UBE: 0, UCE: 0 }], [['UBE', 'UCE'], { UBE: 0, UCE: 0 }]],
      mosfet: [[['UGS', 'UDS'], { UDS: 0 }], [['UGS', 'UDS'], { UGS: 0, NK: 1e18 }]],
    }
    for (const u of ui) {
      for (const [axes, patch] of zero[u.sim]) {
        const { cell, here } = await under(u, axes, { ...u.initial, ...patch })
        expect(cell, `${u.sim} ${axes.join()} ${JSON.stringify(patch)}`).toBe(here)
      }
    }
  }, 60_000)
})

describe('map: colours of the cases', () => {
  const uis: SimUI<unknown>[] = [crystalUI, junctionUI, bipolarUI, mosfetUI] as SimUI<unknown>[]
  const look = (sim: Sim, key: string) => `${CASE_COLORS[sim][key]}${HATCHED.has(key) ? ' hatched' : ''}`
  /** With a red-green deficiency these look the same: violet and blue, orange and green (same strength), grey and light teal */
  const redGreenBlind = (shown: string) => shown.replace('violet', 'blue').replace('breakdown', 'lime').replace('neutral', 'teal')
  const pair = (a: string, b: string) => [a, b].sort().join('|')
  const row = (iy: number) => Array.from({ length: NX }, (_, ix) => iy * NX + ix)
  const column = (ix: number) => Array.from({ length: NY }, (_, iy) => iy * NX + ix)
  const neighbours = (sim: Sim, axes: readonly [string, string], params: Params, line: number[]) => {
    const cells = line.map(mapCell({ sim, axes: [...axes], params, constants: C }))
    return cells.slice(1).flatMap((b, i): [string, string][] => {
      const a = cells[i]
      return a && b && a !== b && a !== FORBIDDEN && b !== FORBIDDEN ? [[a, b]] : []
    })
  }
  it('every case has its own fixed colour', () => {
    for (const { sim, initial } of uis) {
      for (const e of EFFECTS[sim]) {
        const key = MODELS[sim].detect(MODELS[sim].evaluate({ ...initial, ...(e.patch as object) }, C), C).case
        expect(CASE_COLORS[sim][key], `${sim}.${key}`).toBeDefined()
      }
    }
  })
  it('only cases that can never stand side by side share a colour', () => {
    const apart = {
      'crystal insulator|photonWeak': 'the insulator is a material of its own',
      'crystal ohm|strongInjection': 'one needs a voltage in the dark, the other light without a voltage',
      'junction schottky|strong': 'metal or p region',
      'junction schottky|tunnel': 'metal or p region',
      'junction strong|tunnel': 'where the injection gets strong, the tunnel current is long gone',
    }
    const shared = uis.flatMap(({ sim }) => {
      const keys = Object.keys(CASE_COLORS[sim])
      return keys.flatMap((a, i) => keys.slice(i + 1).filter((b) => look(sim, a) === look(sim, b)).map((b) => `${sim} ${pair(a, b)}`))
    })
    expect(shared.sort()).toEqual(Object.keys(apart))
  })
  it('areas that meet look different, neutral ones too, whatever the axes and the settings; for the red-green blind all but rare neighbours', () => {
    const spread = (n: number, k: number) => (n * Math.sqrt([2, 3, 5, 7, 11, 13, 17, 19, 23, 29, 31, 37][k])) % 1
    const met = new Set<string>()
    let n = 0
    for (const { sim, mapPairs } of uis) {
      const elsewhere = () => {
        n++
        const p: Params = { ...PRESETS[sim][0].params }
        PARAMS[sim].forEach((s, k) => {
          const pos = spread(n, k)
          if (s.choices) p[s.key] = s.key === 'metal' ? pos > 0.7 : s.choices[Math.floor(pos * s.choices.length)]
          else p[s.key] = (s.key === 'light' || s.key === 'U') && pos < 0.4 ? 0 : s.fromPos(pos, C, p.material as Material)
        })
        return p
      }
      for (const axes of mapPairs) {
        const settings = [...PRESETS[sim].map((p) => p.params), ...Array.from({ length: 8 }, elsewhere)]
        settings.forEach((params, i) => {
          const lines = [row(Math.floor(spread(i + 1, 0) * NY)), column(Math.floor(spread(i + 1, 1) * NX))]
          for (const [a, b] of lines.flatMap((line) => neighbours(sim, axes, params, line))) {
            met.add(`${sim} ${pair(a, b)}`)
            for (const k of [a, b]) expect(CASE_COLORS[sim][k], `${sim}.${k}`).toBeDefined()
            expect(redGreenBlind(look(sim, a)), `${sim} ${axes.join()} ${JSON.stringify(params)}: ${a} beside ${b}`).not.toBe(redGreenBlind(look(sim, b)))
          }
        })
      }
    }
    for (const often of ['crystal exhaustion|ohm', 'crystal exhaustion|weakInjection', 'crystal ohm|saturation', 'junction equilibrium|ideal', 'junction equilibrium|reverse', 'junction ideal|strong', 'junction thermal|vanish', 'bipolar active|saturation', 'bipolar equilibrium|saturation', 'mosfet cutoff|triode', 'mosfet saturation|triode']) expect([...met]).toContain(often)
  }, 60_000)
  const rare: [string, Sim, [string, string], Params, number[]][] = [
    ['compensation|photonWeak', 'crystal', ['light', 'hnu'], { NA: 1e16 }, row(0)],
    ['compensation|saturation', 'crystal', ['U', 'length'], { material: 'Ge', ND: 4e13, NA: 4e13, T: 80 }, row(0)],
    ['freezeout|saturation', 'crystal', ['U', 'length'], { ND: 0, NA: 1e13, T: 50 }, row(0)],
    ['fieldLight|freezeout', 'crystal', ['U', 'length'], { material: 'GaAs', ND: 4e17, T: 770, light: 0.03, hnu: 3, tau0: 2e-8 }, row(4)],
    ['intrinsic|weakInjection', 'crystal', ['T', 'ND'], { material: 'GaAs', light: 0.005, hnu: 1.47, length: 1e-4 }, column(26)],
    ['photodiode|recombination', 'junction', ['U', 'ND'], { material: 'GaN', light: 0.01, hnu: 3.46, tau0: 1e-8, Wp: 1e-4, T: 270 }, row(16)],
    ['solar|vanish', 'junction', ['ND', 'NA'], { material: 'Ge', T: 380, U: 0.0035, light: 0.4 }, column(18)],
    ['zener|zenerAvalanche', 'junction', ['ND', 'NA'], { U: -16 }, column(46)],
    ['avalanche|zenerAvalanche', 'junction', ['ND', 'NA'], { U: -16 }, column(46)],
    ['avalanche|thermal', 'junction', ['T', 'ND'], { material: 'Ge', U: -8, tau0: 1e-8 }, column(26)],
    ['thermal|zenerAvalanche', 'junction', ['T', 'ND'], { material: 'Ge', U: -8, tau0: 1e-8 }, column(27)],
    ['thermal|zener', 'junction', ['T', 'ND'], { material: 'Ge', U: -8, tau0: 1e-8 }, column(28)],
    ['active|equilibrium', 'bipolar', ['UCE', 'NC'], { UBE: 0.01 }, row(8)],
  ]
  it.each(rare)('rare neighbours look different too: %s (%s)', (name, sim, axes, patch, line) => {
    const met = neighbours(sim, axes, { ...PRESETS[sim][0].params, ...patch }, line).map(([a, b]) => pair(a, b))
    expect(met).toContain(name)
    const [a, b] = name.split('|')
    expect(look(sim, a)).not.toBe(look(sim, b))
  })
})

describe('map: names of the areas', () => {
  const nx = 20
  const ny = 10
  const grid = (f: (ix: number, iy: number) => string) => Array.from({ length: nx * ny }, (_, k) => f(k % nx, Math.floor(k / nx)))
  it('two separate corners of the same case get a name each, inside their corner', () => {
    const cells = grid((ix, iy) => (ix + iy < 9 || nx - 1 - ix + (ny - 1 - iy) < 9 ? '-' : 'a'))
    const spots = labelSpots(cells, nx, ny, 10, 10, () => 30, 7)
    for (const s of spots) expect(cells[Math.floor(s.y / 10) * nx + Math.floor(s.x / 10)]).toBe(s.key)
    expect(spots.filter((s) => s.key === '-').length).toBe(2)
  })
  it('a narrow band gets a vertical name, a band too small for it none', () => {
    const cells = grid((ix) => (ix >= 9 && ix <= 11 ? 'b' : 'a'))
    const spots = labelSpots(cells, nx, ny, 10, 10, (k) => (k === 'b' ? 60 : 40), 7)
    const b = spots.find((s) => s.key === 'b')
    expect(b?.vertical).toBe(true)
    expect(labelSpots(cells, nx, ny, 10, 10, () => 500, 7)).toEqual([])
  })
  const one = grid(() => 'a')
  const place = (cells: string[], tw: number, dot?: Dot, before?: LabelSpot[]) => labelSpots(cells, nx, ny, 10, 10, () => tw, 7, dot, before)
  const covers = (dot: Dot, s: LabelSpot) => {
    const [w, h] = s.vertical ? [7, s.tw / 2] : [s.tw / 2, 7]
    return Math.hypot(Math.max(0, Math.abs(dot.x - s.x) - w), Math.max(0, Math.abs(dot.y - s.y) - h)) < dot.r
  }
  it('the point never covers a name while its area has other room', () => {
    let before: LabelSpot[] = []
    for (let y = 0; y <= 100; y += 5) {
      for (let x = 0; x <= 200; x += 2) {
        const dot = { x, y, r: 9 }
        before = place(one, 60, dot, before)
        expect(before).toHaveLength(1)
        expect(covers(dot, before[0]), `${x}, ${y}`).toBe(false)
      }
    }
  })
  it('a name keeps its place until the point covers it, or it would jump about during a drag', () => {
    const start = place(one, 60)
    const pushed = place(one, 60, { x: start[0].x, y: start[0].y, r: 9 }, start)
    expect(pushed[0]).not.toEqual(start[0])
    const away = { x: 5, y: 5, r: 9 }
    expect(place(one, 60, away, start)).toEqual(start)
    expect(place(one, 60, away, pushed)).toEqual(pushed)
    let before = start
    let jumps = 0
    for (let x = 0; x <= 200; x++) {
      const next = place(one, 60, { x, y: start[0].y, r: 9 }, before)
      if (next[0] !== before[0]) jumps++
      before = next
    }
    expect(jumps).toBeGreaterThan(0)
    expect(jumps).toBeLessThan(3)
  })
  it('without other room in its area a covered name stays where it is', () => {
    const cells = grid((_, iy) => (iy >= 4 && iy <= 6 ? 'b' : ''))
    const start = place(cells, 180)
    expect(place(cells, 180, { x: 100, y: 55, r: 9 }, start)).toEqual(start)
    expect(place(cells, 180, { x: 100, y: 55, r: 9 })).toEqual(start)
  })
})

describe('storage phase', () => {
  it('the junction stays forward biased until the charge has drained; the bands follow U_j', () => {
    const tr = computeStored({ sim: 'junction', from: { ...JUNCTION_INITIAL, U: 0.6 }, to: { ...JUNCTION_INITIAL, U: -5 }, constants: C })!
    expect(Number.isFinite(tr.ts)).toBe(true)
    const mid = tr.uj![tr.times.findIndex((t) => t >= tr.ts / 2)]
    expect(mid).toBeGreaterThan(0.3)
    expect(tr.uj![tr.uj!.length - 1]).toBeCloseTo(-5, 3)
    const a = evaluateJunction({ ...JUNCTION_INITIAL, U: 0.6 }, C)
    const b = evaluateJunction({ ...JUNCTION_INITIAL, U: -5 }, C)
    const p = makeProcess(junctionFrame(a), junctionFrame(b), b.tauMain, { transient: tr, regions: [] })
    expect(zoneProgress(p, tr.ts / 2)).toBeLessThan(0.05)
    expect(zoneProgress(p, tr.ts * 1.5)).toBeGreaterThan(0.95)
  })
  it('the chart "Strom über der Zeit" shows the reverse current even for a short storage time', () => {
    // K3.11: t_s = 0.4 µs of 60 µs, a curve through every twelfth point would miss the plateau
    const from = { ...J0, U: 0.6 }
    const to = { ...J0, U: -5 }
    const s = computeStored({ sim: 'junction', from, to, constants: C })!
    const all = { times: s.times, j: s.j, t: s.times[s.times.length - 1], ts: s.ts }
    const html = renderToStaticMarkup(createElement(TransientChart, { tr: all }))
    const d = [...html.matchAll(/ d="(M[^"]+)"/g)].map((r) => r[1]).sort((a, b) => b.length - a.length)[0]
    const lowest = Math.max(...[...d.matchAll(/[ML][\d.-]+ ([\d.-]+)/g)].map((r) => Number(r[1])))
    // the y axis reaches 5 % beyond the smallest and the largest current
    const H = 130
    const [top, bottom] = [22, H - 38]
    const [min, max] = [Math.min(...s.j) * 1.05, Math.max(...s.j) * 1.05]
    expect(lowest).toBeCloseTo(top + (1 - (Math.min(...s.j) - min) / (max - min)) * (bottom - top), 0)
  })
  it('the chart "Strom über der Zeit" shows the whole curve where nothing was stored', () => {
    for (const patch of [{ U: 0.5 }, { U: 0.4, light: 0.3, T: 400 }]) {
      const s = computeStored({ sim: 'junction', from: { ...J0, U: 0.4 }, to: { ...J0, ...patch }, constants: C })!
      const html = renderToStaticMarkup(createElement(TransientChart, { tr: { times: s.times, j: s.j, t: s.times[s.times.length - 1], ts: s.ts } }))
      const d = [...html.matchAll(/ d="(M[^"]+)"/g)].map((r) => r[1]).sort((a, b) => b.length - a.length)[0]
      const highest = Math.min(...[...d.matchAll(/[ML][\d.-]+ ([\d.-]+)/g)].map((r) => Number(r[1])))
      expect(highest, JSON.stringify(patch)).toBeGreaterThanOrEqual(22)
    }
  })
  it('charge is stored in GaAs too, though n_p0 is far below the rounding of what is stored', () => {
    const at = (U: number) => evaluateJunction({ ...J0, material: 'GaAs', U }, C)
    for (const U of [1.1, 1.3]) {
      const tr = junctionTransient(at(U), at(-5), C)
      expect(tr.ts / at(-5).tauMain, `${U}`).toBeGreaterThan(0.1)
      expectRel(Math.min(...tr.j), -tr.jR, 1e-3)
    }
  })
  it('without a storage phase bands and zones glide with the main time (no jump in the first step)', () => {
    for (const [u0, u1] of [
      [0.3, 0.6],
      [-5, 0.6],
    ]) {
      const tr = computeStored({ sim: 'junction', from: { ...JUNCTION_INITIAL, U: u0 }, to: { ...JUNCTION_INITIAL, U: u1 }, constants: C })!
      const a = evaluateJunction({ ...JUNCTION_INITIAL, U: u0 }, C)
      const b = evaluateJunction({ ...JUNCTION_INITIAL, U: u1 }, C)
      const p = makeProcess(junctionFrame(a), junctionFrame(b), b.tauMain, { transient: tr, regions: [] })
      expect(zoneProgress(p, tr.times[1])).toBeLessThan(0.05)
      expect(zoneProgress(p, b.tauMain)).toBeGreaterThan(0.5)
    }
  })
})

describe('punch-through: the depletion zone reaches the contact', () => {
  const steps = (phi: Float64Array, barrier: number) => {
    let worst = 0
    for (let i = 1; i < phi.length; i++) worst = Math.max(worst, Math.abs(phi[i] - phi[i - 1]))
    return worst / barrier
  }
  const q = C.q
  for (const [name, prm] of [
    ['thin n region, reverse', { NA: 1e18, ND: 1e14, Wn: 1e-4, U: -5 }],
    ['thin n region, equilibrium', { NA: 1e18, ND: 1e14, Wn: 1e-4, U: 0 }],
    ['very thin, −16 V', { NA: 1e18, ND: 1e14, Wn: 0.1e-4, U: -16 }],
    ['thin p region', { NA: 1e14, ND: 1e18, Wp: 1e-4, U: -5 }],
    ['both sides', { NA: 1e14, ND: 1e14, Wp: 0.5e-4, Wn: 0.5e-4, U: -10 }],
    ['Schottky', { metal: true, ND: 1e14, Wn: 1e-4, U: -5 }],
  ] as const) {
    it(`bands without a jump, |E|max and w match the voltage (${name})`, () => {
      const s = evaluateJunction({ ...JUNCTION_INITIAL, ...prm }, C)
      expect(s.reach).toBe(true)
      expect(steps(s.profiles!.phi, s.barrier)).toBeLessThan(0.05)
      const pr = s.profiles!
      let integral = 0
      for (let i = 1; i < pr.x.length; i++) if (pr.E[i] !== 0 && pr.E[i - 1] !== 0) integral += 0.5 * (Math.abs(pr.E[i]) + Math.abs(pr.E[i - 1])) * (pr.x[i] - pr.x[i - 1])
      expectRel(integral, s.barrier, 0.02)
      expectRel(Math.max(...Array.from(pr.E, Math.abs)), s.Emax, 0.02)
      expect(s.w).toBeLessThanOrEqual(s.params.Wp + s.params.Wn)
      expectRel(s.Cs, (C.eps0 * s.mat.epsr) / s.w, 1e-9)
    })
  }
  it('w and |E|max change without a jump when the width falls below w_n, beyond it they follow the script', () => {
    const at = (Wn: number) => evaluateJunction({ ...JUNCTION_INITIAL, NA: 1e18, ND: 1e14, U: -5, Wn }, C)
    let prev = at(30e-4)
    expect(prev.reach).toBe(false)
    let crossed = false
    for (let k = 1; k <= 200; k++) {
      const s = at(30e-4 * 0.98 ** k)
      if (s.reach) crossed = true
      expect(Math.abs(s.w - prev.w) / prev.w).toBeLessThan(0.03)
      expect(Math.abs(s.Emax - prev.Emax) / prev.Emax).toBeLessThan(0.05)
      prev = s
    }
    expect(crossed).toBe(true)
    const s = at(300e-4)
    expectRel(s.Emax, (q * 1e14 * s.wn) / (C.eps0 * s.mat.epsr), 1e-9)
  })
  it('the barrier never becomes negative (U_j > U_D in thin, lightly doped regions)', () => {
    const s = evaluateJunction({ ...JUNCTION_INITIAL, NA: 1e14, ND: 1e14, U: 1 }, C)
    expect(s.Uj).toBeGreaterThan(s.UD)
    expect(s.barrier).toBeGreaterThan(0)
    expect(fillFormula(FORMULAS.barrier, () => '1')).toContain('\\max')
  })
})

describe('punch-through of emitter and collector', () => {
  for (const [name, prm] of [
    ['collector', { NC: 1e14, WC: 0.1e-4, UCE: 10 }],
    ['emitter', { NB: 1e19, NE: 1e17, WE: 0.1e-4, UBE: -5 }],
    ['pnp, collector', { type: 'pnp', NC: 1e14, WC: 0.1e-4, UCE: 10 }],
  ] as const) {
    it(`no jump of the bands at the contact (${name})`, () => {
      const s = evaluateBipolar({ ...BIPOLAR_INITIAL, ...prm }, C)
      const pr = s.profiles!
      let worst = 0
      for (let i = 1; i < pr.WL.length; i++) worst = Math.max(worst, Math.abs(pr.WL[i] - pr.WL[i - 1]))
      const span = Math.max(...pr.WL) - Math.min(...pr.WL)
      expect(worst / span).toBeLessThan(0.1)
      expect(s.EcE + s.EcC).toBeGreaterThan(0)
    })
  }
})

describe('charts and marks of junction and transistor', () => {
  const J = (p: Record<string, unknown>) => evaluateJunction({ ...JUNCTION_INITIAL, ...p }, C)
  const B = (p: Record<string, unknown>) => evaluateBipolar({ ...BIPOLAR_INITIAL, ...p } as never, C)
  const jChart = (key: string, p: Record<string, unknown>, log = true) => {
    const s = J(p)
    return junctionUI.chart(key, s, s.params as never, C, { log })
  }
  const bChart = (key: string, p: Record<string, unknown>, log = true) => {
    const s = B(p)
    return bipolarUI.chart(key, s, s.params as never, C, { log })
  }
  /** relative distance of the operating point from the drawn curve */
  const off = (spec: ReturnType<typeof jChart>, series = spec.series[0]) => {
    const { x, y } = spec.point!
    const k = series.x.findIndex((v, i) => i > 0 && series.x[i - 1] <= x && x <= v)
    if (k < 0) return Infinity
    const [x0, x1] = [series.x[k - 1], series.x[k]]
    const yc = x1 === x0 ? series.y[k] : series.y[k - 1] + ((series.y[k] - series.y[k - 1]) * (x - x0)) / (x1 - x0)
    return Math.abs(yc - y) / Math.abs(y)
  }

  it('formula behind j: the numbers filled in give the current shown, whichever part prevails', () => {
    const cases = [{ U: 0.3 }, { U: 0.6 }, { U: 1 }, { U: -2 }, { U: 0.6, ND: 1e14, Wn: 1e-4 }, { U: -2, light: 0.6 }, { ND: 1e17, U: -13.5 }, { NA: 1e19, ND: 1e19, U: 0.1 }, { U: 0 }]
    const carried = new Set<string>()
    for (const metal of [false, true])
      for (const p of cases) {
        const s = J({ ...p, metal })
        const v: Record<string, number> = { ...junctionUI.values(s, C), Astar: C.Astar_Si, PhiB: C.PhiB_Si }
        const f = FORMULAS[metal ? 'jS' : 'j']
        expect(f.sub).not.toContain('ldots')
        const js = fillFormula(f, (k) => `(${v[k]})`)
          .replaceAll(/\\begin\{aligned\} j|\\end\{aligned\}|&|\\quad|\\left|\\right|\\\\/g, '')
          .replaceAll(/\\frac\{([^{}]*)\}\{([^{}]*)\}/g, '($1)/($2)')
          .replaceAll(/e\^\{([^{}]*)\}/g, 'Math.exp($1)')
          .replaceAll('\\cdot', '*')
          .replaceAll('^2', '**2')
          .replace('=', 'return ')
        const sum = Function(js)() as number
        expect(Math.abs(sum - s.j.total), JSON.stringify([metal, p])).toBeLessThan(1e-9 * Math.abs(s.j.total) + 1e-20)
        for (const k of ['jRLZ', 'jBR', 'jT', 'jph']) if (v[k] / s.j.total > 0.5) carried.add(k)
      }
    expect([...carried].sort()).toEqual(['jBR', 'jRLZ', 'jT', 'jph'])
  })
  it('formula behind U_D of the Schottky diode: uses n_n0, so it also holds for intrinsic conduction', () => {
    for (const T of [300, 350, 450]) {
      const s = J({ material: 'Ge', metal: true, ND: 1e14, T })
      const v: Record<string, number> = { ...junctionUI.values(s, C), PhiB: C.PhiB_Ge }
      for (const k of FORMULAS.UDs.vars) expect(v[k.key], k.key).toBeDefined()
      expect(FORMULAS.UDs.sub).toContain('{nn0}')
      expect(v.PhiB - v.UT * Math.log(v.NLT / v.nn0)).toBeCloseTo(s.UD, 6)
    }
  })
  it('every mark stands where its case begins', () => {
    const sets = [{}, { material: 'Ge' }, { T: 450 }, { Wn: 0.1e-4 }, { NA: 1e19, ND: 1e19 }, { ND: 1e17 }, { material: 'GaAs', ND: 5e17 }, { light: 0.6 }, { metal: true, ND: 1e17 }, { material: 'Ge', metal: true, ND: 5e16 }, { material: 'Ge', metal: true, ND: 1e17, U: -9 }, { material: 'Ge', metal: true, ND: 1e17, U: -9, T: 310 }]
    let seen = 0
    for (const p of sets) {
      for (const mark of junctionUI.marks(J(p), C, 'U')) {
        seen++
        const got = detectJunction(J({ ...p, U: mark.at }), C).case
        expect(mark.key === 'breakdown' ? ['zener', 'avalanche', 'zenerAvalanche'] : [mark.key], JSON.stringify([p, mark])).toContain(got)
      }
    }
    expect(seen).toBeGreaterThan(8)
    expect(junctionUI.marks(J({}), C, 'U').map((k) => k.key)).toEqual(['ideal', 'strong'])
    expect(junctionUI.marks(J({ T: 450 }), C, 'U').map((k) => k.key)).not.toContain('ideal')
  })
  it('the breakdown mark does not depend on U, even when the junction heats up', () => {
    const mark = (U: number) => junctionUI.marks(J({ material: 'Ge', metal: true, ND: 5e16, U }), C, 'U').find((k) => k.key === 'breakdown')!.at
    for (const U of [-9, -4, 0.2]) expect(mark(U) / mark(0)).toBeCloseTo(1, 5)
  })
  it('the edge of saturation exists only with U_BE > 0', () => {
    expect(bipolarUI.marks(B({ UBE: -1 }), C, 'UCE')).toEqual([])
    expect(bipolarUI.marks(B({ UBE: 0 }), C, 'UCE')).toEqual([])
    expect(bipolarUI.marks(B({}), C, 'UCE').map((k) => k.at)).toEqual([0.65])
  })
  it('the operating point lies on the curve', () => {
    for (const U of [-3, 0.72, 0.8, 1]) for (const key of ['iv', 'caps', 'invC2']) expect(off(jChart(key, { U })), `${key} ${U}`).toBeLessThan(0.02)
    expect(off(jChart('iv', { ND: 1e17, U: -11.85 }))).toBeLessThan(0.02)
    for (const log of [false, true])
      for (const UCE of [0.1, 0.05, -0.05, 5]) {
        const spec = bChart('output', { UCE }, log)
        expect(off(spec, spec.series[2]), `${UCE} ${log}`).toBeLessThan(0.02)
      }
    for (const type of ['nfet', 'pfet'] as const)
      for (const log of [false, true])
        for (const UDS of [0.01, 0.05, -0.05, 0.13, 1]) {
          const s = evaluateMosfet({ ...MOSFET_INITIAL, type, UDS }, C)
          const spec = mosfetUI.chart('output', s, s.params as never, C, { log })
          expect(off(spec, spec.series[2]), `${type} ${UDS} ${log}`).toBeLessThan(0.02)
        }
    for (const type of ['npn', 'pnp'])
      for (const p of [{ UBE: 0.15 }, { UBE: 0.1, NB: 2e16, T: 256 }, { UBE: 0.655 }, { UBE: 0.655, UCE: 0.1 }, { NE: 1e18, NB: 3e15, NC: 1e17, T: 400, UBE: 0.9, UCE: 1 }]) {
        const name = JSON.stringify([type, p])
        expect(off(bChart('betaIc', { ...p, type })), name).toBeLessThan(0.02)
        for (const log of [false, true]) {
          const spec = bChart('transfer', { ...p, type }, log)
          expect(off(spec), name).toBeLessThan(0.02)
          expect(off({ ...spec, point: { x: spec.point!.x, y: Math.abs(B({ ...p, type }).j.B) * (!log && B({ ...p, type }).j.B < 0 ? -1 : 1) } }, spec.series[1]), name).toBeLessThan(0.02)
        }
      }
  })
  it('the operating point of the semiconductor lies on the curve of the majorities, which carry the current', () => {
    for (const material of ['Si', 'Ge', 'GaAs'])
      for (const U of [0, 1, -20])
        for (const [p, major] of [[{ ND: 0, NA: 1e16 }, 'p'], [{ ND: 1e16, NA: 0 }, 'n'], [{ ND: 1e17, NA: 1e15 }, 'n'], [{ ND: 1e15, NA: 1e17 }, 'p'], [{ ND: 0, NA: 0 }, 'n']] as const) {
          const s = evaluateCrystal({ ...CRYSTAL_INITIAL, material, U, ...p } as never, C)
          const spec = (key: string) => crystalUI.chart(key, s, s.params as never, C, { log: true })
          const name = JSON.stringify([material, U, p])
          for (const key of ['drift', 'mobility']) expect(off(spec(key), spec(key).series[major === 'n' ? 0 : 1]), `${key} ${name}`).toBeLessThan(0.02)
          expect(spec('drift').description, name).toContain(`v_${major} = `)
          expect(spec('mobility').description, name).toMatch(new RegExp(`N = .*cm⁻³, μ_${major} = `))
        }
  })
  it('the extension in 1/C_s² starts at the straight line, even at U > U_D', () => {
    const spec = jChart('invC2', { U: 1 })
    expect(spec.series[1].x[0]).toBeLessThan(spec.series[1].x[1])
    expect(spec.series[1].y[0]).toBeGreaterThan(0)
  })
  it('in reverse bias C′_D leaves the chart: a line at its lower edge would look like a constant capacitance', () => {
    const spec = jChart('caps', { U: -4 })
    const J = (U: number) => evaluateJunction({ ...JUNCTION_INITIAL, U }, C)
    const map = spec.x.map!
    spec.series[1].y.forEach((y, i) => Number.isFinite(y) && expect(y).toBe(J(map.toU(spec.series[1].x[i])).CD))
    expect(Math.max(...spec.series[1].y.slice(0, 30).filter(Number.isFinite))).toBeLessThan(spec.y.min!)
    expect(renderToStaticMarkup(createElement(Chart, { spec }))).toContain('10⁻¹⁴')
  })
  it('capacitances end at the limits of the sliders', () => {
    const spec = jChart('caps', { material: 'Ge', ND: 1e18, Wn: 1e-4, Wp: 1e-4 })
    const st = J({ material: 'Ge', ND: 1e18, Wn: 1e-4, Wp: 1e-4, U: 1 })
    expect(within('junction', st.params, st, C)).toBe(false)
    expect(spec.series[0].y.at(-1)).toBeNaN()
  })
  it('when the avalanche reverses I_B there is no B, no β and no cutoff frequency', () => {
    const p = { NB: 5e17, NC: 5e17, UCE: 6.3 }
    for (const type of ['npn', 'pnp']) {
      expect(bipolarUI.rows(B({ ...p, type })).find((r) => r.quantity === 'B')!.value).toBeNaN()
      const ic = bChart('betaIc', { ...p, type })
      expect(ic.point).toBeUndefined()
      if (ic.series[0].x.length === 0) expect(ic.x.min! < ic.x.max!).toBe(true)
      expect(ic.note).toBeTruthy()
      const f = bChart('betaF', { ...p, type })
      expect(f.guides).toEqual([])
      expect(f.note).toBeTruthy()
      expect(f.description).not.toMatch(/f_β/)
    }
    expect(bChart('betaF', {}).guides).toHaveLength(2)
    expect(bChart('betaIc', {}).note).toBeUndefined()
  })
  it('deep in saturation (j_C < 0) there is no B, neither in the row nor in the chart', () => {
    for (const type of ['npn', 'pnp'])
      for (const UCE of [0.02, 0]) {
        const s = B({ UCE, type })
        expect(s.j.C).toBeLessThan(0)
        expect(s.j.B).toBeGreaterThan(0)
        expect(bipolarUI.rows(s).find((r) => r.quantity === 'B')!.value).toBeNaN()
        const spec = bChart('betaIc', { UCE, type })
        expect(spec.point).toBeUndefined()
        expect(spec.note).toBe(m.noGain)
      }
    // β over f shows a gain exactly when the row names one
    for (const type of ['npn', 'pnp'])
      for (const p of [{ UBE: 0.65, UCE: -0.5 }, { UBE: 0, UCE: 5 }, { UBE: -1, UCE: 5 }, { UBE: 0.65, UCE: 5 }]) {
        const some = Number.isFinite(bipolarUI.rows(B({ ...p, type })).find((r) => r.quantity === 'B')!.value)
        expect(bChart('betaF', { ...p, type }).guides).toHaveLength(some ? 2 : 0)
      }
    // a negative fraction arriving at the collector is not a fraction
    expect(bipolarUI.rows(B({ UCE: -0.05 })).map((r) => r.value)).toEqual([NaN, NaN, NaN])
    expect(bipolarUI.rows(B({ UCE: 0.1 }))[0].value).toBeGreaterThan(0)
  })
  it('the badge j_C uses B only where the row shows one; otherwise j_C = j_E − j_B holds', () => {
    const badge = bipolarUI.badges.find((b) => b.scalar === 'jC')!
    for (const type of ['npn', 'pnp'])
      for (const p of [{}, { UCE: 0.1 }, { UCE: 0.02 }, { UCE: 0 }, { UCE: -1 }, { UBE: -1 }, { UBE: 0, UCE: -0.65 }, { NB: 5e17, NC: 5e17, UCE: 6.3 }]) {
        const s = B({ ...p, type })
        const gain = Number.isFinite(bipolarUI.rows(s).find((r) => r.quantity === 'B')!.value)
        expect(badgeFormula(badge, s.params as never, s), JSON.stringify([type, p])).toBe(gain ? 'jCgain' : 'jCdiff')
        expect(gain).toBe(p.UCE === undefined ? p.UBE === undefined : p.UCE === 0.1)
        const v = bipolarUI.values(s, C)
        expectRel(gain ? v.B * v.jB : v.jE - v.jB, v.jC, 1e-6)
      }
  })
  it('U_ea is named only where it exists', () => {
    const sat = bChart('output', { UCE: 0.1 }, false)
    expect(sat.guides).toEqual([])
    expect(sat.description).not.toContain('U_ea')
    expect(bChart('output', {}, false).description).toContain('U_ea')
    expect(bChart('output', { NB: 1e15, NC: 1e17, WB: 5e-4 }, false).guides).toHaveLength(1)
    // shortly before punch-through the tangent meets the axis at a positive U_CE
    for (const type of ['npn', 'pnp']) {
      const steep = { type, NB: 2e16, WB: 0.4e-4, UCE: 5 }
      expect(bChart('output', steep, false).description).not.toContain('U_ea')
      expect(bipolarUI.values(B(steep), C)).toMatchObject({ Uea: NaN, rCE: NaN })
    }
  })
})

describe('guide', () => {
  it('every step names a lens and a chart that its simulation has', () => {
    for (const ui of [crystalUI, junctionUI, bipolarUI, mosfetUI] as SimUI<unknown>[]) {
      for (const step of [...EFFECTS[ui.sim], ...guideSteps(ui.sim)]) {
        if (step.lens) expect(ui.lenses, `${ui.sim}.${step.key}`).toContain(step.lens)
        if (step.chart) expect(ui.charts, `${ui.sim}.${step.key}`).toContain(step.chart)
      }
    }
  })
})

describe('MOSFET: marks, charts and formulas', () => {
  const at = (p: Partial<MosfetParams>) => evaluateMosfet({ ...MOSFET_INITIAL, ...p }, C)
  const chart = (key: string, p: Partial<MosfetParams>, log = false): ChartSpec => {
    const s = at(p)
    return mosfetUI.chart(key, s, s.params as unknown as Params, C, { log })
  }

  it('marks: the channel opens and pinches off right there, also with source and drain swapped and with a short channel', () => {
    for (const p of [{}, { UDS: -0.4 }, { UDS: -0.5, UGS: 0.6, UBS: -1 }, { L: 0.05e-4, UGS: 0.8, UDS: 0.05 }, { L: 0.05e-4, UGS: 0.8 }, { L: 0.1e-4, UGS: 0.6, UDS: 3 }, { NK: 1e18, UGS: 0 }, { type: 'pfet' as const, UDS: -0.4 }, { type: 'pfet' as const, NK: 1e18, L: 0.1e-4 }]) {
      const s = at(p)
      const name = JSON.stringify(p)
      expect(at({ ...p, UGS: mosfetUI.marks(s, C, 'UGS')[0].at }).a, name).toBeCloseTo(0, 9)
      const hit = at({ ...p, UDS: mosfetUI.marks(s, C, 'UDS')[0].at })
      expect(hit.params.UDS / hit.a, name).toBeCloseTo(1, 9)
      expect(detectMosfet(hit, C).case, name).toBe('pinch')
    }
    // swapped, the channel conducts already, forward it does not: no pinch-off to show
    expect(at({ UGS: 0.2, UDS: -0.5 }).a).toBeGreaterThan(0)
    expect(mosfetUI.marks(at({ UGS: 0.2, UDS: -0.5 }), C, 'UDS')).toEqual([])
    expect(mosfetUI.marks(evaluateMosfet({ ...MOSFET_INITIAL, L: 0.05e-4 }, { ...C, sigma0: 100 }), C, 'UDS')).toEqual([])
  })

  it('output characteristics: U_DSsat does not depend on the operating point and ends at the limits, not before', () => {
    const L = 0.05e-4
    const locus = (UDS: number) => chart('output', { L, UGS: 1, UDS }).series.at(-1)!
    const [a, b] = [locus(0.1), locus(0.4)]
    a.x.forEach((x, i) => expect(x).toBeCloseTo(b.x[i], 9))
    // for every point the U_GS at which the channel pinches off there (a = U_DS)
    const s = at({ L, UGS: 1, UDS: 0 })
    const UGS = a.x.map((x) => s.Uth + (1 - s.sigma) * x)
    a.y.forEach((y, i) => expect(Number.isFinite(y), String(a.x[i])).toBe(allowed('mosfet', { ...MOSFET_INITIAL, L, UGS: UGS[i], UDS: a.x[i] } as unknown as Params, C)))
    expect(a.y.some(Number.isNaN)).toBe(true)
    const last = a.y.findLastIndex(Number.isFinite)
    expect(a.x[last + 1] - a.x[last]).toBeLessThan(0.03)
  })
  it('the legend names only curves one can see: U_DSsat for a short channel too, n_i not below the axis', () => {
    const legend = (spec: ChartSpec) => renderToStaticMarkup(createElement(Chart, { spec })).split('</svg>')[1]
    for (const p of [{}, { L: 0.05e-4, UGS: 0.8 }, { L: 0.05e-4, UGS: 1.1 }]) {
      const spec = chart('output', p)
      expect(spec.series.at(-1)!.y.filter(Number.isFinite).length, JSON.stringify(p)).toBeGreaterThan(5)
      expect(legend(spec)).toContain('DSsat')
    }
    // no pinch-off below the threshold; in the second case it lies entirely beyond the limits
    for (const p of [{ UGS: -0.6 }, { L: 0.084e-4, T: 447, UGS: 2.04, UBS: -2.99 }]) expect(legend(chart('output', p))).not.toContain('DSsat')
    const density = (material: string) => {
      const s = evaluateCrystal({ ...CRYSTAL_INITIAL, material, ND: 1e16 } as never, C)
      return legend(crystalUI.chart('densityT', s, s.params as never, C, { log: true }))
    }
    expect(density('Si')).toMatch(/<sub>i</)
    expect(density('AlN')).not.toMatch(/<sub>i</)
  })

  it('the hint "Verarmungstyp" appears only with channel doping', () => {
    const hot = at({ NA: 1e15, T: 400, UGS: 0 })
    expect(hot.Uth).toBeLessThan(0)
    expect(detectMosfet(hot, C).hints).not.toContain('depletionType')
    expect(detectMosfet(at({ NK: 1e18, UGS: 0 }), C).hints).toContain('depletionType')
  })
  it('the hint "Verarmungstyp" does not blame a channel doping without which the channel conducts too', () => {
    const doping = { NA: 1e15, NK: 1e15, UGS: 0 }
    const undopedHot = at({ ...doping, NK: 0, T: 450 })
    expect(undopedHot.Uth).toBeLessThan(0)
    expect(detectMosfet(at({ ...doping, T: 450 }), C).hints).not.toContain('depletionType')
    for (const p of [{ NK: 1e18, T: 450 }, { NK: 1e18, type: 'pfet' }, { NK: 1e18, UDS: -0.4 }] as const) {
      expect(at({ ...p, NK: 0, UGS: 0 }).Uth, JSON.stringify(p)).toBeGreaterThan(0)
      expect(detectMosfet(at({ ...p, UGS: 0 }), C).hints, JSON.stringify(p)).toContain('depletionType')
    }
  })

  it('C_GB approaches C_ox in accumulation like C(V) and falls up to the threshold', () => {
    for (const UGS of [-3, -2, -1, -0.5, 0]) {
      const s = at({ UGS })
      const cv = capacitanceCurve(s.params, C, 2, UGS, UGS + 1e-3)
      expectRel(s.CGB / s.CoxTotal, cv.points[0].C / cv.Cox, 0.01)
    }
    expect(at({ UGS: -3 }).CGB / at({ UGS: -3 }).CoxTotal).toBeGreaterThan(0.95)
    // continuous across flat band, and the electrons of the inversion do not count
    let prev = at({ UGS: -3 })
    for (let UGS = -2.99; UGS < prev.Uth; UGS += 0.01) {
      const s = at({ UGS })
      expect(s.CGB, String(UGS)).toBeLessThan(prev.CGB)
      expect((prev.CGB - s.CGB) / s.CoxTotal, String(UGS)).toBeLessThan(0.05)
      prev = s
    }
  })

  it('cross-section: ψ_s stands at the surface, even at 2φ_b + U_CB < 0', () => {
    for (const p of [{ NA: 1e15, T: 420, UBS: 0.5, UDS: 0.5, cut: 0 }, { UDS: -1, cut: 1 }, {}, { UGS: -2 }]) {
      const cr = at(p).cross!
      expect(cr.psi[0], JSON.stringify(p)).toBeCloseTo(cr.psis, 9)
    }
  })

  // TeX of the filled-in formula as JavaScript: enough for I_D, g_m and U_DSsat
  const compute = (key: string, s: ReturnType<typeof at>): number => {
    const v = mosfetUI.values(s, C)
    const js = fillFormula(shownFormula(key, s.sign < 0)!, (k) => `(${v[k]})`)
      .replaceAll(/\\begin\{aligned\}|\\end\{aligned\}|\{\}|&|\\quad/g, '')
      .replaceAll('{-}', '-')
      .replaceAll(/\\frac\{(.*?)\}\{([^{}]*)\}/g, '(($1)/($2))')
      .replaceAll('\\bigl[', '(')
      .replaceAll('\\bigr]', ')')
      .replaceAll(/\|(.*?)\|/g, 'Math.abs($1)')
      .replaceAll(/\\(max|min)/g, 'Math.$1')
      .replaceAll('\\cdot', '*')
      .replaceAll('\\,', '')
      .replaceAll('^2', '**2')
      .split('F(u) =')[0]
      .replaceAll('\\\\', '')
      .replace(/^.*?(=|\\approx)/, '')
    const F = (u: number) => 2 * v.m * v.UT * Math.log1p(Math.exp(u / (2 * v.m * v.UT)))
    return Function('F', `return ${js}`)(F) as number
  }
  it('the numbers filled in give the drain current shown, for both types and directions, also with the substrate diode', () => {
    const keys = new Set<string>()
    for (const type of ['nfet', 'pfet'] as const)
      for (const NK of [0, 1e18])
        for (const p of [{}, { UGS: 0.3 }, { UDS: 0.1 }, { UDS: -0.4 }, { UGS: -1, UDS: -0.55, T: 400 }, { UDS: 0, UBS: 0.5 }, { L: 0.05e-4, UGS: 0.8 }, { L: 0.05e-4, UGS: 0.3, UDS: -0.3 }]) {
          const s = at({ ...p, type, NK })
          const f = mosfetFormulas(s)
          keys.add(f.ID)
          const name = `${f.ID} ${JSON.stringify({ ...p, NK })}`
          const shown = mosfetUI.values(s, C).ID
          // 10⁻²⁰: residue of the difference of two equal squares
          expect(Math.abs(compute(f.ID, s) - shown), name).toBeLessThan(1e-6 * Math.abs(shown) + 1e-20)
          expect(compute(f.UDSsat, s), name).toBeCloseTo(s.sign * s.UDSsat, 9)
        }
    expect([...keys].sort()).toEqual(['ID', 'IDP', 'IDPrev', 'IDrev'])
  })
  it('swapped, no formula names U_GS − U_th: a counts from the drain', () => {
    for (const type of ['nfet', 'pfet'] as const) {
      const f = mosfetFormulas(at({ type, UDS: -0.9, UGS: 0.2 }))
      expect(f.gm).toBe('gmSatRev')
      for (const key of [f.ID, f.gm, f.UDSsat]) {
        const shown = shownFormula(key, type === 'pfet')!
        expect(shown.vars.map((v) => v.key), key).toContain('aRev')
        expect(shown.vars.map((v) => v.key), key).not.toContain('a')
        expect(shown.tex, key).not.toMatch(/U_\{GS\}/)
      }
    }
  })
  it('g_m below the threshold comes from the channel current, even where the substrate diode carries the drain current', () => {
    for (const type of ['nfet', 'pfet'] as const)
      for (const p of [{ UGS: -0.6 }, { UGS: -1 }, { UGS: -0.8, T: 400 }, { UGS: -0.8, UDS: -0.5 }]) {
        const s = at({ ...p, type })
        const name = JSON.stringify([type, p])
        expectRel(compute(mosfetFormulas(s).gm, s), s.gm, 0.01)
        const v = mosfetUI.values(s, C)
        expect(Math.abs(v.ID + v.IBD - v.Ich), name).toBeLessThanOrEqual(1e-12 * Math.abs(v.IBD))
        // the comparison with the bipolar transistor uses the same current, or it would not show the factor m
        expect(chart('transfer', { ...p, type }).note, name).toContain(formatQuantity(Math.abs(s.Ich) / s.mat.UT, 'gm'))
      }
  })
  it('g_m in saturation: both sides of the formula are equal', () => {
    for (const p of [{ L: 0.05e-4, UGS: 0.8 }, { UGS: 1, UDS: 3 }]) {
      const s = at(p)
      expectRel(Math.sqrt(2 * s.K * s.Ich * (1 + s.lambda * s.params.UDS)), s.gm, 0.01)
      expectRel(compute('gmSat', s), s.gm, 0.01)
    }
    for (const mirrored of [false, true]) for (const key of ['gmSat', 'gmSatRev']) expect(shownFormula(key, mirrored)!.tex).toMatch(/\\sqrt\{2K\|I_K\|\(1\+\\lambda \|U_\{DS\}\|\)\}.*I_K &= I_D\+I_\{BD\}/)
  })

  it('transfer characteristic: I_D includes the substrate diode, g_m keeps its sign', () => {
    for (const p of [{ UGS: -1, UDS: -0.55, T: 400 }, { UDS: 0, UBS: 0.5 }, {}]) {
      const s = at(p)
      expect(chart('transfer', p).point!.y).toBe(s.ID)
      expect(chart('transfer', p, true).point!.y).toBe(Math.abs(s.ID))
      const { x, y } = chart('transfer', p).series[0]
      const i = x.findIndex((_, k) => Math.abs(-3 + (6 * k) / 90 - s.params.UGS) < 1e-9)
      expectRel(y[i], s.ID, 1e-6)
    }
    const s = at({ UDS: -0.4 })
    const gm = chart('transfer', { UDS: -0.4 }).series[1].y
    expectRel(gm[60] / 0.5, s.gm, 0.01)
    expect(s.gm).toBeLessThan(0)
  })

  it('transfer characteristic, logarithmic: currents below 10⁻²⁰ A/µm keep their value and leave the chart', () => {
    const spec = chart('transfer', { T: 250, UGS: -2 }, true)
    const i = spec.series[0].x.findIndex((_, k) => Math.abs(-3 + (6 * k) / 90 + 2) < 1e-9)
    expect(at({ T: 250, UGS: -2 }).ID).toBeLessThan(1e-23)
    expectRel(spec.series[0].y[i], at({ T: 250, UGS: -2 }).ID, 1e-6)
    expect(spec.point!.y).toBe(at({ T: 250, UGS: -2 }).ID)
    // U_DS = 0: no current at all, so no curve and an axis with sensible decades
    const none = renderToStaticMarkup(createElement(Chart, { spec: chart('transfer', { UDS: 0 }, true) }))
    expect(none).not.toContain('10⁻³⁰⁰')
  })

  it('output characteristics, logarithmic: small currents keep their value, the zero at U_DS = 0 leaves the chart without stretching the axis', () => {
    const cold = { T: 250, UGS: -2 }
    const spec = chart('output', cold, true)
    const i = spec.series[2].x.findIndex((v) => Math.abs(v - 1) < 1e-9)
    expect(at({ ...cold, UDS: 1 }).ID).toBeLessThan(1e-23)
    expectRel(spec.series[2].y[i], at({ ...cold, UDS: 1 }).ID, 1e-6)
    expect(spec.point!.y).toBe(at(cold).ID)
    for (const UDS of [0, 1]) {
      const { series, y, point } = chart('output', { UDS }, true)
      expect(point!.y).toBe(at({ UDS }).ID)
      expect(y.min).toBeGreaterThan(1e-9)
      expect(series[2].y[series[2].x.indexOf(0)]).toBeLessThan(1e-300)
      const drawn = renderToStaticMarkup(createElement(Chart, { spec: chart('output', { UDS }, true) }))
      expect(drawn).toContain('10⁻⁶')
      expect(drawn).not.toMatch(/10⁻[¹²³]/)
    }
  })

  it('C(V): the operating point is exact and lies on the curve', () => {
    for (const p of [{ UGS: 0.419 }, { NA: 1e15, T: 250, UGS: 0.354 }, { type: 'pfet' as const, UGS: 0.419, UBS: 0.2 }]) {
      const spec = chart('cv', p)
      const { x, y } = spec.series[0]
      const cv = capacitanceCurve(at(p).params, C, 2, spec.point!.x, spec.point!.x + 1e-3)
      expect(spec.point!.y).toBeCloseTo(cv.points[0].C / cv.Cox, 6)
      const i = x.findIndex((v) => v >= spec.point!.x)
      const line = i === 0 ? y[0] : y[i - 1] + ((y[i] - y[i - 1]) * (spec.point!.x - x[i - 1])) / (x[i] - x[i - 1])
      expect(line).toBeCloseTo(spec.point!.y, 6)
    }
  })

  it('the linear chart scales its axis to tiny currents too', () => {
    const html = (spec: ChartSpec) => renderToStaticMarkup(createElement(Chart, { spec }))
    const off = html(chart('output', { UGS: -2 }))
    expect(off).not.toContain('>0,5<')
    expect(off).toMatch(/10⁻²⁰/)
    // all 0: still 0 … 1; logarithmic: one decade, not twelve
    const flat = (v: number, log: boolean): ChartSpec => ({ x: { label: 'x', min: 0, max: 1 }, y: { label: 'y', log, min: v, max: v }, series: [{ x: [0, 1], y: [v, v], color: 'fg' }], description: '' })
    expect(html(flat(0, false))).toContain('>0,5<')
    expect(html(flat(1e-12, true)).match(/>10⁻?[⁰¹²³⁴⁵⁶⁷⁸⁹]+</g)).toEqual(['>10⁻¹²<', '>10⁻¹¹<'])
  })

  it('a curve leaves the chart instead of running on flat along its edge', () => {
    for (const log of [false, true]) {
      const spec: ChartSpec = { x: { label: 'x', min: 0, max: 4 }, y: { label: 'y', log, min: 1, max: 100 }, series: [{ x: [0, 1, 2, 3, 4], y: [10, 1e5, 1e9, 1e-3, 1e-5], color: 'fg' }], description: '' }
      const html = renderToStaticMarkup(createElement(Chart, { spec }))
      const d = html.match(/<path d="([^"]+)" fill="none"/)![1]
      const Y = [...d.matchAll(/[ML][\d.-]+ ([\d.-]+)/g)].map((r) => Number(r[1]))
      const [, top, height] = html.match(/<clipPath.*?y="([\d.]+)".*? height="([\d.]+)"/)!.map(Number)
      expect(Y).toHaveLength(5)
      Y.forEach((y, i) => expect(y >= top && y <= top + height, `${log} ${i} ${y}`).toBe(i === 0 || (!log && i > 2)))
    }
  })
  it('shadows: dashed where the curve itself is dashed (U_DSsat, n_i), otherwise solid', () => {
    const mos = at({ UGS: 0.8 })
    const cr = evaluateCrystal({ ...CRYSTAL_INITIAL, ND: 1e14 }, C)
    for (const spec of [mosfetUI.chart('output', mos, mos.params as never, C, { log: false }), crystalUI.chart('densityT', cr, cr.params as never, C, { log: true })]) {
      const html = renderToStaticMarkup(createElement(Chart, { spec, shadows: [{ spec, color: 'teal' }] }))
      const drawn = [...html.matchAll(/<path [^>]*stroke="teal"[^>]*>/g)].map((x) => x[0].includes('stroke-dasharray="4 3"'))
      expect(drawn).toEqual(spec.series.map((x) => !!x.dashed))
      expect(drawn).toContain(true)
      expect(drawn).toContain(false)
    }
  })
  it('shadows of another material or band gap stand at their own voltage, beyond the axis not at all', () => {
    const spec = (key: string, p: Record<string, unknown>, c = C) => {
      const s = evaluateJunction({ ...JUNCTION_INITIAL, ...p }, c)
      return junctionUI.chart(key, s, s.params as never, c, { log: true })
    }
    const wide = withChanges({ Wg_Si: 1.5 })
    for (const key of ['iv', 'caps']) {
      const at = (U: number, shadow: ChartSpec) => {
        const html = renderToStaticMarkup(createElement(Chart, { spec: spec(key, { U }), shadows: [{ spec: shadow, color: 'teal' }] }))
        const cx = (fill: string) => Number(html.match(new RegExp(`<circle cx="([\\d.]+)"[^>]*fill="${fill}"`))?.[1] ?? NaN)
        return [cx('teal'), cx('var\\(--accent-red\\)')]
      }
      for (const U of [0.5, -4]) for (const shadow of [spec(key, { material: 'GaAs', ND: 1e16, U }), spec(key, { U }, wide)]) {
        const [sh, own] = at(U, shadow)
        expect(sh, `${key} ${U}`).toBeCloseTo(own, 6)
      }
      expect(at(0.5, spec(key, { material: 'GaAs', ND: 1e16, U: 1.2 }))[0], key).toBeNaN()
    }
  })
  it('guide lines: only inside the area, what lies outside is named below it; their text lies above the curves', () => {
    const show = (p: Record<string, unknown>) => {
      const s = evaluateBipolar({ ...BIPOLAR_INITIAL, ...p }, C)
      return renderToStaticMarkup(createElement(Chart, { spec: bipolarUI.chart('betaF', s, s.params as never, C, { log: true }) }))
    }
    const lines = (html: string) => html.match(/stroke="var\(--kind-s-border\)" stroke-dasharray/g)?.length ?? 0
    const inside = show({})
    expect(lines(inside)).toBe(2)
    expect(inside).not.toContain('</p>')
    // later in the SVG means above the curve; each text has a row of its own
    const texts = [...inside.matchAll(/<text x="[^"]+" y="([\d.]+)"[^>]*paint-order="stroke"/g)]
    expect(texts).toHaveLength(2)
    expect(texts[0].index).toBeGreaterThan(inside.indexOf('<path'))
    expect(Math.abs(Number(texts[0][1]) - Number(texts[1][1]))).toBeGreaterThanOrEqual(16)
    // f_β = 111 Hz and f_T = 38 Hz lie left of 1 kHz
    const slow = show({ UBE: 0.3, UCE: 5, WB: 10e-4 })
    expect(lines(slow)).toBe(0)
    expect(slow.split('</svg>')[1]).toMatch(/111 Hz.*38,4 Hz/)
  })
  it('C_D over f: for a short storage time the value at small f is not lost to rounding', () => {
    for (const tau of [5e-12, 1e-8, 1e-5]) for (const f of [10, 1e4, 1e9]) {
      const { gd, CD } = diffusionAtFrequency(1, tau, tau, f)
      // g_d + jωC_D/2 = √(1 + jωτ) (C_D is relative to f → 0): the square gives 1 + jωτ again
      const w = 2 * Math.PI * f
      expectRel(gd * CD, tau, 1e-9)
      expect(gd ** 2 - ((w * CD) / 2) ** 2, `${tau} ${f}`).toBeCloseTo(1, 6)
    }
  })

  it('pFET: the texts name the direction of U_th, not that of its magnitude, so they also hold for the depletion type (U_th > 0)', () => {
    const Uth = (p: Partial<MosfetParams>) => mosfetUI.values(at({ type: 'pfet', NK: 1e18, L: 0.1e-4, UGS: 0.3, ...p }), C).Uth
    expect(Uth({})).toBeGreaterThan(0)
    expect(Uth({ UBS: -1 })).toBeLessThan(Uth({}))
    expect(Uth({ NA: 3e17 })).toBeLessThan(Uth({}))
    expect(Uth({ UDS: 2 })).toBeGreaterThan(Uth({}))
    expect(Uth({ T: 350 })).toBeGreaterThan(Uth({}))
    for (const key of ['cutoff', 'bodyEffect', 'substrate', 'shortChannel', 'tempCross']) for (const t of [effectsMirroredDe, effectsMirroredEn]) expect(t[`mosfet.${key}`], key).not.toContain('|U_th|')
  })
})

describe('settings of the constants', () => {
  it('"Reset all" keeps the keyboard focus when there is nothing left to reset: greyed out, not disabled', () => {
    const html = renderToStaticMarkup(createElement(ConstantsSettings, { constants: C, changes: {}, setChanges: () => {}, modelWarnings: [], focus: null }))
    const button = html.match(/<button[^>]*data-slot="button"[^>]*>/)![0]
    expect(button).toContain('aria-disabled="true"')
    expect(button).not.toMatch(/ disabled=/)
  })
})

it('cells of the map meet on whole device pixels, since overlaps and gaps would show as a mesh', () => {
  for (const n of [NX, NY]) {
    for (let pixels = 200; pixels <= 1200; pixels++) {
      const edges = cellEdges(n, pixels)
      expect(edges).toHaveLength(n + 1)
      expect([edges[0], edges[n]]).toEqual([0, pixels])
      expect(edges.every((e, i) => Number.isInteger(e) && (i === 0 || e > edges[i - 1]))).toBe(true)
    }
  }
})
