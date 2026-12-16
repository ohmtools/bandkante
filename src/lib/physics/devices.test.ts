import { describe, it } from 'vitest'

import { DEFAULTS as C } from '@/lib/constants'
import {
  baseResistance,
  betaFromAlpha,
  carrierVelocity,
  currentGain,
  diffConductance,
  diffResistance,
  diffusionCapacitance,
  idealDiode,
  level1,
  oxideCapacitance,
  saturationPart,
  saturationTempCoefficient,
  transportFactor,
} from '@/lib/physics/devices'
import { diffusionConstant, diffusionLength, materialAt } from '@/lib/physics/semiconductor'
import { expectRel } from '@/lib/test-utils'

// Prüfwerte aus Abschnitt 14, jede Gleichung mit genau den angegebenen Eingaben
describe('Diode', () => {
  const m = materialAt(C, 'Si', 300)
  const q = C.q
  const Dp = diffusionConstant(m.UT, 480)
  const Lp = diffusionLength(Dp, 10e-6)
  const pn0 = (m.ni * m.ni) / 4.5e14
  const Is = saturationPart(q, Dp, pn0, Lp) * 1e-2

  it('I_s, N_A = 10¹⁸, N_D = 4,5·10¹⁴ cm⁻³, μ_p = 480, τ_p = 10 µs, A = 10⁻² cm² (S. 129)', () => {
    expectRel(Is, 0.89e-12)
  })
  it('I bei U = 0,497 V, ideale Formel (S. 163)', () => {
    expectRel(idealDiode(Is, 0.497, m.UT), 0.2e-3)
  })
  it('g_d bei 0,2 mA (S. 164)', () => {
    expectRel(diffConductance(0.2e-3, m.UT), 7.72e-3)
  })
  it('C_D bei τ_p = 10 µs (S. 164)', () => {
    expectRel(diffusionCapacitance(10e-6, diffConductance(0.2e-3, m.UT)), 77.2e-9)
  })
  it('r_d bei 105 mA, U_T = 26 mV (S. 153)', () => {
    expectRel(diffResistance(0.105, 0.026), 0.25)
  })
  it('1/j_s·dj_s/dT, Si, 300 K (S. 133)', () => {
    expectRel(saturationTempCoefficient(C, 1.12, 300), 0.154)
  })
})

describe('Bipolartransistor', () => {
  it('A_V bei γ = 0,995, α_T = 0,999 (S. 192)', () => {
    expectRel(currentGain(0.995, 0.999), 0.994)
  })
  it('B bei A_V = 0,99 (S. 198)', () => {
    expectRel(betaFromAlpha(0.99), 99)
  })
  it('r_BE bei I_B = 10 µA, U_T = 26 mV (S. 216)', () => {
    expectRel(baseResistance(0.026, 10e-6), 2600)
  })
  it('α_T bei 20 µm Basis: 0,89 mit L_n = 40 µm, 0,014 mit L_n = 4 µm', () => {
    expectRel(transportFactor(20e-4, 40e-4), 0.887, 0.03)
    expectRel(transportFactor(20e-4, 4e-4), 0.0135, 0.05)
  })
})

describe('MOSFET', () => {
  it('C_ox, W = 1 µm, L = 10 µm, d_ox = 2,6 nm (S. 282)', () => {
    expectRel(oxideCapacitance(C, 2.6e-7) * 1e-4 * 10e-4, 133e-15)
  })
  it('I_D in Sättigung, U_GS = 1 V, U_th = 0,35 V, μ = 200, λ = 0 (S. 282)', () => {
    const K = 200 * oxideCapacitance(C, 2.6e-7) * (1e-4 / 10e-4)
    expectRel(level1(K, 1, 0.35, 1, 0), 5.6e-6)
  })
  it('Feld U_GS/d_ox bei 1 V (S. 282)', () => {
    expectRel(1 / 2.6e-7, 3.8e6, 0.03)
  })
  it('Elektronen im abgeschnürten Kanal: 10 µA, n = 6·10¹⁵ cm⁻³, 10 µm × 10 nm (S. 75)', () => {
    expectRel(carrierVelocity(C.q, 10e-6, 6e15, 10e-4 * 10e-7), 1.04e7)
  })
})
