import { describe, expect, it } from 'vitest'

import { DEFAULTS as C, DEF, DEFS, withChanges, type Constants } from '@/lib/constants'
import {
  BIPOLAR_EFFECTS,
  CRYSTAL_EFFECTS,
  JUNCTION_EFFECTS,
  MOSFET_EFFECTS,
  shownHints,
  type Effect,
} from '@/lib/effects'
import { restrict, violatedLimits } from '@/lib/limits'
import type { Params } from '@/lib/models'
import { diffusionSteady } from '@/lib/physics/diffusion'
import { allFinite } from '@/lib/physics/numeric'
import { injectedExcess, mobility } from '@/lib/physics/semiconductor'
import { BIPOLAR_INITIAL, detectBipolar, evaluateBipolar, type BipolarParams } from '@/lib/sims/bipolar'
import { CRYSTAL_INITIAL, detectCrystal, evaluateCrystal, type CrystalParams } from '@/lib/sims/crystal'
import { JUNCTION_INITIAL, detectJunction, evaluateJunction, neutralExcess, type JunctionParams } from '@/lib/sims/junction'
import { MOSFET_INITIAL, detectMosfet, evaluateMosfet, type MosfetParams } from '@/lib/sims/mosfet'
import { PARAMS, type ParamSpec } from '@/lib/params'
import { expectRel } from '@/lib/test-utils'
import { bipolarFrame } from '@/lib/view'
import { crystalUI } from '@/sims/crystal'

describe('initial states (within 5 %)', () => {
  it('semiconductor: n = 10¹⁶, p = 2.25·10⁴ cm⁻³, exhaustion', () => {
    const s = evaluateCrystal(CRYSTAL_INITIAL, C)
    expectRel(s.eq.n, 1e16, 0.05)
    expectRel(s.eq.p, 2.25e4, 0.05)
    expect(detectCrystal(s, C).case).toBe('exhaustion')
  })
  it('pn junction: U_D = 0.73 V, w = 1.46 µm, j = 0, equilibrium', () => {
    const s = evaluateJunction(JUNCTION_INITIAL, C)
    expectRel(s.UD, 0.73, 0.05)
    expectRel(s.w, 1.46e-4, 0.05)
    expect(Math.abs(s.j.total)).toBeLessThan(1e-12)
    expect(detectJunction(s, C).case).toBe('equilibrium')
  })
  it('bipolar transistor: w_B = 0.90 µm, B between 100 and 120, forward active', () => {
    const s = evaluateBipolar(BIPOLAR_INITIAL, C)
    expectRel(s.wB, 0.9e-4, 0.05)
    expect(s.B).toBeGreaterThan(100)
    expect(s.B).toBeLessThan(120)
    expect(detectBipolar(s, C).case).toBe('active')
  })
  it('MOSFET: U_th = 351 mV, 80 mV per decade, saturation', () => {
    const s = evaluateMosfet(MOSFET_INITIAL, C)
    expectRel(s.Uth, 0.351, 0.05)
    expectRel(s.S, 0.08, 0.05)
    expect(detectMosfet(s, C).case).toBe('saturation')
  })
})

describe('check values of the whole MOSFET', () => {
  it('I_D in the initial state but with U_DS = −0.4 V', () => {
    expectRel(evaluateMosfet({ ...MOSFET_INITIAL, UDS: -0.4 }, C).ID, -9.4e-6)
  })
  it('U_th in the initial state but with U_BS = +0.5 V', () => {
    expectRel(evaluateMosfet({ ...MOSFET_INITIAL, UBS: 0.5 }, C).Uth, 0.303)
  })
  it('the drain current has the same slope on both sides of U_DS = 0', () => {
    const d = 1e-3
    const at = (UDS: number) => evaluateMosfet({ ...MOSFET_INITIAL, UDS }, C, { quick: true }).Ich
    expectRel((at(d) - at(0)) / d, (at(0) - at(-d)) / d, 0.01)
  })
  it('the oxide sees the same field when source and drain only swap their names', () => {
    for (const type of ['nfet', 'pfet'] as const)
      for (const p of [{ dox: 2e-7, UGS: 2.4, UDS: -0.55, UBS: 0 }, { dox: 2.6e-7, UGS: 2, UDS: -1, UBS: -0.5 }, { dox: 2.6e-7, UGS: -1, UDS: -0.5, UBS: -0.2 }]) {
        const [a, b] = [p, { ...p, UGS: p.UGS - p.UDS, UDS: -p.UDS, UBS: p.UBS - p.UDS }].map((q) => evaluateMosfet({ ...MOSFET_INITIAL, type, ...q }, C))
        for (const key of ['Eox', 'jG', 'CGB'] as const) if (b[key] !== 0) expectRel(a[key], b[key], 1e-6)
      }
    expect(violatedLimits('mosfet', { ...MOSFET_INITIAL, dox: 2e-7, UGS: 2.4, UDS: -0.55 }, C)).toContain('oxide')
  })
  it('the surface at the conducting end is inverted exactly where the channel conducts, also with a threshold lowered by U_DS', () => {
    for (const type of ['nfet', 'pfet'] as const)
      for (const L of [0.03e-4, 0.05e-4, 0.1e-4, 10e-4])
        for (const UBS of [0, -1])
          for (const UDS of [-0.5, 0, 1, 3, 5])
            for (let UGS = -1; UGS <= 3; UGS += 0.1) {
              const s = evaluateMosfet({ ...MOSFET_INITIAL, type, L, UGS, UDS, UBS, cut: UDS < 0 ? 1 : 0 }, C)
              const name = JSON.stringify({ type, L, UGS, UDS, UBS, a: s.a })
              // "threshold" reaches ±U_T around 2φ_b, below a = 0 that is about m·U_T
              if (s.a > 0.01) expect(['threshold', 'strong'], name).toContain(s.cross!.state)
              if (s.a < -0.06) expect(['threshold', 'strong'], name).not.toContain(s.cross!.state)
              const end = UDS < 0 ? s.psix.length - 1 : 0
              expect(s.psix[end], name).toBeCloseTo(s.cross!.psis, 6)
              // the oxide carries the same voltage in the lens as in the shown E_ox
              expect(s.cross!.Uox, name).toBeCloseTo(s.Eox * s.params.dox, 6)
            }
  })
  it('matches level 1 in strong inversion', () => {
    const s = evaluateMosfet({ ...MOSFET_INITIAL, UGS: 2, UDS: 3 }, C)
    const a = 2 - s.Uth
    expectRel(s.Ich, (s.K / 2) * a * a * (1 + s.lambda * 3), 0.01)
  })
})

describe('bipolar transistor: electrons through a 20 µm base', () => {
  it('α_T = 0.89 at τ₀ = 1 µs and 0.014 at τ₀ = 10 ns', () => {
    expectRel(evaluateBipolar({ ...BIPOLAR_INITIAL, WB: 20e-4, tau0: 1e-6 }, C).alphaT, 0.89, 0.03)
    expectRel(evaluateBipolar({ ...BIPOLAR_INITIAL, WB: 20e-4, tau0: 10e-9 }, C).alphaT, 0.014, 0.05)
  })
})

describe('pn junction: characteristic', () => {
  const at = (p: Partial<JunctionParams>) => evaluateJunction({ ...JUNCTION_INITIAL, ...p }, C, { quick: true })
  /** U = U_j + j·R, |j| rises with |U| and is the sum of its parts (one message per device) */
  const checkReverse = (p: Partial<JunctionParams>) => {
    const name = JSON.stringify(p)
    const UBR = at({ ...p, U: -0.1 }).br.U
    expect(UBR, name).toBeLessThan(15)
    let last = 0
    let wrong = ''
    for (let i = 0; i <= 60; i++) {
      const U = -UBR - ((16 - UBR) * i) / 60
      const s = at({ ...p, U })
      if (Math.abs(s.Uj + s.R * s.j.total - U) > 1e-3) wrong ||= `voltage at ${U}`
      if (Math.abs(s.j.total) <= last && i > 1) wrong ||= `current at ${U}`
      last = Math.abs(s.j.total)
      const j = s.j
      const parts = j.diffP + j.diffN + j.therm + j.rlz + j.breakdown + j.tunnel + j.photo
      if (Math.abs(parts - j.total) > 1e-9 * Math.abs(j.total)) wrong ||= `sum at ${U}`
    }
    expect(wrong, name).toBe('')
  }
  it('in breakdown the junction holds U_BR and the series resistance limits the current, smoothly and in every material', () => {
    checkReverse({ ND: 1e17 })
    checkReverse({ material: 'Ge', ND: 1e17 })
    checkReverse({ material: 'GaAs', ND: 5e17 })
    checkReverse({ material: 'GaAs', ND: 5e17, light: 0.6 })
    checkReverse({ material: 'GaN', NA: 1e19, ND: 2e18 })
    checkReverse({ metal: true, ND: 1e17 })
    const s = evaluateJunction({ ...JUNCTION_INITIAL, ND: 1e17, U: -16 }, C)
    expectRel(s.j.total, -(16 - s.br.U) / s.R, 0.01)
    expectRel(s.gd, 1 / s.R, 0.01)
    const a = at({ material: 'GaAs', ND: 5e17, U: -16 })
    expectRel(a.Uj, -a.br.U, 0.001)
    expect(Math.abs(a.j.total)).toBeGreaterThan(1000)
  })
  it('the Zener current passes through zero at U = 0 without a jump', () => {
    for (const material of ['Si', 'Ge'] as const) {
      const p = { material, NA: 1e19, ND: 1e19 }
      expectRel(at({ ...p, U: -2e-6 }).j.breakdown, 2 * at({ ...p, U: -1e-6 }).j.breakdown, 0.01)
    }
  })
  it('in forward bias the current always rises, even if the depletion zone almost fills a thin region', () => {
    for (const material of ['Si', 'GaAs'] as const)
      for (const metal of [false, true])
        for (const ND of [1e14, 4.5e14])
          for (const Wn of [0.8e-4, 1.2e-4]) {
            const p = { material, metal, ND, Wn, T: metal ? 400 : 300 }
            const top = material === 'GaAs' ? 1.4 : 1
            let last = 0
            let wrong = ''
            for (let i = 20; i <= 150; i++) {
              const U = (top * i) / 150
              const j = at({ ...p, U }).j.total
              if (!(j > last)) wrong ||= `${U}: ${j} after ${last}`
              last = j
            }
            expect(wrong, JSON.stringify(p)).toBe('')
          }
  })
  it('C_D is the change of the stored charge, even in a short neutral region', () => {
    for (const p of [{}, { Wn: 50e-4 }, { Wn: 5e-4 }, { Wp: 0.1e-4, Wn: 0.1e-4, NA: 1e17, ND: 1e17 }]) {
      const charge = (s: ReturnType<typeof at>) =>
        (['p', 'n'] as const).reduce((acc, side) => {
          const { x, ex } = neutralExcess(C, s, side)
          let sum = 0
          for (let i = 1; i < x.length; i++) sum += 0.5 * (ex[i] + ex[i - 1]) * (x[i] - x[i - 1])
          return acc + C.q * sum
        }, 0)
      const a = at({ ...p, U: 0.4 })
      // a small change of the boundary value only, so that the depletion width stays the same
      const d = 1e-4
      const grow = (sd: typeof a.n) => ({ ...sd, excess: sd.excess + ((sd.excess + sd.minor0) * d) / a.mat.UT })
      const b = { ...a, p: grow(a.p), n: grow(a.n) }
      expectRel(a.CD, (charge(b) - charge(a)) / d, 0.05)
    }
  })
  it('in strong injection the stored charge, and with it C_D, grows only as e^(U/2U_T)', () => {
    const p = { NA: 1e17, ND: 1e15, Wp: 20e-4, Wn: 20e-4 }
    for (const U of [0.3, 0.55, 0.65, 0.8]) {
      const s = at({ ...p, U })
      const charge = (d: number) =>
        (['p', 'n'] as const).reduce((acc, side) => {
          const { x, ex } = neutralExcess(C, s, side, injectedExcess(s.mat.ni, s[side].N, s.Uj + d, s.mat.UT))
          let sum = 0
          for (let i = 1; i < x.length; i++) sum += 0.5 * (ex[i] + ex[i - 1]) * (x[i] - x[i - 1])
          return acc + C.q * sum
        }, 0)
      expectRel(s.CD, (charge(1e-4) - charge(-1e-4)) / 2e-4, 0.05)
    }
  })
  it('"short neutral region, more current" stays away from the Schottky diode, whose current the minorities do not carry', () => {
    const p = { ND: 1e16, U: 0.25, Wn: 5e-4 }
    const hints = (metal: boolean) => detectJunction(at({ ...p, metal }), C).hints
    const short = at({ ...p, metal: true })
    expectRel(short.js, at({ ...p, metal: true, Wn: 300e-4 }).js, 1e-3)
    expect(short.j.diffN / short.j.total).toBeLessThan(1e-4)
    expect(hints(true)).not.toContain('shortRegion')
    expect(hints(false)).toContain('shortRegion')
  })
  it('"C_D dominates" appears only where it is true', () => {
    const hints = (p: Partial<JunctionParams>) => detectJunction(at(p), C).hints
    expect(hints({ NA: 1e17, ND: 1e17, U: 0.2 })).not.toContain('capForward')
    expect(hints({ NA: 1e19, ND: 1e19, U: 0.1 })).not.toContain('capForward')
    expect(hints({ material: 'GaN', NA: 1e17, ND: 1e17, U: 2 })).not.toContain('capForward')
    expect(hints({ U: 0.4 })).toContain('capForward')
    expect(hints({ U: -2 })).toContain('capReverse')
  })
})

describe('bipolar transistor: hints and characteristics', () => {
  const at = (p: Partial<BipolarParams>) => evaluateBipolar({ ...BIPOLAR_INITIAL, ...p }, C)
  const hints = (p: Partial<BipolarParams>) => detectBipolar(at(p), C).hints
  it('j_C rises with U_BE, even just before the base is punched through', () => {
    for (const p of [
      { NE: 1e18, NB: 1e15, NC: 1e14, WB: 1e-4, UCE: 1 },
      { NE: 1e17, NB: 1e16, NC: 1e14, WB: 0.3e-4, UCE: 10 },
    ]) {
      let last = 0
      let wrong = ''
      for (let UBE = 0.4; UBE <= 0.6; UBE += 0.005) {
        const s = at({ ...p, UBE })
        if (s.punch) continue
        if (!(s.j.C > last)) wrong ||= `${UBE}: ${s.j.C} after ${last}`
        last = s.j.C
      }
      expect(last).toBeGreaterThan(0)
      expect(wrong, JSON.stringify(p)).toBe('')
    }
  })
  it('up to punch-through w_B is what the depletion zones leave of the base, not a lower limit of the calculation', () => {
    const p = { NB: 1e16, WB: 5e-5 }
    const { UCE: edge } = restrict('bipolar', { ...BIPOLAR_INITIAL, ...p, UCE: 1 }, { UCE: 20 }, C) as unknown as BipolarParams
    for (const UCE of [1, edge, edge + 0.01]) {
      const s = at({ ...p, UCE })
      expect(s.punch).toBe(UCE > edge)
      expect(s.wB).toBe(Math.max(0, p.WB - s.bBE - s.bBC))
      const { n, p: holes, WL, E } = s.profiles!
      const { L } = bipolarFrame(s).scalars
      expect(allFinite([L, s.j.E, s.j.B, s.j.C, ...n, ...holes, ...WL, ...E]), `${UCE}`).toBe(true)
    }
    expect(at({ ...p, UCE: edge }).wB).toBeLessThan(1e-5 * p.WB)
  })
  it('j_C does not fall with U_CE, even if the depletion zone almost fills a thin collector', () => {
    for (const p of [{ NC: 1e15, WC: 0.3e-4 }, { NC: 1e15, WC: 0.3e-4, NB: 1e16 }, { type: 'pnp' as const, NC: 1e14, WC: 1e-4, NB: 1e16 }, { NC: 1e15, WC: 0.3e-4, UBE: 0.8 }]) {
      const name = JSON.stringify(p)
      const end = at({ ...p, UCE: 1 }).j.C
      let max = -Infinity
      let reached = false
      for (let i = 0; i <= 60; i++) {
        const prm = { ...BIPOLAR_INITIAL, ...p, UCE: -0.2 + i * 0.02 }
        const s = evaluateBipolar(prm, C, { quick: true })
        expect(s.j.C, `${name} ${prm.UCE}`).toBeGreaterThan(max - 0.01 * end)
        max = Math.max(max, s.j.C)
        // once allowed, always allowed: no gap in the slider
        const ok = violatedLimits('bipolar', prm as unknown as Params, C).length === 0
        expect(ok || !reached, `${name} ${prm.UCE}`).toBe(true)
        reached ||= ok
      }
      expect(reached).toBe(true)
    }
  })
  it('the reverse current of the emitter does not multiply when the depletion zone fills it completely', () => {
    for (const type of ['npn', 'pnp'] as const) {
      const thin = (UBE: number) => at({ type, NE: 1e17, NB: 1e17, NC: 1e15, WE: 0.1e-4, UBE })
      expect(thin(-5).EcE).toBeGreaterThan(0)
      expect(thin(-5).j.pE / thin(-0.1).j.pE, type).toBeLessThan(3)
    }
  })
  it('beyond U_D j_C does not fall with U_BE, nor with U_CE in saturation', () => {
    for (const p of [{ NB: 3e15, NC: 3e15 }, { type: 'pnp' as const, NE: 1e18, NB: 3e15, NC: 1e17, T: 400, UCE: 1 }]) {
      const upTo = (UBE: number) => evaluateBipolar({ ...BIPOLAR_INITIAL, ...p, UBE }, C, { quick: true })
      let last = 0
      for (let i = 0; i <= 30; i++) {
        const s = upTo(0.6 + i * 0.01)
        expect(s.j.C, `${JSON.stringify(p)} ${s.params.UBE}`).toBeGreaterThan(last * (1 - 1e-9))
        last = s.j.C
      }
      expect(upTo(0.9).params.UBE).toBeGreaterThan(upTo(0.9).UD_BE)
    }
    // U_BE far above U_D, thin collector: no notch in the output characteristic
    let last = -Infinity
    for (let i = 0; i <= 60; i++) {
      const s = at({ type: 'pnp', NE: 1.7e17, NB: 2.8e15, WB: 0.088e-4, NC: 1.4e14, WC: 0.15e-4, T: 450, UCE: -0.2 + i * 0.02 })
      expect(s.j.C, `${s.params.UCE}`).toBeGreaterThan(last)
      last = s.j.C
    }
  })
  it('without U_CE no current flows out of the collector, even far above U_D of the BC junction, and j_C never falls with U_CE', () => {
    const devices: Partial<BipolarParams>[] = [
      {},
      { NE: 1e18, NB: 1e16, NC: 1e17 },
      { NC: 1e18 },
      { NB: 1e16, NC: 1e15, T: 420 },
      { NE: 3e17, NB: 1e17, NC: 1e18, T: 250 },
      { WB: 0.3e-4, tau0: 1e-8, NC: 1e14 },
    ]
    for (const type of ['npn', 'pnp'] as const)
      for (const p of devices)
        for (let UBE = 0.3; UBE < 0.905; UBE += 0.05) {
          const s = (UCE: number) => evaluateBipolar({ ...BIPOLAR_INITIAL, ...p, type, UBE, UCE }, C, { quick: true })
          const name = JSON.stringify({ ...p, type, UBE })
          expect(s(0).j.C, name).toBeLessThan(0)
          expect(s(0).j.E, name).toBeGreaterThan(0)
          const max = Math.abs(s(1).j.C)
          let last = -Infinity
          for (let i = -80; i <= 60; i++) {
            const { j, UjBE, UjBC, mat } = s(i / 40)
            expect(j.C, `${name} ${i / 40}`).toBeGreaterThan(last - 1e-3 * max)
            expectRel(j.B + j.C, j.E, 1e-9)
            // inverse: the emitter collects
            if (UjBC - UjBE > 5 * mat.UT) expect(j.E, `${name} ${i / 40}`).toBeLessThan(0)
            last = Math.max(last, j.C)
          }
        }
  })
  it('U_CE leaves the density at the emitter side of the base alone (p. 207), so j_B only falls out of saturation', () => {
    const devices: Partial<BipolarParams>[] = [{}, { NB: 1e16 }, { T: 400 }, { NE: 3e17, NB: 2e15, NC: 2e14 }, { NC: 1e18 }, { WB: 5e-4, tau0: 1e-8, NC: 1e14 }, { NC: 1e14, WC: 300e-4, NB: 1e16, WB: 0.3e-4, tau0: 1e-8 }]
    for (const type of ['npn', 'pnp'] as const)
      for (const p of devices)
        for (const UBE of [0.5, 0.65, 0.75, 0.8, 0.86, 0.9]) {
          const s = (UCE: number) => evaluateBipolar({ ...BIPOLAR_INITIAL, ...p, type, UBE, UCE }, C, { quick: true })
          const name = JSON.stringify({ ...p, type, UBE })
          let last = Infinity
          for (let i = -20; i <= 60; i++) {
            const { j, exE } = s(i / 100)
            expect(exE, name).toBe(s(1).exE)
            expect(j.B, `${name} ${i / 100}`).toBeLessThanOrEqual(last * (1 + 1e-6))
            last = j.B
          }
        }
  })
  it('the junctions share U_CE, except where a current into the collector drops across the bulk', () => {
    for (const UBE of [0.3, 0.65, 0.86])
      for (const UCE of [-2, -0.5, 0, 0.1, 0.3, 5]) {
        const s = at({ UBE, UCE })
        const left = s.UjBE - s.UjBC - UCE
        if (s.j.C > 0) expect(left, `${UBE} ${UCE}`).toBeCloseTo(0, 9)
        else expect(left, `${UBE} ${UCE}`).toBeGreaterThanOrEqual(0)
      }
  })
  it('the Fermi levels at emitter and collector lie U_CE apart, and no density jumps, even far above U_D of the BC junction', () => {
    for (const type of ['npn', 'pnp'] as const)
      for (const UBE of [0, 0.65, 0.86])
        for (const UCE of [-2, -0.65, 0, 0.1, 0.3]) {
          const pr = evaluateBipolar({ ...BIPOLAR_INITIAL, type, UBE, UCE }, C).profiles!
          const W = type === 'npn' ? pr.WFn : pr.WFp
          const last = pr.x.length - 1
          const name = `${type} ${UBE} ${UCE}`
          expect(Math.abs(W[last] - W[0]), name).toBeCloseTo(Math.abs(UCE), 6)
          // from the base side of the base-collector zone to its collector side
          const majority = type === 'npn' ? pr.n : pr.p
          for (let i = last - 105; i <= last - 95; i++) expect(Math.abs(Math.log(majority[i] / majority[i - 1])), `${name} ${i}`).toBeLessThan(0.7)
        }
  })
  it('the base-collector zone fits the barrier left at its junction: the bands have no step, and E is their slope up to the contact', () => {
    for (const type of ['npn', 'pnp'] as const)
      for (const p of [{}, { NC: 1e14, WC: 300e-4 }, { NC: 1e14, WC: 0.1e-4 }, { NB: 1e16, WB: 10e-4, NC: 1e17, WC: 1e-4 }])
        for (const UBE of [0, 0.65, 0.86])
          for (const UCE of [-0.8, -0.65, -0.2, 0, 0.1]) {
            const s = evaluateBipolar({ ...BIPOLAR_INITIAL, ...p, type, UBE, UCE }, C)
            const pr = s.profiles!
            const name = JSON.stringify({ ...p, type, UBE, UCE })
            const from = pr.x.findIndex((x) => x >= s.params.WE + s.params.WB - s.bBC)
            for (let i = from + 1; i < pr.x.length; i++) {
              const step = pr.phi[i] - pr.phi[i - 1]
              const dx = pr.x[i] - pr.x[i - 1]
              const peak = Math.max(...pr.blocks!.filter((b) => b.x1 > pr.x[i - 1] && b.x0 < pr.x[i]).map((b) => Math.max(Math.abs(b.E0), Math.abs(b.E1))), Math.abs(pr.E[i]), Math.abs(pr.E[i - 1]))
              expect(Math.abs(step), `${name} ${i}`).toBeLessThan(1.3 * peak * dx + 2e-4)
            }
          }
  })
  it('a thin, lightly doped collector shows no field beyond breakdown where only the rest of U_BC drops across it', () => {
    for (const p of [{ UBE: 0.86, UCE: 0 }, { UBE: 0.8, UCE: -0.1 }, { UBE: 0.68, UCE: -0.7 }]) {
      const pr = evaluateBipolar({ ...BIPOLAR_INITIAL, NC: 1e14, WC: 0.11e-4, ...p }, C).profiles!
      // up to 5 % before the contact, where n ends at its equilibrium value and ln n falls steeply
      expect(Math.max(...pr.E.slice(-100, -5).map(Math.abs)), JSON.stringify(p)).toBeLessThan(1e5)
    }
  })
  it('"Emitter doping" appears only when it is to blame, and the low current comes first', () => {
    for (const p of [{ UBE: 0.3 }, { UBE: 0.3, NE: 1e20 }, { UBE: 0.3, type: 'pnp' as const }, { UCE: 0 }]) expect(hints(p), JSON.stringify(p)).not.toContain('emitterDoping')
    expect(hints({ NE: 1e17, NB: 1e17 })).toContain('emitterDoping')
    expect(hints({ UBE: 0.3 })[0]).toBe('lowCurrent')
    expect(hints({ UBE: 0.1 })[0]).toBe('lowCurrent')
    expect(hints({ NB: 1e15, NC: 1e17, WB: 5e-4 }).slice(0, 2)).toContain('earlyStrong')
    // the avalanche reverses j_B, yet recombination stays small
    const aval = { NB: 5e17, NC: 5e17, UCE: 5 }
    expect(at(aval).j.B).toBeLessThan(0)
    expect(hints(aval)).not.toContain('lowCurrent')
  })
  it('U_ea exists only in forward active mode and comes from the narrowing base', () => {
    const normal = at({}).Uea
    for (const UBE of [0.05, 0.2, 0.4]) expectRel(at({ UBE }).Uea, normal, 0.05)
    // onset of the avalanche: there the slope of j_C is not that of the base
    expect(at({ NB: 5e17, NC: 5e17, UCE: 4 }).Uea).toBeGreaterThan(50)
    for (const p of [{ UCE: 0.1 }, { UCE: 0.2 }, { UBE: 0 }, { UBE: 0, UCE: -0.65 }]) expect(at(p).Uea, JSON.stringify(p)).toBeNaN()
  })
})

type Runner<P> = { initial: P; detect: (p: P) => { case: string; hints: string[] } }

const runners = {
  crystal: { initial: CRYSTAL_INITIAL, detect: (p: CrystalParams) => detectCrystal(evaluateCrystal(p, C), C) },
  junction: { initial: JUNCTION_INITIAL, detect: (p: JunctionParams) => detectJunction(evaluateJunction(p, C), C) },
  bipolar: { initial: BIPOLAR_INITIAL, detect: (p: BipolarParams) => detectBipolar(evaluateBipolar(p, C), C) },
  mosfet: { initial: MOSFET_INITIAL, detect: (p: MosfetParams) => detectMosfet(evaluateMosfet(p, C), C) },
}

/** Parameters for the other keys of an effect */
const variants: Record<string, object> = {
  ntc: { ...CRYSTAL_INITIAL, material: 'Ge', ND: 1e13, T: 450 },
  saturation_crystal: { ...CRYSTAL_INITIAL, ND: 1e15, U: 20, length: 1e-4 },
  shortSample: { ...CRYSTAL_INITIAL, light: 0.3, tau0: 10e-6, length: 10e-4 },
  longRegion: { ...JUNCTION_INITIAL, U: 0.3, tau0: 10e-9 },
  recombination: { ...JUNCTION_INITIAL, U: 0.15 },
  strong: { ...JUNCTION_INITIAL, U: 0.6 },
  zener: { ...JUNCTION_INITIAL, NA: 1e19, ND: 1e19, U: -1 },
  zenerAvalanche: { ...JUNCTION_INITIAL, NA: 5e17, ND: 5e17, U: -8 },
  temperature_junction: { ...JUNCTION_INITIAL, T: 400, U: -1 },
  capReverse: { ...JUNCTION_INITIAL, U: -2 },
  solar: { ...JUNCTION_INITIAL, U: 0.3, light: 0.6 },
  heat: { ...JUNCTION_INITIAL, U: 0.6 },
  longBase: { ...BIPOLAR_INITIAL, WB: 20e-4, tau0: 10e-9 },
  earlyStrong: { ...BIPOLAR_INITIAL, NB: 1e15, NC: 1e17, WB: 5e-4 },
  highCurrent: { ...BIPOLAR_INITIAL, UBE: 0.8 },
  triode: { ...MOSFET_INITIAL, UDS: 0.2 },
  pinch: { ...MOSFET_INITIAL, UDS: 0.65 },
}

function reach<P>(name: keyof typeof runners, effects: Effect<P>[], extra: string[]) {
  const r = runners[name] as unknown as Runner<P>
  describe(`${name}: every case and hint can be reached within the limits of the controls`, () => {
    for (const e of effects) {
      if (e.kind === 'process' || e.kind === 'chart') continue
      it(`${e.id} ${e.key}`, () => {
        expect(violatedLimits(name, { ...r.initial, ...e.patch } as Params, C)).toEqual([])
        const d = r.detect({ ...r.initial, ...e.patch })
        const got = e.kind === 'case' ? [d.case] : d.hints
        expect(got, JSON.stringify(d)).toContain(e.key)
        // the card shows only two hints: that of the step must be one of them
        if (e.kind === 'hint') expect(shownHints(d), JSON.stringify(d)).toContain(e.key)
      })
      for (const k of e.also ?? []) {
        it(`${e.id} ${k}`, () => {
          const p = (variants[`${k}_${name}`] ?? variants[k]) as P | undefined
          expect(p, `parameters for ${k}`).toBeDefined()
          expect(violatedLimits(name, p as Params, C)).toEqual([])
          const d = r.detect(p as P)
          expect([d.case, ...d.hints], JSON.stringify(d)).toContain(k)
        })
      }
    }
    for (const [k, p] of extra.map((k) => [k, variants[k]] as const)) {
      it(`also ${k}`, () => {
        expect(violatedLimits(name, p as Params, C)).toEqual([])
        const d = r.detect(p as P)
        expect([d.case, ...d.hints]).toContain(k.replace(/_.*/, ''))
      })
    }
  })
}

reach('crystal', CRYSTAL_EFFECTS, [])
reach('junction', JUNCTION_EFFECTS, [])
reach('bipolar', BIPOLAR_EFFECTS, [])
reach('mosfet', MOSFET_EFFECTS, [])

describe('constants at their limits', () => {
  it('bipolar transistor and MOSFET stay finite, for every constant and every type', () => {
    for (const d of DEFS) {
      if (d.group === 'limits' || d.group === 'detection' || (d.material && d.material !== 'Si' && d.material !== 'SiO2')) continue
      for (const v of [d.min, d.max]) {
        const c = withChanges({ [d.key]: v })
        for (const type of ['npn', 'pnp'] as const) {
          const s = evaluateBipolar({ ...BIPOLAR_INITIAL, type }, c, { quick: true })
          expect(allFinite([s.j.E, s.j.B, s.j.C, s.wB]), `${d.key} = ${v}, ${type}`).toBe(true)
          for (const p of [{ UCE: 0.1 }, { UBE: 0, UCE: -0.65 }, { UBE: 0.86, UCE: 0 }]) {
            const pr = evaluateBipolar({ ...BIPOLAR_INITIAL, ...p, type }, c).profiles!
            for (const f of ['n', 'p', 'WL', 'WV', 'WFn', 'WFp', 'E', 'phi'] as const) expect(allFinite(pr[f]), `${d.key} = ${v}, ${type}, ${JSON.stringify(p)}, ${f}`).toBe(true)
          }
        }
        for (const type of ['nfet', 'pfet'] as const) {
          const s = evaluateMosfet({ ...MOSFET_INITIAL, type }, c, { quick: true })
          expect(allFinite([s.ID, s.Uth, s.gm, s.Eox]), `${d.key} = ${v}, ${type}`).toBe(true)
        }
      }
    }
  })
})

describe('constants inside their range of trust', () => {
  it('deep in inverse operation j_C keeps falling with U_CE, since the voltage at the junction is found for any k and q', () => {
    for (const c of [withChanges({ k: 0.5 * C.k }), withChanges({ q: 2 * C.q }), withChanges({ k: 2 * C.k })])
      for (const T of [250, 300]) {
        const at = (UCE: number) => evaluateBipolar({ ...BIPOLAR_INITIAL, T, UCE }, c)
        let last = Infinity
        for (let UCE = -0.3; UCE > -2.01; UCE -= 0.1) {
          const s = at(UCE)
          expect(s.j.C, `${c.k} ${c.q} ${T} ${UCE}`).toBeLessThan(last)
          expect(Math.abs(s.gm), `${c.k} ${c.q} ${T} ${UCE}`).toBeLessThan(0.5 * Math.abs(s.j.C) / s.mat.UT)
          last = s.j.C
        }
      }
  })
})

describe('n_i below the smallest number (k at its lower limit)', () => {
  it('U_D stays close to the band gap, and nothing flows below it', () => {
    const c = withChanges({ k: DEF.k.min })
    const b = evaluateBipolar(BIPOLAR_INITIAL, c)
    expect(b.mat.ni).toBe(0)
    expectRel(b.UD_BE, b.mat.Wg, 0.01)
    expect([b.j.E, b.j.B, b.j.C].map(Math.abs)).toEqual([0, 0, 0])
    const j = evaluateJunction({ ...JUNCTION_INITIAL, U: 0.5 }, c, { quick: true })
    expectRel(j.UD, j.mat.Wg, 0.01)
    expect(j.j.total).toBe(0)
  })
  it('levels and densities of the junction stay finite, with one Fermi level everywhere in equilibrium', () => {
    for (const c of [withChanges({ k: DEF.k.min }), withChanges({ q: DEF.q.max })])
      for (const material of ['Si', 'Ge', 'GaAs', 'GaN'] as const)
        for (const metal of [false, true])
          for (const U of [-5, -0.3, 0, 0.3, 1])
            for (const light of [0, 0.6]) {
              const s = evaluateJunction({ ...JUNCTION_INITIAL, material, metal, U, light, hnu: 3.5 }, c)
              const pr = s.profiles!
              const name = JSON.stringify({ material, metal, U, light, k: c.k })
              for (const f of ['n', 'p', 'WL', 'WV', 'WFn', 'WFp', 'E', 'phi'] as const) expect(allFinite(pr[f]), `${name} ${f}`).toBe(true)
              if (U === 0 && light === 0) for (let i = 0; i < pr.x.length; i++) expect(Math.abs(pr.WFn[i] - pr.WFp[i]), name).toBeLessThan(1e-3)
            }
  })
})

describe('semiconductor with light and voltage', () => {
  const at = (p: Partial<CrystalParams>, quick = false) => evaluateCrystal({ ...CRYSTAL_INITIAL, ...p }, C, { quick })
  const gaas: Partial<CrystalParams> = { material: 'GaAs', ND: 0, NA: 3e13, length: 50e-4, tau0: 1e-6, U: 5, light: 0.4, hnu: 2 }
  const weakSi: Partial<CrystalParams> = { ND: 1e14, U: 5, light: 0.05 }

  it('the excess has converged: one more step hardly changes it', () => {
    for (const p of [gaas, weakSi]) {
      const s = at(p)
      const n = s.eq.n + s.maxExcess
      const h = s.eq.p + s.maxExcess
      const D = (n + h) / (n / s.Dp + h / s.Dn)
      const mu = (n - h) / ((n * s.E) / s.vp + (h * s.E) / s.vn)
      const x = s.grid!
      const g = x.map((xi) => (Math.abs(xi / s.params.length - s.params.lamp) <= s.coneHalf ? s.g0 : 0))
      const next = diffusionSteady(x, { D, v: mu * s.E, tau: s.tau, g }, { kind: 'value', value: 0 }, { kind: 'value', value: 0 })
      expectRel(Math.max(...next), s.maxExcess, 0.02)
    }
  })
  it('the quick calculation (map, limits) gives the same excess and current', () => {
    for (const p of [gaas, weakSi, { U: 5, light: 0.5 }]) {
      const s = at(p)
      const k = at(p, true)
      expectRel(k.maxExcess, s.maxExcess, 0.05)
      expectRel(k.meanExcess, s.meanExcess, 0.05)
      expectRel(k.j, s.j, 0.05)
      expectRel(k.sigma, s.sigma, 0.05)
    }
  })
  it('the excess in n-type silicon drifts as fast as the holes, even in saturation', () => {
    for (const length of [1e-4, 10e-4, 30e-4]) {
      const s = at({ length, U: 20, light: 0.5 })
      expectRel(s.muAmbi * s.E, s.vp, 0.01)
    }
  })
  it('the diffusion current in a short bar is the same right up to the contact', () => {
    const length = 30e-4
    const s = at({ length, tau0: 100e-6, light: 0.5 })
    const jn = (u: number) => crystalUI.readout(s, crystalUI.frame(s), u, 'densities').find((r) => r.q === 'j_n,diff')!.v
    for (const u of [0, 0.001]) {
      expectRel(jn(u), jn(0.01), 0.01)
      expectRel(jn(1 - u), jn(0.99), 0.01)
    }
  })
})

describe('semiconductor: hint "who scatters"', () => {
  const at = (o: Partial<CrystalParams>) => evaluateCrystal({ ...CRYSTAL_INITIAL, ...o }, C)
  it('follows the mobility of the carriers that carry the current, holes in a p semiconductor', () => {
    const scatters = (o: Partial<CrystalParams>) => detectCrystal(at(o), C).hints.includes('scattering')
    const rises = (o: { material: CrystalParams['material']; T: number }, k: 'n' | 'p', N: number) => mobility(C, o.material, k, N, o.T + 5) > mobility(C, o.material, k, N, o.T - 5)
    const si = { material: 'Si' as const, T: 300 }
    expect([rises(si, 'n', 1e18), rises(si, 'p', 1e18)]).toEqual([true, false])
    expect(scatters({ ...si, ND: 0, NA: 1e18 })).toBe(false)
    expect(scatters({ ...si, ND: 1e18, NA: 0 })).toBe(true)
    const gan = { material: 'GaN' as const, T: 350 }
    expect([rises(gan, 'n', 1e18), rises(gan, 'p', 1e18)]).toEqual([false, true])
    expect(scatters({ ...gan, ND: 0, NA: 1e18 })).toBe(true)
    expect(scatters({ ...gan, ND: 1e18, NA: 0 })).toBe(false)
  })
})

describe('semiconductor: freeze-out with both dopings', () => {
  const at = (o: Partial<CrystalParams>) => evaluateCrystal({ ...CRYSTAL_INITIAL, ...o }, C)
  const caseOf = (o: Partial<CrystalParams>) => detectCrystal(at(o), C).case
  it('low-level injection only where the light raises the minorities well above their equilibrium', () => {
    const weak = { light: 0.05, tau0: 1e-8 }
    expect(caseOf(weak)).toBe('weakInjection')
    expect(caseOf({ ...weak, material: 'Ge', ND: 1e13, T: 400 })).toBe('intrinsic')
    expect(caseOf({ ...weak, material: 'Ge', ND: 0, light: 0.01 })).toBe('intrinsic')
    expect(caseOf({ material: 'Ge', ND: 1e15, T: 500, light: 0.05, tau0: 1e-6 })).toBe('intrinsic')
    let seen = 0
    for (const material of ['Si', 'Ge', 'GaAs'] as const)
      for (const ND of [0, 1e13, 1e15, 1e17])
        for (const T of [250, 300, 400, 500, 700])
          for (const light of [0.01, 0.05, 0.3]) {
            const s = at({ material, ND, T, light, tau0: 1e-8 })
            if (detectCrystal(s, C).case !== 'weakInjection') continue
            seen++
            expect(s.maxExcess / s.minority0, `${material} ${ND} ${T} ${light}`).toBeGreaterThanOrEqual(10)
          }
    expect(seen).toBeGreaterThan(10)
  })
  it('the carriers count, not the donors, some of which stay ionised through the acceptors at any temperature', () => {
    for (const [ND, NA] of [[1e17, 8e16], [8e16, 1e17]]) {
      const cold = at({ ND, NA, T: 70 })
      expect(cold.ionized).toBeGreaterThan(0.8)
      expect(Math.max(cold.eq.n, cold.eq.p)).toBeLessThan(0.4 * 2e16)
      expect(caseOf({ ND, NA, T: 70 })).toBe('freezeout')
      expect(caseOf({ ND, NA, T: 300 })).toBe('exhaustion')
      const end = crystalUI.marks(cold, C, 'T').find((k) => k.key === 'freezeEnd')!.at
      expect(caseOf({ ND, NA, T: end - 5 })).toBe('freezeout')
      expect(caseOf({ ND, NA, T: end })).toBe('exhaustion')
    }
  })
  it('full compensation stays compensation in the cold and has no end of freeze-out', () => {
    for (const NA of [1e16, 0.999e16]) {
      expect(caseOf({ ND: 1e16, NA, T: 50 })).toBe('compensation')
      expect(crystalUI.marks(at({ ND: 1e16, NA }), C, 'T').map((k) => k.key)).not.toContain('freezeEnd')
    }
  })
})

describe('semiconductor: hint about the minorities', () => {
  const hints = (p: Partial<CrystalParams>) => runners.crystal.detect({ ...CRYSTAL_INITIAL, ...p }).hints
  it('appears only when they really are far below n_i', () => {
    expect(hints({ ND: 1e16, NA: 1e16 })).not.toContain('minorities')
    expect(hints({ material: 'Ge', ND: 1e18, NA: 1e18 })).not.toContain('minorities')
    expect(hints({ ND: 1e16, NA: 0.95e16 })).toContain('minorities')
  })
  it('does not appear under light, where n·p is far above n_i²', () => {
    for (const light of [0.01, 0.5]) expect(hints({ light })).not.toContain('minorities')
    // photons below the band gap change nothing
    expect(hints({ light: 0.5, hnu: 1 })).toContain('minorities')
  })
})

describe('further cases without a K number', () => {
  it('pn: equilibrium, reverse with diffusion current for Ge', () => {
    expect(runners.junction.detect(JUNCTION_INITIAL).case).toBe('equilibrium')
    expect(runners.junction.detect({ ...JUNCTION_INITIAL, material: 'Ge', U: -5 }).hints).toContain('reverseDiff')
    expect(runners.junction.detect({ ...JUNCTION_INITIAL, U: -5 }).hints).toContain('reverseGen')
  })
  it('bipolar: equilibrium, saturation, cutoff', () => {
    expect(runners.bipolar.detect({ ...BIPOLAR_INITIAL, UBE: 0, UCE: 0 }).case).toBe('equilibrium')
    expect(runners.bipolar.detect({ ...BIPOLAR_INITIAL, UCE: 0.1 }).case).toBe('saturation')
    expect(runners.bipolar.detect({ ...BIPOLAR_INITIAL, UBE: -1 }).case).toBe('cutoff')
  })
  it('MOSFET: all six states under the gate over U_GS', () => {
    const seen = new Set<string>()
    for (let U = -3; U <= 3; U += 0.02) {
      seen.add(evaluateMosfet({ ...MOSFET_INITIAL, UGS: U, UDS: 0 }, C).cross!.state)
    }
    expect([...seen].sort()).toEqual(['accumulation', 'depletion', 'flatband', 'strong', 'threshold', 'weak'])
  })
})

type Sweep<P> = { initial: P; specs: readonly ParamSpec[]; values: (p: P) => number[] }

const sweeps = {
  crystal: {
    initial: CRYSTAL_INITIAL,
    specs: PARAMS.crystal,
    values: (p: CrystalParams) => {
      const s = evaluateCrystal(p, C)
      return [s.eq.n, s.eq.p, s.j, s.sigma, s.L, s.maxExcess]
    },
  },
  junction: {
    initial: JUNCTION_INITIAL,
    specs: PARAMS.junction,
    values: (p: JunctionParams) => {
      const s = evaluateJunction(p, C)
      return [s.j.total, s.UD, s.w, s.Uj, s.gd, s.CD, s.Cs, s.Tj]
    },
  },
  bipolar: {
    initial: BIPOLAR_INITIAL,
    specs: PARAMS.bipolar,
    values: (p: BipolarParams) => {
      const s = evaluateBipolar(p, C)
      return [s.j.E, s.j.B, s.j.C, s.wB, s.alphaT, s.gamma]
    },
  },
  mosfet: {
    initial: MOSFET_INITIAL,
    specs: PARAMS.mosfet,
    values: (p: MosfetParams) => {
      const s = evaluateMosfet(p, C)
      return [s.ID, s.Uth, s.gm, s.cross!.psis, s.CGS, s.CGD]
    },
  },
}

function numeric(spec: ParamSpec): boolean {
  return spec.kind !== 'choice'
}

function sweep<P>(name: keyof typeof sweeps) {
  const sw = sweeps[name] as unknown as Sweep<P>
  describe(`${name}: finite over every slider`, () => {
    for (const spec of sw.specs.filter(numeric)) {
      it(spec.key, () => {
        for (let i = 0; i <= 60; i++) {
          const p = { ...sw.initial, [spec.key]: spec.fromPos(i / 60) }
          expect(allFinite(sw.values(p)), `${spec.key} = ${String(p[spec.key as keyof P])}`).toBe(true)
        }
      })
    }
    it('at any combination of the end stops of the first nine sliders', () => {
      const specs = sw.specs.filter(numeric)
      const used = specs.slice(0, 9)
      for (let mask = 0; mask < 1 << used.length; mask++) {
        const p = { ...sw.initial } as Record<string, unknown>
        used.forEach((spec, i) => (p[spec.key] = spec.fromPos(mask & (1 << i) ? 1 : 0)))
        expect(allFinite(sw.values(p as P)), JSON.stringify(p)).toBe(true)
      }
    })
  })
}

sweep('crystal')
sweep('junction')
sweep('bipolar')
sweep('mosfet')

describe('symmetry', () => {
  const swapped: Constants = withChanges(
    Object.fromEntries(
      ['muMax', 'muMin', 'Nref', 'a'].flatMap((b) => [
        [`${b}N_Si`, C[`${b}P_Si`]],
        [`${b}P_Si`, C[`${b}N_Si`]],
      ]),
    ),
  )
  it('pnp and npn give mirrored results with swapped mobilities', () => {
    const npn = evaluateBipolar(BIPOLAR_INITIAL, swapped)
    const pnp = evaluateBipolar({ ...BIPOLAR_INITIAL, type: 'pnp' }, C)
    expectRel(pnp.j.C, npn.j.C, 1e-9)
    expectRel(pnp.B, npn.B, 1e-9)
    expect(pnp.sign).toBe(-1)
  })
  it('so do pFET and nFET (with swapped channel mobilities)', () => {
    const c2 = withChanges({
      ...Object.fromEntries(Object.entries(swapped).filter(([k, v]) => v !== C[k])),
      muChN: C.muChP,
      muChP: C.muChN,
    })
    const n = evaluateMosfet(MOSFET_INITIAL, c2)
    const p = evaluateMosfet({ ...MOSFET_INITIAL, type: 'pfet' }, C)
    expectRel(p.ID, n.ID, 1e-9)
    expect(p.sign).toBe(-1)
  })
})
