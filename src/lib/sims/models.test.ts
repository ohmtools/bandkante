import { describe, expect, it } from 'vitest'

import { DEFAULTS as C, withChanges, type Constants } from '@/lib/constants'
import {
  BIPOLAR_EFFECTS,
  CRYSTAL_EFFECTS,
  JUNCTION_EFFECTS,
  MOSFET_EFFECTS,
  type Effect,
} from '@/lib/effects'
import { violatedLimits } from '@/lib/limits'
import type { Params } from '@/lib/models'
import { allFinite } from '@/lib/physics/numeric'
import { BIPOLAR_INITIAL, detectBipolar, evaluateBipolar, type BipolarParams } from '@/lib/sims/bipolar'
import { CRYSTAL_INITIAL, detectCrystal, evaluateCrystal, type CrystalParams } from '@/lib/sims/crystal'
import { JUNCTION_INITIAL, detectJunction, evaluateJunction, type JunctionParams } from '@/lib/sims/junction'
import { MOSFET_INITIAL, detectMosfet, evaluateMosfet, type MosfetParams } from '@/lib/sims/mosfet'
import { PARAMS, type ParamSpec } from '@/lib/params'
import { expectRel } from '@/lib/test-utils'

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
