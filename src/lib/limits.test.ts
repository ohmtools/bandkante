import { describe, expect, it } from 'vitest'

import { DEFAULTS as C, withChanges } from '@/lib/constants'
import { EFFECTS } from '@/lib/effects'
import { allowed, restrict, sanitize, violatedLimits } from '@/lib/limits'
import type { Params } from '@/lib/models'
import { PRESETS } from '@/lib/presets'
import { SIMS } from '@/lib/sims'
import { BIPOLAR_INITIAL, evaluateBipolar } from '@/lib/sims/bipolar'
import { CRYSTAL_INITIAL } from '@/lib/sims/crystal'
import { JUNCTION_INITIAL } from '@/lib/sims/junction'
import { MOSFET_INITIAL, evaluateMosfet } from '@/lib/sims/mosfet'

const INITIAL: Record<string, Params> = { crystal: CRYSTAL_INITIAL, junction: JUNCTION_INITIAL, bipolar: BIPOLAR_INITIAL, mosfet: MOSFET_INITIAL }

describe('Grenzen der Regler', () => {
  it('Ausgangszustände, Voreinstellungen und jeder Schritt der Anleitung liegen innerhalb', () => {
    for (const sim of SIMS) {
      expect(violatedLimits(sim, INITIAL[sim], C), sim).toEqual([])
      for (const p of PRESETS[sim]) expect(violatedLimits(sim, p.params, C), `${sim} ${p.id}`).toEqual([])
      for (const e of EFFECTS[sim] as { id: string; patch: Params; before?: Params }[]) {
        if (e.before) expect(violatedLimits(sim, { ...INITIAL[sim], ...e.before }, C), e.id).toEqual([])
        expect(violatedLimits(sim, { ...INITIAL[sim], ...e.patch }, C), e.id).toEqual([])
      }
    }
  })

  it('verbieten, was das Skript nicht bespricht oder das Bauelement zerstörte', () => {
    // Bipolartransistor mit Zener-Durchbruch am Kollektor und 10⁵ A/cm² (die Frage zum Bild)
    const bjt = { ...BIPOLAR_INITIAL, NE: 1e20, NB: 1e18, NC: 1e18, UBE: 0.65, UCE: 5 }
    expect(violatedLimits('bipolar', bjt, C)).toContain('zener')
    // Durchgriff, Emitter schwächer dotiert als die Basis, BE-Übergang jenseits seines Durchbruchs
    expect(violatedLimits('bipolar', { ...BIPOLAR_INITIAL, NB: 1e15, NC: 3e15, UBE: 0.6, UCE: 10 }, C)).toContain('punch')
    expect(violatedLimits('bipolar', { ...BIPOLAR_INITIAL, NE: 1e17, NB: 1e18 }, C)).toContain('doping')
    expect(violatedLimits('bipolar', { ...BIPOLAR_INITIAL, NE: 1e19, NB: 1e18, NC: 1e16, UBE: -5, UCE: 0 }, C)).toContain('breakdown')
    // zu viel Strom: Diode in Durchlass mit dünnen Gebieten, Transistor bei U_BE = 0,9 V
    expect(violatedLimits('junction', { ...JUNCTION_INITIAL, NA: 1e19, ND: 1e19, Wp: 0.1e-4, Wn: 0.1e-4, U: 1 }, C)).toContain('current')
    expect(violatedLimits('bipolar', { ...BIPOLAR_INITIAL, UBE: 0.9 }, C)).toContain('current')
    // auch der Strom des Überschusses unter Licht zählt (im Dunkeln leiten diese Stäbe kaum)
    const lit = { ...CRYSTAL_INITIAL, ND: 0, length: 0.1, tau0: 1e-4, U: 20, light: 1 }
    expect(violatedLimits('crystal', { ...lit, material: 'GaN', T: 50, hnu: 3.5 }, C)).toEqual(['current'])
    expect(violatedLimits('crystal', { ...lit, material: 'GaAs', hnu: 1.6 }, C)).toEqual(['current'])
    expect(violatedLimits('crystal', { ...lit, material: 'GaAs', hnu: 1.6, light: 0 }, C)).toEqual([])
    // Oxid jenseits der Durchbruchfeldstärke, Substratdiode in Durchlass
    expect(violatedLimits('mosfet', { ...MOSFET_INITIAL, dox: 2e-7, UGS: 3 }, C)).toContain('oxide')
    expect(violatedLimits('mosfet', { ...MOSFET_INITIAL, UGS: 0, UDS: -1, UBS: 0 }, C)).toContain('substrate')
  })

  it('ein Regler bleibt knapp vor der Grenze stehen', () => {
    const prev = { ...BIPOLAR_INITIAL, UBE: 0.65 }
    const got = restrict('bipolar', prev, { UBE: 0.9 }, C)
    expect(allowed('bipolar', got, C)).toBe(true)
    expect(got.UBE as number).toBeGreaterThan(0.65)
    expect(got.UBE as number).toBeLessThan(0.9)
    // knapp davor: der Strom liegt nahe der Grenze
    const j = evaluateBipolar(got as typeof BIPOLAR_INITIAL, C, { quick: true }).j.E
    expect(j).toBeGreaterThan(0.95 * C.jMax)
    // erlaubte Änderungen gelten genau
    expect(restrict('bipolar', prev, { UBE: 0.7 }, C).UBE).toBe(0.7)
  })

  it('zwei Achsen der Landkarte bleiben auf der Linie zum Ziel stehen', () => {
    const prev = { ...MOSFET_INITIAL, dox: 5e-7, UGS: 1 }
    const got = restrict('mosfet', prev, { dox: 2e-7, UGS: 3 }, C)
    expect(allowed('mosfet', got, C)).toBe(true)
    expect(got.dox as number).toBeLessThan(5e-7)
    expect(got.UGS as number).toBeGreaterThan(1)
    expect(Math.abs(evaluateMosfet(got as typeof MOSFET_INITIAL, C, { quick: true }).Eox)).toBeGreaterThan(0.95 * C.EoxBD)
  })

  it('eine Auswahl springt, die Spannungen gehen dann zur Mitte', () => {
    // GaAs hat einen weiteren Spannungsbereich als Ge: Ge bei derselben Position wäre zu viel Strom
    const prev = { ...JUNCTION_INITIAL, material: 'Si', NA: 1e19, ND: 1e19, Wp: 0.1e-4, Wn: 0.1e-4, U: 0.5 }
    expect(allowed('junction', prev, C)).toBe(true)
    const got = restrict('junction', prev, { material: 'Ge' }, C)
    expect(got.material).toBe('Ge')
    expect(allowed('junction', got, C)).toBe(true)
  })

  it('ist schon der Ausgangspunkt verboten (geänderte Konstanten), gilt die Änderung', () => {
    const c = withChanges({ jMax: 10 })
    const prev = { ...BIPOLAR_INITIAL, UBE: 0.7 }
    expect(allowed('bipolar', prev, c)).toBe(false)
    expect(restrict('bipolar', prev, { UBE: 0.75 }, c).UBE).toBe(0.75)
  })

  it('ein Link jenseits der Grenzen: Spannungen zur Mitte, sonst der Ausgangszustand', () => {
    const tooMuch = { ...BIPOLAR_INITIAL, UBE: 0.9 }
    const fixed = sanitize('bipolar', tooMuch, C, BIPOLAR_INITIAL)
    expect(allowed('bipolar', fixed, C)).toBe(true)
    expect(fixed.UBE as number).toBeGreaterThan(0.65)
    expect(sanitize('bipolar', { ...BIPOLAR_INITIAL, NE: 1e17, NB: 1e18 }, C, BIPOLAR_INITIAL)).toBe(BIPOLAR_INITIAL)
  })
})
