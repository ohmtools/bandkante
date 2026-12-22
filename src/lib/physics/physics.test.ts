import { describe, expect, it } from 'vitest'

import { DEFAULTS as C, MATERIALS, withChanges } from '@/lib/constants'
import { diffusionSteady, diffusionStep, boundaryFlux, makeGrid } from '@/lib/physics/diffusion'
import { interp, logAdd } from '@/lib/physics/numeric'
import {
  builtIn,
  builtInSimple,
  depletionWidth,
  diffusionConstant,
  diffusionLength,
  fullIonization,
  injectedExcess,
  junctionCapacitance,
  levelDepth,
  materialAt,
  mobility,
  neutrality,
  sinhOutflowStart,
  sinhProfile,
  thermalVoltage,
} from '@/lib/physics/semiconductor'
import { expectRel } from '@/lib/test-utils'

describe('bands and carriers', () => {
  it('U_T at 300 K is 25.85 mV', () => {
    expectRel(thermalVoltage(C, 300), 0.02585, 0.001)
  })

  it('n_i at 300 K matches the values of the script', () => {
    const expected = { Si: 1.5e10, Ge: 2.5e13, GaAs: 1.8e6, GaN: 1.3e-10, AlN: 4.6e-33 }
    for (const [mat, ni] of Object.entries(expected)) {
      expectRel(materialAt(C, mat as 'Si', 300).ni, ni, 0.03)
    }
  })

  it('p in n-type Si, N_D = 10¹⁶ cm⁻³, 300 K (S. 53)', () => {
    const m = materialAt(C, 'Si', 300)
    expectRel(fullIonization(m.ni, 1e16, 0).p, 2.25e4, 0.03)
    const eq = neutrality(C, m, 1e16, 0)
    expectRel(eq.n, 1e16, 0.03)
    expectRel(eq.p, 2.25e4, 0.03)
  })

  it('freeze-out: Si with 10¹⁵ cm⁻³ is only partly ionised at 50 K', () => {
    const eq = neutrality(C, materialAt(C, 'Si', 50), 1e15, 0)
    expect(eq.NDp / 1e15).toBeGreaterThan(0.15)
    expect(eq.NDp / 1e15).toBeLessThan(0.6)
    const warm = neutrality(C, materialAt(C, 'Si', 300), 1e15, 0)
    expect(warm.NDp / 1e15).toBeGreaterThan(0.99)
  })

  it('stays finite at 50 K and 800 K for every material', () => {
    for (const mat of MATERIALS) {
      for (const T of [50, 300, 800]) {
        for (const [ND, NA] of [
          [0, 0],
          [1e13, 0],
          [0, 1e19],
          [1e16, 1e16],
        ]) {
          const m = materialAt(C, mat, T)
          const eq = neutrality(C, m, ND, NA)
          expect(Number.isFinite(eq.eta)).toBe(true)
          expect(eq.n).toBeGreaterThanOrEqual(0)
          expect(eq.p).toBeGreaterThanOrEqual(0)
          expect(Number.isNaN(eq.lnN)).toBe(false)
        }
      }
    }
  })

  it('n·p = n_i², even at 50 K in AlN (as logarithms)', () => {
    const m = materialAt(C, 'AlN', 50)
    const eq = neutrality(C, m, 1e16, 0)
    expect(Math.abs(eq.lnN + eq.lnP - 2 * m.lnNi)).toBeLessThan(1e-6)
  })

  it('n and p do not jump where all impurities become ionised (N_ion), and grow with the doping', () => {
    const N = C.Nion
    for (const mat of MATERIALS.filter((x) => x !== 'SiO2')) {
      for (const T of [50, 300]) {
        const m = materialAt(C, mat, T)
        expectRel(neutrality(C, m, N * (1 - 1e-5), 0).n, neutrality(C, m, N, 0).n, 0.01)
        expectRel(neutrality(C, m, 0, N * (1 - 1e-5)).p, neutrality(C, m, 0, N).p, 0.01)
        for (let lg = 17; lg < 18.9; lg += 0.02) {
          expect(neutrality(C, m, 10 ** (lg + 0.02), 0).n, `${mat} ${T} K`).toBeGreaterThan(neutrality(C, m, 10 ** lg, 0).n)
          expect(neutrality(C, m, 0, 10 ** (lg + 0.02)).p, `${mat} ${T} K`).toBeGreaterThan(neutrality(C, m, 0, 10 ** lg).p)
        }
      }
    }
  })

  it('N_D = N_A: W_F balances the charge including the neutral impurities, even with a wide band gap', () => {
    const N = 1e16
    for (const [mat, T] of [['GaN', 300], ['AlN', 300], ['GaAs', 200], ['Si', 100], ['Si', 300]] as const) {
      const m = materialAt(C, mat, T)
      const eq = neutrality(C, m, N, N)
      // p + N_A⁰ = n + N_D⁰, N⁰ in the Boltzmann approximation (nearly all are ionised), g shrunk with the level depth
      const dD = levelDepth(C, 'dWD', mat, N)
      const dA = levelDepth(C, 'dWA', mat, N)
      const lnND0 = Math.log((N * C.gD * dD) / C[`dWD_${mat}`]) + (eq.eta - (m.Wg - dD)) / m.UT
      const lnNA0 = Math.log((N * C.gA * dA) / C[`dWA_${mat}`]) + (dA - eq.eta) / m.UT
      expect(Math.abs(logAdd(eq.lnP, lnNA0) - logAdd(eq.lnN, lnND0)), `${mat} ${T} K`).toBeLessThan(1e-3)
      expect(Math.abs(eq.lnN + eq.lnP - 2 * m.lnNi)).toBeLessThan(1e-6)
      // no jump where the calculation switches, at N_D − N_A = 10⁻⁶·(N_D + N_A)
      const at = (d: number) => neutrality(C, m, N * (1 + d), N).lnN
      expect(Math.abs(at(2.001e-6) - at(1.999e-6)), `${mat} ${T} K`).toBeLessThan(2e-3)
    }
  })
})

describe('transport', () => {
  it('D_p at μ_p = 400 cm²/(V·s), U_T = 26 mV (S. 92)', () => {
    expectRel(diffusionConstant(0.026, 400), 10.4, 0.03)
  })

  it('diffusion length, D_p = 10.4 cm²/s, τ = 1 µs (S. 92)', () => {
    expectRel(diffusionLength(10.4, 1e-6), 32e-4, 0.03)
  })

  it('mobility in Si follows the curve of S. 65', () => {
    expectRel(mobility(C, 'Si', 'n', 1e14, 300), 1400, 0.05)
    expectRel(mobility(C, 'Si', 'n', 1e17, 300), 740, 0.05)
    expect(mobility(C, 'Si', 'n', 1e19, 300)).toBeLessThan(150)
  })

  it('mobility falls with T, but rises at high doping and low T', () => {
    expect(mobility(C, 'Si', 'n', 1e14, 400)).toBeLessThan(mobility(C, 'Si', 'n', 1e14, 300))
    expect(mobility(C, 'Si', 'n', 1e19, 150)).toBeGreaterThan(mobility(C, 'Si', 'n', 1e19, 100))
  })
})

describe('mobility with changed constants', () => {
  it('stays positive when μ_min lies above μ_max', () => {
    expect(mobility(withChanges({ muMinP_Si: 550 }), 'Si', 'p', 1e16, 50)).toBeGreaterThan(0)
    expect(mobility(withChanges({ muMaxP_Si: 48 }), 'Si', 'p', 1e16, 50)).toBeGreaterThan(0)
    expect(mobility(withChanges({ muMinP_AlN: 20 }), 'AlN', 'p', 1e16, 150)).toBeGreaterThan(0)
  })
})

describe('depletion zone', () => {
  const m = materialAt(C, 'Si', 300)

  it('U_D for N_A = 10¹⁷, N_D = 10¹⁵ cm⁻³ (S. 117)', () => {
    expectRel(builtInSimple(m.UT, 1e17, 1e15, m.ni), 0.693, 0.03)
  })

  it('U_D for N_A = 10¹⁸, N_D = 4.5·10¹⁴ cm⁻³ (S. 163)', () => {
    expectRel(builtInSimple(m.UT, 1e18, 4.5e14, m.ni), 0.733, 0.03)
  })

  it('U_D goes to 0 in hot, lightly doped Ge, where U_T·ln(N_A·N_D/n_i²) turns negative', () => {
    const ge = materialAt(C, 'Ge', 450)
    expect(builtInSimple(ge.UT, 1e14, 1e14, ge.ni)).toBeLessThan(0)
    expect(builtIn(ge.UT, 1e14, 1e14, ge.ni)).toBeGreaterThan(0)
  })

  it('depletion width at U = 0.497 V, ε_r = 12, and C_s (S. 164)', () => {
    const UD = builtInSimple(m.UT, 1e18, 4.5e14, m.ni)
    const w = depletionWidth(C, 12, UD, 0.497, 1e18, 4.5e14)
    expectRel(w, 0.83e-4, 0.03)
    expectRel(junctionCapacitance(C, 12, w) * 1e-2, 128e-12, 0.03)
  })
})

describe('sinh solution', () => {
  it('matches the exponential for w ≫ L and the straight line for w ≪ L', () => {
    const L = 1e-3
    expectRel(sinhProfile(1, 0, 100 * L, L, 2 * L), Math.exp(-2), 1e-6)
    expectRel(sinhProfile(1, 0, 15 * L, L, 2 * L), Math.exp(-2), 1e-6)
    expectRel(sinhProfile(1, 0, 1e-4 * L, L, 0.25e-4 * L), 0.75, 1e-6)
    expectRel(sinhOutflowStart(1, 0, 1e-3 * L, L), 1 / (1e-3 * L), 1e-5)
    expectRel(sinhOutflowStart(1, 0, 100 * L, L), 1 / L, 1e-9)
  })

  it('stays finite where sinh overflows and keeps its sign when rounding puts x just beyond w', () => {
    expect(sinhProfile(1, 0, 1000, 1, 999)).toBeGreaterThanOrEqual(0)
    expect(sinhOutflowStart(1, 0, 1000, 1)).toBe(1)
    expect(sinhProfile(1, 0, 1, 1, 1 + 1e-12)).toBeGreaterThanOrEqual(0)
  })

  it('is continuous where it changes to the exponential', () => {
    const L = 1
    const a = sinhProfile(1, 0, 20 - 1e-9, L, 3)
    const b = sinhProfile(1, 0, 20 + 1e-9, L, 3)
    expectRel(a, b, 1e-6)
  })
})

describe('diffusion on the grid', () => {
  const D = 10
  const tau = 1e-6
  const L = Math.sqrt(D * tau)

  it('matches the sinh solution in the steady state without a field', () => {
    const w = 2 * L
    const x = makeGrid(w, L)
    const sol = diffusionSteady(x, { D, v: 0, tau, g: null }, { kind: 'value', value: 1 }, { kind: 'value', value: 0 })
    for (const xi of [0.1 * w, 0.5 * w, 0.9 * w]) {
      expectRel(interp(x, sol, xi), sinhProfile(1, 0, w, L, xi), 1e-3)
    }
    expectRel(boundaryFlux(x, { D, v: 0, tau, g: null }, sol, 'left') / D, sinhOutflowStart(1, 0, w, L), 2e-3)
  })

  it('uniform light: p′ = g·τ, after it goes out e⁻¹ is left after τ (S. 93–94)', () => {
    const w = 400 * L
    const x = makeGrid(w, L, 1000)
    const g = new Float64Array(x.length).fill(1e20)
    const t = { D, v: 0, tau, g }
    const flux = { kind: 'flux', flux: 0 } as const
    const sol = diffusionSteady(x, t, flux, flux)
    expectRel(sol[x.length >> 1], 1e20 * tau, 1e-6)
    let c = sol
    const steps = 200
    const off = { D, v: 0, tau, g: null }
    for (let i = 0; i < steps; i++) c = diffusionStep(x, off, flux, flux, c, tau / steps)
    expectRel(c[x.length >> 1] / sol[x.length >> 1], Math.exp(-1), 0.01)
  })

  it('with a field nothing oscillates or turns negative and twice the points change less than 1 %, even in the worst case', () => {
    const len = 0.1
    const tau2 = 1e-8
    const UT = 0.02585
    const E = 20 / len
    const v = 400 * E
    const Lmin = 1 / (1 / Math.sqrt(D * tau2) + E / UT)
    const g = (x: Float64Array) => x.map((xi) => (Math.abs(xi - len / 2) < len * 0.1 ? 1e20 : 0))
    const solve = (spacing: number) => {
      const x = makeGrid(len, spacing)
      const sol = diffusionSteady(x, { D, v, tau: tau2, g: g(x) }, { kind: 'value', value: 0 }, { kind: 'value', value: 0 })
      return { x, sol }
    }
    const a = solve(Lmin)
    for (const v2 of a.sol) expect(v2).toBeGreaterThanOrEqual(0)
    const b = solve(Lmin / 2)
    for (const xi of [0.45 * len, 0.5 * len, 0.58 * len]) {
      expectRel(interp(a.x, a.sol, xi), interp(b.x, b.sol, xi), 0.01)
    }
  })
})

describe('injection', () => {
  it('becomes the ideal formula at small voltages and n_i·e^(U/2U_T) at large ones', () => {
    const ni = 1.5e10
    const N = 1e16
    const UT = 0.02585
    expectRel(injectedExcess(ni, N, 0.3, UT), ((ni * ni) / N) * Math.expm1(0.3 / UT), 1e-3)
    expectRel(injectedExcess(ni, N, 1.2, UT), ni * Math.exp(1.2 / (2 * UT)), 0.01)
    expectRel(injectedExcess(ni, N, -1, UT), -(ni * ni) / N, 1e-3)
  })
})

describe('constants', () => {
  it('invalid values fall back to the default', () => {
    const c = withChanges({ Wg_Si: -1, unknown: 3, q: 1.7e-19 })
    expect(c.Wg_Si).toBe(1.12)
    expect(c.q).toBe(1.7e-19)
    expect(c.unknown).toBeUndefined()
  })
})
