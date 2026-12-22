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
import { violatedLimits } from '@/lib/limits'
import type { Params } from '@/lib/models'
import { diffusionSteady } from '@/lib/physics/diffusion'
import { allFinite } from '@/lib/physics/numeric'
import { BIPOLAR_INITIAL, detectBipolar, evaluateBipolar, type BipolarParams } from '@/lib/sims/bipolar'
import { CRYSTAL_INITIAL, detectCrystal, evaluateCrystal, type CrystalParams } from '@/lib/sims/crystal'
import { JUNCTION_INITIAL, detectJunction, evaluateJunction, neutralExcess, type JunctionParams } from '@/lib/sims/junction'
import { MOSFET_INITIAL, detectMosfet, evaluateMosfet, type MosfetParams } from '@/lib/sims/mosfet'
import { PARAMS, type ParamSpec } from '@/lib/params'
import { expectRel } from '@/lib/test-utils'
import { crystalUI } from '@/sims/crystal'

describe('Ausgangszustände (Toleranz 5 %)', () => {
  it('Halbleiter: n = 10¹⁶, p = 2,25·10⁴ cm⁻³, Störstellenerschöpfung', () => {
    const s = evaluateCrystal(CRYSTAL_INITIAL, C)
    expectRel(s.eq.n, 1e16, 0.05)
    expectRel(s.eq.p, 2.25e4, 0.05)
    expect(detectCrystal(s, C).case).toBe('exhaustion')
  })
  it('pn-Übergang: U_D = 0,73 V, w = 1,46 µm, j = 0, Gleichgewicht', () => {
    const s = evaluateJunction(JUNCTION_INITIAL, C)
    expectRel(s.UD, 0.73, 0.05)
    expectRel(s.w, 1.46e-4, 0.05)
    expect(Math.abs(s.j.total)).toBeLessThan(1e-12)
    expect(detectJunction(s, C).case).toBe('equilibrium')
  })
  it('Bipolartransistor: w_B = 0,90 µm, B zwischen 100 und 120, aktiv-normal', () => {
    const s = evaluateBipolar(BIPOLAR_INITIAL, C)
    expectRel(s.wB, 0.9e-4, 0.05)
    expect(s.B).toBeGreaterThan(100)
    expect(s.B).toBeLessThan(120)
    expect(detectBipolar(s, C).case).toBe('active')
  })
  it('MOSFET: U_th = 351 mV, 80 mV je Dekade, Sättigung', () => {
    const s = evaluateMosfet(MOSFET_INITIAL, C)
    expectRel(s.Uth, 0.351, 0.05)
    expectRel(s.S, 0.08, 0.05)
    expect(detectMosfet(s, C).case).toBe('saturation')
  })
})

describe('Prüfwerte am ganzen MOSFET', () => {
  it('I_D im Ausgangszustand, aber U_DS = −0,4 V', () => {
    expectRel(evaluateMosfet({ ...MOSFET_INITIAL, UDS: -0.4 }, C).ID, -9.4e-6)
  })
  it('U_th im Ausgangszustand, aber U_BS = +0,5 V', () => {
    expectRel(evaluateMosfet({ ...MOSFET_INITIAL, UBS: 0.5 }, C).Uth, 0.303)
  })
  it('der Drainstrom hat bei U_DS = 0 auf beiden Seiten dieselbe Steigung', () => {
    const d = 1e-3
    const at = (UDS: number) => evaluateMosfet({ ...MOSFET_INITIAL, UDS }, C, { quick: true }).Ich
    expectRel((at(d) - at(0)) / d, (at(0) - at(-d)) / d, 0.01)
  })
  it('trifft in starker Inversion Level 1', () => {
    const s = evaluateMosfet({ ...MOSFET_INITIAL, UGS: 2, UDS: 3 }, C)
    const a = 2 - s.Uth
    expectRel(s.Ich, (s.K / 2) * a * a * (1 + s.lambda * 3), 0.01)
  })
})

describe('Bipolartransistor: Elektronen durch eine 20-µm-Basis', () => {
  it('α_T = 0,89 bei τ₀ = 1 µs und 0,014 bei τ₀ = 10 ns', () => {
    expectRel(evaluateBipolar({ ...BIPOLAR_INITIAL, WB: 20e-4, tau0: 1e-6 }, C).alphaT, 0.89, 0.03)
    expectRel(evaluateBipolar({ ...BIPOLAR_INITIAL, WB: 20e-4, tau0: 10e-9 }, C).alphaT, 0.014, 0.05)
  })
})

describe('pn-Übergang: Kennlinie', () => {
  const at = (p: Partial<JunctionParams>) => evaluateJunction({ ...JUNCTION_INITIAL, ...p }, C, { quick: true })
  /** U = U_j + j·R und |j| steigt mit |U| (eine Meldung je Bauelement) */
  const checkReverse = (p: Partial<JunctionParams>) => {
    const name = JSON.stringify(p)
    const UBR = at({ ...p, U: -0.1 }).br.U
    expect(UBR, name).toBeLessThan(15)
    let last = 0
    let wrong = ''
    for (let i = 0; i <= 60; i++) {
      const U = -UBR - ((16 - UBR) * i) / 60
      const s = at({ ...p, U })
      if (Math.abs(s.Uj + s.R * s.j.total - U) > 1e-3) wrong ||= `Spannung bei ${U}`
      if (Math.abs(s.j.total) <= last && i > 1) wrong ||= `Strom bei ${U}`
      last = Math.abs(s.j.total)
      const j = s.j
      const parts = j.diffP + j.diffN + j.therm + j.rlz + j.breakdown + j.tunnel + j.photo
      if (Math.abs(parts - j.total) > 1e-9 * Math.abs(j.total)) wrong ||= `Summe bei ${U}`
    }
    expect(wrong, name).toBe('')
  }
  it('im Durchbruch begrenzt der Bahnwiderstand den Strom, glatt und in jedem Material', () => {
    checkReverse({ ND: 1e17 })
    checkReverse({ material: 'Ge', ND: 1e17 })
    checkReverse({ material: 'GaAs', ND: 5e17 })
    checkReverse({ material: 'GaAs', ND: 5e17, light: 0.6 })
    checkReverse({ material: 'GaN', NA: 1e19, ND: 2e18 })
    checkReverse({ metal: true, ND: 1e17 })
    const s = evaluateJunction({ ...JUNCTION_INITIAL, ND: 1e17, U: -16 }, C)
    expectRel(s.j.total, -(16 - s.br.U) / s.R, 0.01)
    expectRel(s.gd, 1 / s.R, 0.01)
    // GaAs und GaN: der Übergang hält nicht mehr als U_BR
    const a = at({ material: 'GaAs', ND: 5e17, U: -16 })
    expectRel(a.Uj, -a.br.U, 0.001)
    expect(Math.abs(a.j.total)).toBeGreaterThan(1000)
  })
  it('der Zener-Strom geht bei U = 0 stetig durch null', () => {
    for (const material of ['Si', 'Ge'] as const) {
      const p = { material, NA: 1e19, ND: 1e19 }
      expectRel(at({ ...p, U: -2e-6 }).j.breakdown, 2 * at({ ...p, U: -1e-6 }).j.breakdown, 0.01)
    }
  })
  it('in Durchlass steigt der Strom immer, auch wenn die RLZ ein dünnes Gebiet fast füllt', () => {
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
              if (!(j > last)) wrong ||= `${U}: ${j} nach ${last}`
              last = j
            }
            expect(wrong, JSON.stringify(p)).toBe('')
          }
  })
  it('C_D ist die Änderung der gespeicherten Ladung, auch in einem kurzen Bahngebiet', () => {
    for (const p of [{}, { Wn: 50e-4 }, { Wn: 5e-4 }, { Wp: 0.1e-4, Wn: 0.1e-4, NA: 1e17, ND: 1e17 }]) {
      const charge = (s: ReturnType<typeof at>) =>
        (['p', 'n'] as const).reduce((acc, side) => {
          const { x, ex } = neutralExcess(C, s, side)
          let sum = 0
          for (let i = 1; i < x.length; i++) sum += 0.5 * (ex[i] + ex[i - 1]) * (x[i] - x[i - 1])
          return acc + C.q * sum
        }, 0)
      const a = at({ ...p, U: 0.4 })
      // eine kleine Störung des Randwerts, damit die Weite der RLZ gleich bleibt
      const d = 1e-4
      const grow = (sd: typeof a.n) => ({ ...sd, excess: sd.excess + ((sd.excess + sd.minor0) * d) / a.mat.UT })
      const b = { ...a, p: grow(a.p), n: grow(a.n) }
      expectRel(a.CD, (charge(b) - charge(a)) / d, 0.05)
    }
  })
  it('„C_D überwiegt“ nur, wo es stimmt', () => {
    const hints = (p: Partial<JunctionParams>) => detectJunction(at(p), C).hints
    expect(hints({ NA: 1e17, ND: 1e17, U: 0.2 })).not.toContain('capForward')
    expect(hints({ NA: 1e19, ND: 1e19, U: 0.1 })).not.toContain('capForward')
    expect(hints({ material: 'GaN', NA: 1e17, ND: 1e17, U: 2 })).not.toContain('capForward')
    expect(hints({ U: 0.4 })).toContain('capForward')
    expect(hints({ U: -2 })).toContain('capReverse')
  })
})

describe('Bipolartransistor: Hinweise und Kennlinien', () => {
  const at = (p: Partial<BipolarParams>) => evaluateBipolar({ ...BIPOLAR_INITIAL, ...p }, C)
  const hints = (p: Partial<BipolarParams>) => detectBipolar(at(p), C).hints
  it('j_C und j_E steigen mit U_BE, auch kurz vor dem Durchgriff der Basis', () => {
    for (const p of [
      { NE: 1e18, NB: 1e15, NC: 1e14, WB: 1e-4, UCE: 1 },
      { NE: 1e17, NB: 1e16, NC: 1e14, WB: 0.3e-4, UCE: 10 },
    ]) {
      let last = 0
      let wrong = ''
      for (let UBE = 0.4; UBE <= 0.6; UBE += 0.005) {
        const s = at({ ...p, UBE })
        if (s.punch) continue
        if (!(s.j.C > last)) wrong ||= `${UBE}: ${s.j.C} nach ${last}`
        last = s.j.C
      }
      expect(last).toBeGreaterThan(0)
      expect(wrong, JSON.stringify(p)).toBe('')
    }
  })
  it('j_C fällt nicht mit U_CE, auch wenn die RLZ einen dünnen Kollektor fast füllt', () => {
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
        // einmal erlaubt, bleibt es so: keine Lücke im Regler
        const ok = violatedLimits('bipolar', prm as unknown as Params, C).length === 0
        expect(ok || !reached, `${name} ${prm.UCE}`).toBe(true)
        reached ||= ok
      }
      expect(reached).toBe(true)
    }
  })
  it('der Sperrstrom des Emitters wächst nicht ins Vielfache, wenn die RLZ ihn ganz füllt', () => {
    for (const type of ['npn', 'pnp'] as const) {
      const thin = (UBE: number) => at({ type, NE: 1e17, NB: 1e17, NC: 1e15, WE: 0.1e-4, UBE })
      expect(thin(-5).EcE).toBeGreaterThan(0)
      expect(thin(-5).j.pE / thin(-0.1).j.pE, type).toBeLessThan(3)
    }
  })
  it('über U_D hinaus sinkt j_C nicht mit U_BE, und in Sättigung nicht mit U_CE', () => {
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
    // U_BE weit über U_D, dünner Kollektor: keine Kerbe in der Ausgangskennlinie
    let last = -Infinity
    for (let i = 0; i <= 60; i++) {
      const s = at({ type: 'pnp', NE: 1.7e17, NB: 2.8e15, WB: 0.088e-4, NC: 1.4e14, WC: 0.15e-4, T: 450, UCE: -0.2 + i * 0.02 })
      expect(s.j.C, `${s.params.UCE}`).toBeGreaterThan(last)
      last = s.j.C
    }
  })
  it('ohne U_CE fließt kein Strom aus dem Kollektor, auch weit über U_D des BC-Übergangs', () => {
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
          // beide Übergänge behalten die Differenz U_CE
          for (const UCE of [-0.1, 0, 0.02, 0.1, 0.3]) expect(s(UCE).UjBE - s(UCE).UjBC, name).toBeCloseTo(UCE, 9)
          // j_C steigt mit U_CE durchgehend, die Knotenregel gilt; invers sammelt der Emitter
          const max = Math.abs(s(1).j.C)
          let last = -Infinity
          for (let i = -80; i <= 60; i++) {
            const { j } = s(i / 40)
            expect(j.C, `${name} ${i / 40}`).toBeGreaterThan(last - 1e-3 * max)
            expectRel(j.B + j.C, j.E, 1e-9)
            if (i <= -12) expect(j.E, `${name} ${i / 40}`).toBeLessThan(0)
            last = Math.max(last, j.C)
          }
        }
  })
  it('die Stromgrenze lässt U_BE keine Lücke, auch bei kleinem und negativem U_CE', () => {
    for (const p of [
      { type: 'pnp' as const, NE: 9.093e18, WE: 5.798e-4, NB: 4.101e17, WB: 0.1092e-4, NC: 4.421e17, WC: 2.174e-4, tau0: 4.041e-8, T: 392.5, UCE: -0.02176 },
      { type: 'pnp' as const, NE: 3.332e17, NB: 2.497e17, WB: 0.08754e-4, NC: 3.827e16, WC: 5.354e-4, tau0: 4.23e-7, UCE: -0.5626 },
      { NB: 3e17, WB: 0.3e-4, NC: 1e17, UCE: -0.5 },
    ]) {
      const ok = Array.from({ length: 141 }, (_, i) => (violatedLimits('bipolar', { ...BIPOLAR_INITIAL, ...p, UBE: 0.2 + i * 0.005 } as unknown as Params, C).length === 0 ? '1' : '0')).join('')
      expect(ok, JSON.stringify(p)).toMatch(/^1+0*$/)
    }
  })
  it('„Emitterdotierung“ nur, wenn sie schuld ist; der kleine Strom steht zuerst', () => {
    for (const p of [{ UBE: 0.3 }, { UBE: 0.3, NE: 1e20 }, { UBE: 0.3, type: 'pnp' as const }, { UCE: 0 }]) expect(hints(p), JSON.stringify(p)).not.toContain('emitterDoping')
    expect(hints({ NE: 1e17, NB: 1e17 })).toContain('emitterDoping')
    expect(hints({ UBE: 0.3 })[0]).toBe('lowCurrent')
    expect(hints({ UBE: 0.1 })[0]).toBe('lowCurrent')
    expect(hints({ NB: 1e15, NC: 1e17, WB: 5e-4 }).slice(0, 2)).toContain('earlyStrong')
    // die Lawine kehrt j_B um, die Rekombination bleibt trotzdem klein
    const aval = { NB: 5e17, NC: 5e17, UCE: 5 }
    expect(at(aval).j.B).toBeLessThan(0)
    expect(hints(aval)).not.toContain('lowCurrent')
  })
  it('U_ea nur aktiv-normal, aus der schmaler werdenden Basis', () => {
    const normal = at({}).Uea
    for (const UBE of [0.05, 0.2, 0.4]) expectRel(at({ UBE }).Uea, normal, 0.05)
    // Einsatz der Lawine: die Steigung von j_C ist dort nicht die der Basis
    expect(at({ NB: 5e17, NC: 5e17, UCE: 4 }).Uea).toBeGreaterThan(50)
    for (const p of [{ UCE: 0.1 }, { UCE: 0.2 }, { UBE: 0 }, { UBE: 0, UCE: -0.65 }]) expect(at(p).Uea, JSON.stringify(p)).toBeNaN()
  })
})

// --- Jeder Effekt ist erreichbar ------------------------------------------------------------

type Runner<P> = { initial: P; detect: (p: P) => { case: string; hints: string[] } }

const runners = {
  crystal: { initial: CRYSTAL_INITIAL, detect: (p: CrystalParams) => detectCrystal(evaluateCrystal(p, C), C) },
  junction: { initial: JUNCTION_INITIAL, detect: (p: JunctionParams) => detectJunction(evaluateJunction(p, C), C) },
  bipolar: { initial: BIPOLAR_INITIAL, detect: (p: BipolarParams) => detectBipolar(evaluateBipolar(p, C), C) },
  mosfet: { initial: MOSFET_INITIAL, detect: (p: MosfetParams) => detectMosfet(evaluateMosfet(p, C), C) },
}

/** Parameter für die weiteren Schlüssel eines Effekts (Zener statt Lawine …) */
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
  describe(`${name}: jeder Fall und Hinweis ist erreichbar`, () => {
    for (const e of effects) {
      if (e.kind === 'process' || e.kind === 'chart') continue
      it(`${e.id} ${e.key}`, () => {
        // innerhalb der Grenzen der Regler, sonst käme man nicht hin
        expect(violatedLimits(name, { ...r.initial, ...e.patch } as Params, C)).toEqual([])
        const d = r.detect({ ...r.initial, ...e.patch })
        const got = e.kind === 'case' ? [d.case] : d.hints
        expect(got, JSON.stringify(d)).toContain(e.key)
        // die Karte zeigt nur zwei Hinweise: der des Schritts muss dabei sein
        if (e.kind === 'hint') expect(shownHints(d), JSON.stringify(d)).toContain(e.key)
      })
      for (const k of e.also ?? []) {
        it(`${e.id} ${k}`, () => {
          const p = (variants[`${k}_${name}`] ?? variants[k]) as P | undefined
          expect(p, `Parameter für ${k}`).toBeDefined()
          expect(violatedLimits(name, p as Params, C)).toEqual([])
          const d = r.detect(p as P)
          expect([d.case, ...d.hints], JSON.stringify(d)).toContain(k)
        })
      }
    }
    for (const [k, p] of extra.map((k) => [k, variants[k]] as const)) {
      it(`außerdem ${k}`, () => {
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

describe('Konstanten an ihren Grenzen', () => {
  it('Transistor und MOSFET rechnen endlich, für jede Konstante und jeden Typ', () => {
    for (const d of DEFS) {
      if (d.group === 'limits' || d.group === 'detection' || (d.material && d.material !== 'Si' && d.material !== 'SiO2')) continue
      for (const v of [d.min, d.max]) {
        const c = withChanges({ [d.key]: v })
        for (const type of ['npn', 'pnp'] as const) {
          const s = evaluateBipolar({ ...BIPOLAR_INITIAL, type }, c, { quick: true })
          expect(allFinite([s.j.E, s.j.B, s.j.C, s.wB]), `${d.key} = ${v}, ${type}`).toBe(true)
        }
        for (const type of ['nfet', 'pfet'] as const) {
          const s = evaluateMosfet({ ...MOSFET_INITIAL, type }, c, { quick: true })
          expect(allFinite([s.ID, s.Uth, s.gm, s.Eox]), `${d.key} = ${v}, ${type}`).toBe(true)
        }
      }
    }
  })
})

describe('n_i unter der kleinsten Zahl (k an der unteren Grenze)', () => {
  it('U_D bleibt fast die Bandlücke, und unter ihr fließt nichts', () => {
    const c = withChanges({ k: DEF.k.min })
    const b = evaluateBipolar(BIPOLAR_INITIAL, c)
    expect(b.mat.ni).toBe(0)
    expectRel(b.UD_BE, b.mat.Wg, 0.01)
    expect([b.j.E, b.j.B, b.j.C].map(Math.abs)).toEqual([0, 0, 0])
    const j = evaluateJunction({ ...JUNCTION_INITIAL, U: 0.5 }, c, { quick: true })
    expectRel(j.UD, j.mat.Wg, 0.01)
    expect(j.j.total).toBe(0)
  })
  it('die Niveaus und Dichten des Übergangs bleiben endlich, ohne Spannung liegen beide gleich', () => {
    for (const c of [withChanges({ k: DEF.k.min }), withChanges({ q: DEF.q.max })])
      for (const material of ['Si', 'Ge', 'GaAs', 'GaN'] as const)
        for (const metal of [false, true])
          for (const U of [-5, -0.3, 0, 0.3, 1])
            for (const light of [0, 0.6]) {
              const s = evaluateJunction({ ...JUNCTION_INITIAL, material, metal, U, light, hnu: 3.5 }, c)
              const pr = s.profiles!
              const name = JSON.stringify({ material, metal, U, light, k: c.k })
              for (const f of ['n', 'p', 'WL', 'WV', 'WFn', 'WFp', 'E', 'phi'] as const) expect(allFinite(pr[f]), `${name} ${f}`).toBe(true)
              // im Gleichgewicht liegt überall dasselbe Fermi-Niveau
              if (U === 0 && light === 0) for (let i = 0; i < pr.x.length; i++) expect(Math.abs(pr.WFn[i] - pr.WFp[i]), name).toBeLessThan(1e-3)
            }
  })
})

describe('Halbleiter mit Licht und Spannung', () => {
  const at = (p: Partial<CrystalParams>, quick = false) => evaluateCrystal({ ...CRYSTAL_INITIAL, ...p }, C, { quick })
  const gaas: Partial<CrystalParams> = { material: 'GaAs', ND: 0, NA: 3e13, length: 50e-4, tau0: 1e-6, U: 5, light: 0.4, hnu: 2 }
  const weakSi: Partial<CrystalParams> = { ND: 1e14, U: 5, light: 0.05 }

  it('der Überschuss ist zu Ende gerechnet: noch ein Schritt ändert ihn kaum', () => {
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
  it('die schnelle Rechnung (Landkarte, Grenzen) hat denselben Überschuss und Strom', () => {
    for (const p of [gaas, weakSi, { U: 5, light: 0.5 }]) {
      const s = at(p)
      const k = at(p, true)
      expectRel(k.maxExcess, s.maxExcess, 0.05)
      expectRel(k.meanExcess, s.meanExcess, 0.05)
      expectRel(k.j, s.j, 0.05)
      expectRel(k.sigma, s.sigma, 0.05)
    }
  })
  it('der Überschuss driftet in n-Silizium so schnell wie die Löcher, auch in Sättigung', () => {
    for (const length of [1e-4, 10e-4, 30e-4]) {
      const s = at({ length, U: 20, light: 0.5 })
      expectRel(s.muAmbi * s.E, s.vp, 0.01)
    }
  })
  it('der Diffusionsstrom ist im kurzen Stab bis an den Kontakt gleich', () => {
    const length = 30e-4
    const s = at({ length, tau0: 100e-6, light: 0.5 })
    const jn = (u: number) => crystalUI.readout(s, crystalUI.frame(s), u, 'densities').find((r) => r.q === 'j_n,diff')!.v
    for (const u of [0, 0.001]) {
      expectRel(jn(u), jn(0.01), 0.01)
      expectRel(jn(1 - u), jn(0.99), 0.01)
    }
  })
})

describe('Halbleiter: Hinweis zu den Minoritäten', () => {
  const hints = (p: Partial<CrystalParams>) => runners.crystal.detect({ ...CRYSTAL_INITIAL, ...p }).hints
  it('nur, wenn sie wirklich weit unter n_i liegen', () => {
    expect(hints({ ND: 1e16, NA: 1e16 })).not.toContain('minorities')
    expect(hints({ material: 'Ge', ND: 1e18, NA: 1e18 })).not.toContain('minorities')
    expect(hints({ ND: 1e16, NA: 0.95e16 })).toContain('minorities')
  })
})

describe('weitere Fälle ohne eigene K-Nummer', () => {
  it('pn: Gleichgewicht, Sperrbetrieb mit Diffusionsstrom bei Ge', () => {
    expect(runners.junction.detect(JUNCTION_INITIAL).case).toBe('equilibrium')
    expect(runners.junction.detect({ ...JUNCTION_INITIAL, material: 'Ge', U: -5 }).hints).toContain('reverseDiff')
    expect(runners.junction.detect({ ...JUNCTION_INITIAL, U: -5 }).hints).toContain('reverseGen')
  })
  it('Bipolar: Gleichgewicht, Sättigung, gesperrt', () => {
    expect(runners.bipolar.detect({ ...BIPOLAR_INITIAL, UBE: 0, UCE: 0 }).case).toBe('equilibrium')
    expect(runners.bipolar.detect({ ...BIPOLAR_INITIAL, UCE: 0.1 }).case).toBe('saturation')
    expect(runners.bipolar.detect({ ...BIPOLAR_INITIAL, UBE: -1 }).case).toBe('cutoff')
  })
  it('MOSFET: alle sechs Zustände unter dem Gate über U_GS', () => {
    const seen = new Set<string>()
    for (let U = -3; U <= 3; U += 0.02) {
      seen.add(evaluateMosfet({ ...MOSFET_INITIAL, UGS: U, UDS: 0 }, C).cross!.state)
    }
    expect([...seen].sort()).toEqual(['accumulation', 'depletion', 'flatband', 'strong', 'threshold', 'weak'])
  })
})

// --- Stetigkeit: kein NaN, kein Unendlich, auch an allen Anschlägen zugleich -----------------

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
  describe(`${name}: stetig über jeden Regler`, () => {
    for (const spec of sw.specs.filter(numeric)) {
      it(spec.key, () => {
        for (let i = 0; i <= 60; i++) {
          const p = { ...sw.initial, [spec.key]: spec.fromPos(i / 60) }
          expect(allFinite(sw.values(p)), `${spec.key} = ${String(p[spec.key as keyof P])}`).toBe(true)
        }
      })
    }
    it('an allen Anschlägen zugleich', () => {
      const specs = sw.specs.filter(numeric)
      // jede Kombination aus Minimum und Maximum, für höchstens 9 Regler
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

describe('Symmetrie', () => {
  const swapped: Constants = withChanges(
    Object.fromEntries(
      ['muMax', 'muMin', 'Nref', 'a'].flatMap((b) => [
        [`${b}N_Si`, C[`${b}P_Si`]],
        [`${b}P_Si`, C[`${b}N_Si`]],
      ]),
    ),
  )
  it('pnp und npn liefern bei vertauschten Beweglichkeiten gespiegelte Ergebnisse', () => {
    const npn = evaluateBipolar(BIPOLAR_INITIAL, swapped)
    const pnp = evaluateBipolar({ ...BIPOLAR_INITIAL, type: 'pnp' }, C)
    expectRel(pnp.j.C, npn.j.C, 1e-9)
    expectRel(pnp.B, npn.B, 1e-9)
    expect(pnp.sign).toBe(-1)
  })
  it('pFET und nFET ebenso (mit vertauschten Kanalbeweglichkeiten)', () => {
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
