import { describe, expect, it } from 'vitest'

import { DEFAULTS as C, DEF, sameChanges, validChanges, withChanges } from '@/lib/constants'
import type { Palette } from '@/lib/draw/common'
import { drawBands } from '@/lib/draw/lens'
import { formatInput, formatNumber, formatPrefixed, formatTrim, parseNumber } from '@/lib/format'
import { fillFormula, FORMULAS, mosfetFormulas, shownFormula } from '@/lib/formulas'
import { MIRROR, shownQuantity } from '@/lib/quantities'
import { effectText } from '@/i18n'
import { gradedGrid, makeGrid } from '@/lib/physics/diffusion'
import { reanchor } from '@/lib/particles'
import { junctionPlan, mosfetPlan } from '@/lib/plans'
import { BIPOLAR_INITIAL, evaluateBipolar } from '@/lib/sims/bipolar'
import { CRYSTAL_INITIAL, detectCrystal, evaluateCrystal } from '@/lib/sims/crystal'
import { JUNCTION_INITIAL, evaluateJunction } from '@/lib/sims/junction'
import { MOSFET_INITIAL, evaluateMosfet } from '@/lib/sims/mosfet'
import { crystalTransient, junctionTransient } from '@/lib/transient'
import { fromHash, toHash } from '@/lib/url'
import { bipolarFrame, junctionFrame, mosfetFrame } from '@/lib/view'
import { JUNCTION_INITIAL as J0 } from '@/lib/sims/junction'
import { mosfetUI } from '@/sims/mosfet'
import { bipolarUI, currentParts } from '@/sims/bipolar'
import { crystalUI } from '@/sims/crystal'
import { PARAMS } from '@/lib/params'
import { axisCore, fillFromCoarse, labelSpots, mapOrder } from '@/lib/mapgrid'
import type { SimUI } from '@/sims/types'
import { junctionUI } from '@/sims/junction'
import { computeStored } from '@/lib/stored'
import { makeProcess, zoneProgress } from '@/lib/process'
import { expectRel } from '@/lib/test-utils'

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
  it('transistor in reverse far into forward bias (U_CE = −2 V): finite currents and small-signal values', () => {
    for (const UBE of [0.65, 0.9]) {
      const s = evaluateBipolar({ ...BIPOLAR_INITIAL, UBE, UCE: -2 }, C)
      expect(Math.abs(s.j.C)).toBeLessThan(1e6)
      expect(Number.isFinite(s.beta) && Number.isFinite(s.rBE)).toBe(true)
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
    const t0 = performance.now()
    crystalTransient(evaluateCrystal(p, C), evaluateCrystal({ ...p, light: 1 }, C), C)
    expect(performance.now() - t0).toBeLessThan(1000)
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
    expect(f.ID).toBe('IDrev')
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
      if (['UD', 'w', 'wS', 'EmaxReach', 'js', 'Dn', 'Ln', 'n0p', 'pMaj', 'nMaj', 'sigma', 'jCrystal', 'ID', 'UDSsat', 'UDSsatP'].includes(key)) continue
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
