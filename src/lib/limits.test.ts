import { describe, expect, it, vi } from 'vitest'

import { DEFAULTS as C, JUNCTION_MATERIALS, withChanges } from '@/lib/constants'
import { EFFECTS } from '@/lib/effects'
import { allowed, restrict, sanitize, violatedLimits } from '@/lib/limits'
import { axisCore, computeMap, FORBIDDEN, stepAxis } from '@/lib/mapgrid'
import { MODELS, type Params } from '@/lib/models'
import { spec } from '@/lib/params'
import { PRESETS } from '@/lib/presets'
import { SIMS, type Sim } from '@/lib/sims'
import { BIPOLAR_INITIAL, evaluateBipolar } from '@/lib/sims/bipolar'
import { CRYSTAL_INITIAL } from '@/lib/sims/crystal'
import { JUNCTION_INITIAL } from '@/lib/sims/junction'
import { MOSFET_INITIAL, evaluateMosfet } from '@/lib/sims/mosfet'
import { fromHash, toHash } from '@/lib/url'

const INITIAL: Record<Sim, Params> = { crystal: CRYSTAL_INITIAL, junction: JUNCTION_INITIAL, bipolar: BIPOLAR_INITIAL, mosfet: MOSFET_INITIAL }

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

  it('liegt die Grenze genau bei 0 V, bleibt der Regler bei 0 V stehen, nicht knapp daneben', () => {
    for (const type of ['nfet', 'pfet']) {
      // U_BS − U_DS höchstens 0,6 V
      const p = { ...MOSFET_INITIAL, type, UDS: -0.6 }
      expect(restrict('mosfet', { ...p, UBS: -1 }, { UBS: 0.5 }, C).UBS).toBe(0)
      expect(restrict('mosfet', { ...p, UBS: -3 }, { UBS: 0.1 }, C).UBS).toBe(0)
      expect(restrict('mosfet', { ...p, UBS: 0 }, { UBS: 0.5 }, C).UBS).toBe(0)
      // auf der Landkarte zusammen mit der anderen Achse
      expect(restrict('mosfet', { ...p, UBS: -1, UGS: 1 }, { UBS: 0.5, UGS: 2 }, C).UBS).toBe(0)
    }
    const c = withChanges({ thSubDiode: 0.3 })
    expect(restrict('mosfet', { ...MOSFET_INITIAL, UBS: 0.3, UDS: 1 }, { UDS: -1 }, c).UDS).toBe(0)
    // eine Grenze daneben bleibt, wo sie ist
    const got = restrict('mosfet', { ...MOSFET_INITIAL, UDS: -0.5, UBS: -1 }, { UBS: 0.5 }, C)
    expect(Math.abs((got.UBS as number) - 0.1)).toBeLessThan(1e-4)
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

  it('ein neues Material begrenzt U auf seinen Regler, der Link gibt denselben Zustand', () => {
    for (const a of JUNCTION_MATERIALS) {
      const from = { ...JUNCTION_INITIAL, material: a, U: 0 }
      const prev = sanitize('junction', { ...from, U: spec('junction', 'U').fromPos(1, C, a) }, C, from)
      for (const b of JUNCTION_MATERIALS) {
        const got = restrict('junction', prev, { material: b }, C)
        expect(got.material).toBe(b)
        expect(got.U as number, `${a} → ${b}`).toBeLessThanOrEqual(spec('junction', 'U').fromPos(1, C, b))
        expect(fromHash(toHash('junction', got, null, {}), INITIAL)?.params, `${a} → ${b}`).toEqual(got)
      }
    }
    // GaAs bei 1,3 V: Silizium endet bei genau 1 V, nicht knapp darunter
    expect(restrict('junction', { ...JUNCTION_INITIAL, material: 'GaAs', ND: 1e16, U: 1.3 }, { material: 'Si' }, C).U).toBe(1)
  })

  it('geänderte Konstanten: was gilt, liegt auf dem Regler und innerhalb der Grenzen, der Wunsch bleibt', () => {
    const wish = { ...CRYSTAL_INITIAL, U: 20 }
    const low = withChanges({ jMax: 100 })
    const got = sanitize('crystal', wish, low, CRYSTAL_INITIAL)
    expect(allowed('crystal', got, low)).toBe(true)
    expect(got.U as number).toBeLessThan(2)
    // nach dem Neuladen (Link und dieselben Konstanten) derselbe Zustand
    const back = fromHash(toHash('crystal', got, null, { jMax: 100 }), INITIAL)
    expect(sanitize('crystal', back!.params, low, CRYSTAL_INITIAL)).toEqual(got)
    // die Konstante zurück: der Wunsch gilt wieder, als dasselbe Objekt
    expect(sanitize('crystal', wish, C, CRYSTAL_INITIAL)).toBe(wish)
    // kleineres W_g: der Regler endet früher, kein Grenzwert verbietet die Spannung
    const gan = withChanges({ Wg_GaN: 2 })
    expect(sanitize('junction', { ...JUNCTION_INITIAL, material: 'GaN', U: 2.6 }, gan, JUNCTION_INITIAL).U).toBe(spec('junction', 'U').fromPos(1, gan, 'GaN'))
  })

  it('verbieten die Konstanten selbst den Ausgangszustand, bewegen sich die Regler weiter', () => {
    const c = withChanges({ EoxBD: C.EoxBD / 1000 })
    expect(allowed('mosfet', MOSFET_INITIAL, c)).toBe(false)
    const next = restrict('mosfet', MOSFET_INITIAL, { L: 2e-4 }, c)
    expect(sanitize('mosfet', next, c, MOSFET_INITIAL)).toBe(next)
  })

  it('beim Ziehen rechnet die Prüfung das Modell nur einmal', () => {
    const run = vi.spyOn(MODELS.junction, 'evaluate')
    try {
      let p: Params = sanitize('junction', { ...JUNCTION_INITIAL }, C, JUNCTION_INITIAL)
      run.mockClear()
      for (let i = 1; i <= 10; i++) p = sanitize('junction', restrict('junction', sanitize('junction', p, C, JUNCTION_INITIAL), { U: i / 100 }, C), C, JUNCTION_INITIAL)
      expect(p.U).toBe(0.1)
      expect(run).toHaveBeenCalledTimes(10)
    } finally {
      run.mockRestore()
    }
  })

  it('U_CE bleibt auch in der Landkarte mit U_BC als Achse auf seinem Regler', async () => {
    for (const type of ['npn', 'pnp']) {
      const p = { ...BIPOLAR_INITIAL, type }
      // die Enden gehören dazu (Ausgangskennlinie), dahinter ist Schluss
      expect(violatedLimits('bipolar', { ...p, UBE: 0, UCE: -2 }, C)).toEqual([])
      expect(violatedLimits('bipolar', { ...p, UCE: 10 }, C)).toEqual([])
      expect(violatedLimits('bipolar', { ...p, UBE: -3, UCE: -4 }, C)).toContain('range')
      const got = restrict('bipolar', p, { UBE: -3.2, UCE: -4 }, C)
      expect(got.UCE as number).toBeGreaterThanOrEqual(-2)
      expect(fromHash(toHash('bipolar', got, null, {}), INITIAL)?.params).toEqual(got)
    }
    // U_CE folgt aus Differenzen: 0 V bleiben 0 V, auch nach Schritten hin und zurück
    for (const axis of [axisCore('bipolar', 'UBE', 'UBC'), axisCore('bipolar', 'UBC', 'UBE')]) {
      for (const n of [1, 2, 3, 5]) {
        let q: Params = { ...BIPOLAR_INITIAL, UBE: 0.65, UCE: 0 }
        for (let i = 0; i < 2 * n; i++) q = stepAxis(axis, q, i < n ? -0.02 : 0.02, C)
        expect(q.UCE).toBe(0)
      }
    }
    let cells: string[] = []
    await computeMap({ sim: 'bipolar', axes: ['UBE', 'UBC'], params: BIPOLAR_INITIAL, constants: C }, (x) => (cells = x), () => false, 1000)
    // oben links: U_BE = −5 V, U_BC = 0,9 V; die vier Betriebsarten bleiben
    expect(cells[31 * 48]).toBe(FORBIDDEN)
    for (const k of ['active', 'saturation', 'cutoff', 'inverse']) expect(cells).toContain(k)
  })
})
