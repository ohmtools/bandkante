// Fehler aus dem Code-Review: jeder Test hält fest, was vorher schiefging.
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it, vi } from 'vitest'

import { fmtQ } from '@/components/bench/fields'
import { Chart } from '@/components/chart'
import { guideSteps } from '@/components/guide'
import { DEFAULTS as C, DEF, sameChanges, validChanges, withChanges } from '@/lib/constants'
import type { Palette } from '@/lib/draw/common'
import { lerpFrame, type Frame } from '@/lib/frame'
import { drawBands } from '@/lib/draw/lens'
import { formatInput, formatNumber, formatPrefixed, formatTrim, parseNumber } from '@/lib/format'
import { fillFormula, FORMULAS, mosfetFormulas, shownFormula } from '@/lib/formulas'
import { MIRROR, shownQuantity } from '@/lib/quantities'
import { effectText, m } from '@/i18n'
import { EFFECTS, mirroredTexts } from '@/lib/effects'
import { de, en } from '@/messages'
import { allowed, restrict, within } from '@/lib/limits'
import { diffusionAtFrequency } from '@/lib/physics/devices'
import * as diffusion from '@/lib/physics/diffusion'
import { gradedGrid, makeGrid } from '@/lib/physics/diffusion'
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
import { axisCore, labelSpots, stepAxis } from '@/lib/mapgrid'
import { badgeFormula, type ChartSpec, type Params, type SimUI } from '@/sims/types'
import { junctionUI } from '@/sims/junction'
import { computeStored } from '@/lib/stored'
import { makeProcess, zoneProgress } from '@/lib/process'
import { expectRel } from '@/lib/test-utils'
import { effectsMirroredDe, effectsMirroredEn } from '@/texts/effects'
import { TransientChart } from '@/components/measurement'

const finite = (a: ArrayLike<number>) => Array.from(a).every(Number.isFinite)
const monotonic = (a: ArrayLike<number>) => Array.from(a).every((v, i, arr) => i === 0 || v >= arr[i - 1])

describe('Eingabe und Anzeige von Zahlen', () => {
  it('liest „100“ als hundert, nicht als 10⁰', () => {
    expect(parseNumber('100')).toBe(100)
    expect(parseNumber('1000')).toBe(1000)
    expect(parseNumber('105')).toBe(105)
    expect(parseNumber('-100')).toBe(-100)
    expect(parseNumber('1 000')).toBe(1000)
    expect(parseNumber('0,00105')).toBe(0.00105)
  })
  it('liest Zehnerpotenzen nur mit ^, Malzeichen oder Hochzahl, und genau', () => {
    expect(parseNumber('4,5e14')).toBe(4.5e14)
    expect(parseNumber('4,5·10^14')).toBe(4.5e14)
    expect(parseNumber('4,5×10¹⁴')).toBe(4.5e14)
    expect(parseNumber('10^14')).toBe(1e14)
    expect(parseNumber('10⁻⁵')).toBe(1e-5)
    expect(parseNumber('−10³')).toBe(-1000)
    expect(parseNumber('10')).toBe(10)
  })
  it('schreibt unabhängig von der Sprache europäisch und kürzt keine Tausender weg', () => {
    expect(formatTrim(1000)).toBe('1\u202f000')
    expect(formatTrim(1500)).toBe('1\u202f500')
    expect(formatTrim(1.5)).toBe('1,5')
    expect(formatNumber(0.5)).toBe('0,500')
    expect(formatPrefixed(50000)).toBe('50k')
    expect(formatPrefixed(2500)).toBe('2,5k')
  })
  it('hält bei mehr Stellen auch über 1 000 die Nachkommastellen', () => {
    expect(formatNumber(1234.5, 6)).toBe('1 234,50')
    expect(formatNumber(1234)).toBe('1 230')
  })
  it('füllt das Eingabefeld so, dass es sich genau wieder liest', () => {
    for (const v of [1e18, 4.5e14, 1e-4, 1000, 0.03, -16, 300, 9.9996e20]) {
      expect(parseNumber(formatInput(v))).toBeCloseTo(v, -Math.floor(Math.log10(Math.abs(v))) + 3)
    }
    expect(formatInput(1e18)).toBe('1e18')
    expect(formatInput(4.5e14)).toBe('4,5e14')
  })
})

describe('Link und gemerkte Konstanten', () => {
  const initials = { crystal: CRYSTAL_INITIAL, junction: JUNCTION_INITIAL, bipolar: BIPOLAR_INITIAL, mosfet: MOSFET_INITIAL } as Record<string, Record<string, unknown>>
  it('gibt Parameter und Konstanten genau zurück, auch mit einer 0 am Ende des Exponenten', () => {
    const params = { ...JUNCTION_INITIAL, NA: 1.23456789e18, U: -6.60691e-10, Wp: 0.0123456789 }
    const constants = { c: 2.99792458e10, NTunnel: 1.23456e20 }
    const back = fromHash(toHash('junction', params, 'bands', constants), initials as never)
    expect(back?.params).toEqual(params)
    expect(back?.constants).toEqual(constants)
  })
  it('prüft Spannungen gegen den Regler des Materials und der Konstanten im Link', () => {
    expect(fromHash('#sim=junction&material=Si&U=3.5', initials as never)?.params.U).toBe(J0.U)
    expect(fromHash('#sim=junction&material=GaN&U=3.5', initials as never)?.params.U).toBe(3.5)
    expect(fromHash('#sim=junction&material=GaN&U=5.25&c.Wg_GaN=5', initials as never)?.params.U).toBe(5.25)
    expect(fromHash('#sim=junction&U=-16', initials as never)?.params.U).toBe(-16)
    // „ohne“ oder im Bereich, nichts dazwischen
    expect(fromHash('#sim=crystal&ND=1', initials as never)?.params.ND).toBe(CRYSTAL_INITIAL.ND)
    expect(fromHash('#sim=crystal&ND=0', initials as never)?.params.ND).toBe(0)
  })
  it('erkennt den eigenen Link nach dem Neuladen an denselben Konstanten', () => {
    expect(sameChanges({ c: 3e10 }, { c: 3e10 })).toBe(true)
    expect(sameChanges({ c: 3e10 }, {})).toBe(false)
    // ungültige oder dem Standard gleiche Einträge zählen nicht
    expect(sameChanges({ c: DEF.c.value, foo: 1 }, {})).toBe(true)
    expect(validChanges({ c: null, q: 'x', NTunnel: 1e19 } as never)).toEqual({ NTunnel: 1e19 })
  })
})

describe('Formel zum Wert', () => {
  it('setzt nur die Größen der Legende ein, U_{th} bleibt tiefgestellt', () => {
    const sub = fillFormula(FORMULAS.Uth, (k) => (k === 'Ut0' ? '0{,}5' : '1'))
    expect(sub).toContain('U_{th}')
    expect(sub).toContain('0{,}5')
  })
  it('jede Vorlage nennt genau die Größen ihrer Legende', () => {
    for (const [name, f] of Object.entries(FORMULAS)) {
      const vars = f.vars.map((v) => v.key)
      const used = [...f.sub.matchAll(/\{([A-Za-z0-9_]+)\}/g)].map((x) => x[1]).filter((k) => vars.includes(k))
      expect(new Set(used), name).toEqual(new Set(vars))
    }
  })
  it('negative Zahlen stehen nach einem Rechenzeichen in Klammern („j_B + (−139)“)', () => {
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

describe('Modelle an den Rändern des Bereichs', () => {
  it('Schottky: endliche Quasi-Fermi-Niveaus, im Metall dessen Fermi-Niveau', () => {
    for (const U of [0.2, 0, -16]) {
      const s = evaluateJunction({ ...JUNCTION_INITIAL, metal: true, U }, C)
      const pr = s.profiles!
      expect(finite(pr.WFn) && finite(pr.WFp), `U = ${U}`).toBe(true)
      expect(pr.WFn[0]).toBe(pr.WFp[0])
    }
  })
  it('Schottky: zum Metall hin weniger Elektronen und mehr Löcher (n·p bleibt)', () => {
    const s = evaluateJunction({ ...JUNCTION_INITIAL, metal: true, ND: 1e16, U: 0.25 }, C)
    const pr = s.profiles!
    const i0 = pr.x.findIndex((x) => x >= s.params.Wp)
    expect(pr.p[i0]).toBeGreaterThan(pr.p[i0 + 100])
    expect(pr.n[i0]).toBeLessThan(pr.n[i0 + 100])
  })
  it('die Bänder-Linse zeichnet auch für die Schottky-Diode in endlich vielen Schritten', () => {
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
  it('Durchgriff: die RLZ endet an den Kontakten, das Bild bleibt geordnet', () => {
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
  it('Transistor rückwärts weit in Durchlass (U_CE = −2 V): endliche Ströme, U_BE steuert nichts mehr', () => {
    const at = (UBE: number) => evaluateBipolar({ ...BIPOLAR_INITIAL, UBE, UCE: -2 }, C)
    expect(at(0).gm).toBeGreaterThan(1)
    for (const UBE of [0.65, 0.9]) {
      const s = at(UBE)
      expect(Math.abs(s.j.C)).toBeLessThan(1e4)
      expect(s.j.E).toBeLessThan(0)
      // der Emitter sammelt nur: sein Übergang sperrt gegen den am Kollektor, g_m verschwindet
      expect(Math.abs(s.gm)).toBeLessThan(0.1)
      expect(bipolarUI.chart('betaF', s, s.params as never, C, { log: true }).note).toBe(m.noGain)
    }
  })
  it('MOSFET: Querschnitt ohne NaN, auch wenn der Drain in Durchlass liegt', () => {
    const s = evaluateMosfet({ ...MOSFET_INITIAL, UDS: -1, UBS: 0, cut: 1 }, C)
    expect(finite(s.cross!.y) && finite(s.cross!.WL)).toBe(true)
  })
  it('MOSFET: die Substratdiode folgt der Diodengleichung auch bei kleiner Spannung', () => {
    const small = evaluateMosfet({ ...MOSFET_INITIAL, UBS: 0.05 }, C).IBS
    const larger = evaluateMosfet({ ...MOSFET_INITIAL, UBS: 0.1 }, C).IBS
    const UT = evaluateMosfet(MOSFET_INITIAL, C).mat.UT
    // ohne Spannungsabfall am Bahnwiderstand: Verhältnis (e^(0,1/U_T) − 1)/(e^(0,05/U_T) − 1)
    expect(larger / small).toBeCloseTo(Math.expm1(0.1 / UT) / Math.expm1(0.05 / UT), 2)
  })
  it('Halbleiter: mit U > 0 steigen die Bänder nach rechts (E = U/l zeigt nach rechts)', () => {
    const s = evaluateCrystal({ ...CRYSTAL_INITIAL, U: 5 }, C)
    const pr = s.profiles!
    expect(pr.WL[pr.WL.length - 1]).toBeGreaterThan(pr.WL[0])
    expect(s.E).toBeGreaterThan(0)
  })
  it('U_P und c_T behalten ihr Vorzeichen', () => {
    expect(DEF.UP.min).toBeGreaterThan(0)
    expect(DEF.cT.max).toBeLessThan(0)
    expect(withChanges({ UP: 0 }).UP).toBe(DEF.UP.value)
  })
})

describe('Vorgänge in der Zeit', () => {
  const J = (p: Record<string, unknown>) => evaluateJunction({ ...JUNCTION_INITIAL, ...p }, C)
  it('Licht an: der Strom endet beim stationären Wert (Photostrom nicht doppelt)', () => {
    const to = J({ light: 1 })
    const tr = junctionTransient(J({}), to, C)
    expect(tr.j[tr.j.length - 1] / to.j.total).toBeCloseTo(1, 1)
  })
  it('Umschalten auf Sperr: keine Dichte unter 0, der Strom endet nahe am stationären Wert', () => {
    for (const [a, b] of [[0.75, -1], [0.8, -0.1]]) {
      const from = J({ U: a })
      const to = J({ U: b })
      const tr = junctionTransient(from, to, C)
      for (const side of ['p', 'n'] as const) {
        const floor = -to[side].minor0 * (1 + 1e-6)
        // der kleinste Wert aller Profile, ein expect (eine Million einzelne waren auf der CI zu langsam)
        let low = Infinity
        for (const snap of tr.snaps[side]) for (const v of snap) if (v < low) low = v
        expect(low, side).toBeGreaterThanOrEqual(floor)
      }
      expect(Number.isFinite(tr.ts)).toBe(true)
      expect(Math.abs(tr.j[tr.j.length - 1] / to.j.total - 1)).toBeLessThan(0.2)
    }
  })
  it('Halbleiter: auch ein langer, stark dotierter Stab rechnet den Vorgang schnell', () => {
    const p = { ...CRYSTAL_INITIAL, length: 0.1, ND: 1e19, tau0: 10e-9 }
    // die Arbeit gezählt, nicht die Zeit: 600 Schritte auf höchstens 4000 Abständen (40 000 dauerten Sekunden)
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

describe('Teilchen', () => {
  it('bei stehender Teilchenzeit wachsen die Abschnitte nicht mit jedem Wechsel', () => {
    const s1 = evaluateMosfet({ ...MOSFET_INITIAL, UGS: 1 }, C)
    const s2 = evaluateMosfet({ ...MOSFET_INITIAL, UGS: 1.5 }, C)
    let an = reanchor(null, mosfetPlan(s1, mosfetFrame(s1)), 3)
    for (let i = 0; i < 200; i++) {
      const s = i % 2 ? s1 : s2
      an = reanchor(an, mosfetPlan(s, mosfetFrame(s)), 3, true)
    }
    for (const a of Object.values(an.anchors)) expect(a.epochs.length).toBeLessThan(5)
  })
  it('die Löcher der Akkumulation stehen immer im Plan (sonst kämen sie aus dem Nichts)', () => {
    const acc = evaluateMosfet({ ...MOSFET_INITIAL, UGS: -2 }, C)
    const inv = evaluateMosfet({ ...MOSFET_INITIAL, UGS: 1 }, C)
    expect(mosfetPlan(acc, mosfetFrame(acc)).pops.find((p) => p.id === 'acc')?.count).toBeGreaterThan(0)
    expect(mosfetPlan(inv, mosfetFrame(inv)).pops.find((p) => p.id === 'acc')?.count).toBe(0)
  })
})

describe('Zweite Durchsicht: Physik', () => {
  const span = (a: Float64Array) => [Math.min(...a), Math.max(...a)]
  it('Transistor: die Quasi-Fermi-Niveaus bleiben bei den Bändern (vorher +13 eV am Kollektor)', () => {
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
  it('Transistor: Profile und Gebiete aufsteigend, wenn die BE-RLZ über die Basis reicht', () => {
    const s = evaluateBipolar({ ...BIPOLAR_INITIAL, NB: 1e15, WB: 0.2e-4, UBE: 0, UCE: 5 }, C)
    expect(monotonic(s.profiles!.x)).toBe(true)
    for (const z of s.zones) expect(z.to).toBeGreaterThanOrEqual(z.from)
    for (const z of bipolarFrame(s).zones) expect(z.x1).toBeGreaterThanOrEqual(z.x0)
  })
  it('MOSFET längs: W_Fn folgt U_BS wie im Querschnitt', () => {
    const s = evaluateMosfet({ ...MOSFET_INITIAL, UGS: 2, UBS: -2 }, C)
    expect(s.profiles!.WFn[0]).toBeCloseTo(-2, 6)
    // starke Inversion: W_Fn nahe an W_L (vorher 2 eV darüber)
    expect(Math.abs(s.profiles!.WFn[0] - s.profiles!.WL[0])).toBeLessThan(0.3)
  })
  it('Schottky: der Strom hängt nicht vom (verborgenen) N_A ab', () => {
    const at = (NA: number) => evaluateJunction({ ...JUNCTION_INITIAL, metal: true, ND: 1e16, NA, U: 1 }, C, { quick: true }).j.total
    expect(at(1e19) / at(1e14)).toBeCloseTo(1, 9)
  })
  it('Gitter enden genau am Kontakt', () => {
    for (const len of [27.819e-4, 3.3e-4, 0.1]) {
      const x = makeGrid(len, len / 50)
      expect(x[x.length - 1]).toBe(len)
      const g = gradedGrid(len, len / 1e5)
      expect(g[g.length - 1]).toBe(len)
    }
  })
  it('Landkarte des Halbleiters: die schnelle Rechnung zeigt denselben Fall', () => {
    const p = { ...CRYSTAL_INITIAL, ND: 1e16, length: 203e-4, tau0: 74e-6, light: 0.2, lamp: 0.92 }
    const full = evaluateCrystal(p, C)
    const quick = evaluateCrystal(p, C, { quick: true })
    expect(detectCrystal(quick, C).case).toBe(detectCrystal(full, C).case)
    expect(quick.maxExcess / full.maxExcess).toBeGreaterThan(0.5)
    expect(quick.maxExcess / full.maxExcess).toBeLessThan(2)
  })
  it('pFET: eingesetzte Formeln mit denselben Vorzeichen wie die Werte', () => {
    const s = evaluateMosfet({ ...MOSFET_INITIAL, type: 'pfet' }, C)
    const v = mosfetUI.values(s, C)
    const f = mosfetFormulas(s)
    expect(f.UDSsat).toBe('UDSsatP')
    expect(Math.min(v.UGS - v.Uth, 0)).toBeCloseTo(s.sign * s.UDSsat, 9)
    expect(v.Uth).toBeLessThan(0)
    expect(f.ID).toBe('IDP')
  })
})

describe('Zweite Durchsicht: Bild und Vorgänge', () => {
  it('pFET: Lesekopf mit Löchern an der Oberfläche und negativem ψ_s', () => {
    const s = evaluateMosfet({ ...MOSFET_INITIAL, type: 'pfet', UGS: 2 }, C)
    const r = Object.fromEntries(mosfetUI.readout(s, mosfetFrame(s), 0.5, 'cross').map((x) => [x.q, x.v]))
    expect(r['ψ_s']).toBeLessThan(0)
    expect(r.p).toBeGreaterThan(r.n)
  })
  it('MOSFET: auch unter der Schwelle eine Hauptzeit (sonst springt das Abschalten)', () => {
    const s = evaluateMosfet({ ...MOSFET_INITIAL, UGS: 0 }, C)
    expect(s.tauMain).toBeGreaterThan(0)
    expect(Number.isFinite(s.tauMain)).toBe(true)
  })
  it('Transistor: eine neutrale Basis bleibt im Bild sichtbar', () => {
    const s = evaluateBipolar({ ...BIPOLAR_INITIAL, NC: 1e18, UCE: 10 }, C)
    expect(s.punch).toBe(false)
    const z = bipolarFrame(s).zones
    expect(z[2].u1 - z[2].u0).toBeGreaterThan(0.02)
  })
  it('Transistor beim Durchgriff: die Grenze im Bild teilt die RLZ wie die echte', () => {
    const s = evaluateBipolar({ ...BIPOLAR_INITIAL, NE: 1.2e18, WE: 2.1e-4, NB: 1e15, WB: 0.088e-4, NC: 5.7e16, WC: 300e-4, UBE: 0.62, UCE: 10 }, C)
    expect(s.punch).toBe(true)
    const z = bipolarFrame(s).zones
    const shareX = (z[1].x1 - z[1].x0) / (z[3].x1 - z[1].x0)
    const shareU = (z[1].u1 - z[1].u0) / (z[3].u1 - z[1].u0)
    expect(Math.abs(shareX - shareU)).toBeLessThan(0.05)
  })
  it('kein Vorgang für die Schottky-Diode und für die Lampe ohne Licht', () => {
    const a = evaluateJunction({ ...JUNCTION_INITIAL, metal: true, U: 0.3 }, C)
    const b = evaluateJunction({ ...JUNCTION_INITIAL, metal: true, U: -5 }, C)
    expect(junctionUI.stored!.needed(a, b)).toBe(false)
    const c = evaluateJunction({ ...JUNCTION_INITIAL, U: -2, lamp: 0.2 }, C)
    const d = evaluateJunction({ ...JUNCTION_INITIAL, U: -2, lamp: 0.7 }, C)
    expect(junctionUI.stored!.needed(c, d)).toBe(false)
    expect(junctionUI.stored!.needed(c, evaluateJunction({ ...JUNCTION_INITIAL, U: 0.6 }, C))).toBe(true)
  })
})

describe('pnp und pFET: gespiegelte Zeichen', () => {
  const carrier = /j_\{n|L_n|D_n|\\mu_n|\\tau_n|N_A|U_\{GS\}-U_\{th\}/
  it('jede Formel mit Zeichen der Elektronen hat eine gespiegelte Fassung ohne sie', () => {
    for (const [key, f] of Object.entries(FORMULAS)) {
      if (!carrier.test(f.tex)) continue
      // die Diode und der Halbleiter werden nie gespiegelt; U_DSsat hat für den pFET eine eigene Formel
      if (['UD', 'w', 'wS', 'EmaxReach', 'j', 'js', 'Dn', 'Ln', 'n0p', 'pMaj', 'nMaj', 'sigma', 'jCrystal', 'ID', 'UDSsat', 'UDSsatP'].includes(key)) continue
      expect(f.mirror, key).toBeDefined()
      // 1/B nennt beim pnp zu Recht D_n und N_A (die Elektronen im p-Emitter)
      if (key !== 'Bshort') expect(carrier.test(f.mirror!.tex), key).toBe(false)
      else expect(f.mirror!.tex).not.toBe(f.tex)
    }
  })
  it('jede Größe hat ihr Gegenstück und zurück', () => {
    for (const [a, b] of Object.entries(MIRROR)) expect(MIRROR[b!], a).toBe(a)
    expect(shownQuantity('jnE', true)).toBe('jpE')
    expect(shownQuantity('NSub', true)).toBe('NSubD')
    expect(shownQuantity('jnE', false)).toBe('jnE')
  })
  it('die Formel zum Wert zeigt beim pnp L_p und j_pE', () => {
    expect(shownFormula('LB', true)!.tex).toContain('L_p')
    expect(shownFormula('gamma', true)!.tex).toContain('j_{pE}')
    expect(shownFormula('gamma', false)!.tex).toContain('j_{nE}')
    expect(shownFormula('gmSatRev', true)!.tex).toContain('-K')
  })
  it('Effekt-Texte: beim pnp Löcher, beim pFET N_D', () => {
    expect(effectText('bipolar', 'active', true)!.text).toMatch(/Löcher|holes/)
    expect(effectText('bipolar', 'active', false)!.text).toMatch(/Elektronen|electrons/)
    expect(effectText('mosfet', 'substrate', true)!.text).toContain('N_D')
  })
  it('Halbleiter mit überwiegenden Akzeptoren: Löcher, Akzeptoren und p statt n', () => {
    expect(mirroredTexts('crystal', { ...CRYSTAL_INITIAL, ND: 0, NA: 1e16 })).toBe(true)
    expect(mirroredTexts('crystal', { ...CRYSTAL_INITIAL })).toBe(false)
    expect(mirroredTexts('bipolar', { ...BIPOLAR_INITIAL, type: 'pnp' })).toBe(true)
    expect(mirroredTexts('mosfet', { ...MOSFET_INITIAL })).toBe(false)
    // im Übergang überwiegen die Akzeptoren immer auf einer Seite: nichts zu spiegeln
    expect(mirroredTexts('junction', { ...JUNCTION_INITIAL })).toBe(false)
    for (const t of [de, en]) {
      expect(t.effects['crystal.freezeout'].text).toMatch(/sinkender Temperatur rückt W_F zum Donatorniveau|temperature falls, W_F moves to the donor level/)
      expect(t.effectsMirrored['crystal.freezeout']).toMatch(/sinkender Temperatur rückt W_F zum Akzeptorniveau|temperature falls, W_F moves to the acceptor level/)
      expect(t.effectsMirrored['crystal.exhaustion']).toContain('p ≈ N_A')
      expect(t.effectsMirrored['crystal.ptc']).toMatch(/bleibt p|p stays/)
    }
  })
})

describe('Ausfrieren: wo W_F liegt', () => {
  /** Abstand von W_F und des Störstellenniveaus zur Bandkante der Majoritäten */
  const at = (material: 'Si' | 'Ge' | 'GaAs', type: 'n' | 'p', other: number, T: number) => {
    const [ND, NA] = type === 'n' ? [1e16, other] : [other, 1e16]
    const s = evaluateCrystal({ ...CRYSTAL_INITIAL, material, ND, NA, T }, C, { profiles: false })
    return { WF: type === 'n' ? s.mat.Wg - s.eq.eta : s.eq.eta, level: type === 'n' ? s.eq.dWD : s.eq.dWA, case: detectCrystal(s, C).case }
  }
  // was der Text des Falls sagt: nicht „liegt zwischen“, das stimmt am Anfang des Ausfrierens nie
  it('mit sinkender Temperatur am Niveau, ohne die andere Dotierung zwischen Niveau und Band', () => {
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

describe('Halbleiter: Diagramme und Messwerte', () => {
  const at = (p: object) => evaluateCrystal({ ...CRYSTAL_INITIAL, ...p }, C)
  const chart = (key: string, p: object) => {
    const s = at(p)
    return crystalUI.chart(key, s, s.params as never, C, { log: true })
  }
  it('Dichte über T zeigt die Majoritäten: beim p-Halbleiter p mit seinem Plateau', () => {
    const p = chart('densityT', { ND: 0, NA: 1e16 })
    expect(p.series[0].label).toBe('p')
    // die Achse gilt auch für die Schatten, die ihre eigenen Majoritäten zeigen: n und p
    expect(p.y.label).toMatch(/ n, p in cm⁻³$/)
    expect(chart('densityT', {}).y.label).toBe(p.y.label)
    expect(p.point!.y / 1e16).toBeCloseTo(1, 1)
    expect(p.description).toContain('p = ')
    expect(chart('densityT', {}).series[0].label).toBe('n')
  })
  it('mit Licht heißen Dichten und Kurven, was sie sind: Gleichgewicht, ohne Licht', () => {
    expect(crystalUI.rows(at({ light: 0.5 })).map((r) => r.quantity)).toEqual(['n0', 'p0', 'ni'])
    expect(crystalUI.rows(at({})).map((r) => r.quantity)).toEqual(['n', 'p', 'ni'])
    for (const key of ['densityT', 'sigmaT']) {
      expect(chart(key, { light: 0.5 }).note).toBe(m.withoutLight)
      expect(chart(key, { light: 0.5 }).description).toContain(m.withoutLight)
      expect(chart(key, {}).note).toBeUndefined()
    }
  })
  it('SiO₂: feste Achsen und keine erfundenen Werte, keine Formel mit 0²/0', () => {
    for (const key of ['densityT', 'sigmaT', 'drift', 'mobility']) {
      const spec = chart(key, { material: 'SiO2', U: 5 })
      expect(spec.y.min, key).toBeGreaterThan(0)
      expect(spec.y.max, key).toBeGreaterThan(spec.y.min!)
      expect(Math.max(...spec.series.flatMap((s) => s.y)), key).toBe(0)
    }
    expect(crystalUI.rows(at({ material: 'SiO2' })).map((r) => r.formula)).toEqual(['nMaj', 'pMaj', 'ni'])
  })
})

describe('Schottky-Diode', () => {
  const at = (U: number) => evaluateJunction({ ...JUNCTION_INITIAL, metal: true, ND: 1e16, U }, C)
  it('den Strom tragen die Elektronen über die Barriere, die Löcher nur einen winzigen Teil', () => {
    const s = at(0.4)
    expect(s.j.therm / s.j.total).toBeGreaterThan(0.99)
    expect(s.j.diffN).toBeGreaterThan(0)
    expect(s.j.diffN / s.j.therm).toBeLessThan(1e-3)
  })
  it('im Teilchenbild laufen Elektronen ins Metall (rückwärts heraus), keine sichtbare Rekombination', () => {
    for (const U of [0.4, -5]) {
      const s = at(U)
      const plan = junctionPlan(s, junctionFrame(s))
      const therm = plan.streams.find((x) => x.id === 'therm')!
      expect(therm.count, String(U)).toBeGreaterThan(5)
      const legs = therm.legs(0)
      expect(legs.map((l) => l.kind)).toEqual(['e'])
      // vorwärts zum Metall (links), rückwärts zum n-Kontakt (rechts)
      const end = legs[0].path[legs[0].path.length - 1].u
      expect(U > 0 ? end < 0.5 : end > 0.9).toBe(true)
      for (const id of ['injN', 'rlz', 'gen']) expect(plan.streams.find((x) => x.id === id)?.count ?? 0, `${U} ${id}`).toBeLessThan(0.5)
    }
  })
})

describe('Ströme-Linse in jedem Betrieb', () => {
  const parts = (p: object) => currentParts(evaluateBipolar({ ...BIPOLAR_INITIAL, ...p }, C))
  it('normal: ① überwiegt, gesperrt: ④, invers gespiegelt mit ② in den Kollektor', () => {
    expect(parts({}).inverse).toBe(false)
    expect(parts({}).parts.one).toBeGreaterThan(0.9)
    expect(parts({ UBE: 0 }).parts.four).toBeGreaterThan(0.99)
    expect(parts({ UBE: 0 }).parts.one).toBeLessThan(0.01)
    const inv = parts({ UBE: 0, UCE: -0.65 })
    expect(inv.inverse).toBe(true)
    // der schwach dotierte Kollektor ist ein schlechter Emitter: viel ②
    expect(inv.parts.two).toBeGreaterThan(inv.parts.one)
    for (const p of [{}, { UBE: 0 }, { UCE: 0.1 }, { UBE: 0, UCE: -0.65 }, { UCE: -2 }, { type: 'pnp' }])
      for (const v of Object.values(parts(p).parts)) expect(v >= 0 && v <= 1, JSON.stringify(p)).toBe(true)
  })
})

/** Zeichenfläche, die mitschreibt: Texte und Linienzüge mit ihrer Farbe (px in der Linse) */
function recorder() {
  const texts: { t: string; x: number; y: number; color: string }[] = []
  const lines: { color: string; pts: [number, number][] }[] = []
  const props: Record<string, unknown> = {}
  let pts: [number, number][] = []
  const calls: Record<string, unknown> = {
    measureText: (t: string) => ({ width: 7 * t.length }),
    beginPath: () => (pts = []),
    moveTo: (x: number, y: number) => pts.push([x, y]),
    lineTo: (x: number, y: number) => pts.push([x, y]),
    stroke: () => lines.push({ color: String(props.strokeStyle), pts }),
    fillText: (t: string, x: number, y: number) => texts.push({ t, x, y, color: String(props.fillStyle) }),
  }
  const ctx = new Proxy(props, {
    get: (o, k: string) => calls[k] ?? o[k] ?? (() => undefined),
    set: (o, k: string, v) => {
      o[k] = v
      return true
    },
  }) as unknown as CanvasRenderingContext2D
  return { ctx, texts, lines }
}

describe('Linse: Skalen, Größtwerte und Schatten', () => {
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

  it('ϱ und E gehen genau ins Bild, auch wo die hoch dotierte Seite zwischen zwei Punkte fällt', () => {
    const q = 1.602e-19
    for (const p of [{}, { U: 0.6 }, { U: -16 }, { NA: 1e19, ND: 1e16 }, { NA: 1e17, ND: 1e17 }, { ND: 1e14, Wn: 1e-4 }, { metal: true }]) {
      const s = evaluateJunction({ ...JUNCTION_INITIAL, ...p }, C)
      const bs = junctionFrame(s).blocks!
      expect(bs.length, JSON.stringify(p)).toBe('metal' in p ? 1 : 2)
      expectRel(peak(bs.map((b) => b.rho)), q * ('metal' in p ? s.params.ND : Math.max(s.params.NA, s.params.ND)), 1e-3)
      expectRel(peak(bs.map((b) => b.E0)), s.Emax, 1e-9)
      // neutral: gleich viel Ladung auf beiden Seiten (nicht beim Durchgriff bis an den Kontakt)
      if (!('metal' in p) && !s.reach) expectRel(-bs[0].rho * (bs[0].u1 - bs[0].u0), bs[1].rho * (bs[1].u1 - bs[1].u0), 1e-6)
    }
    for (const type of ['npn', 'pnp'] as const) {
      const s = evaluateBipolar({ ...BIPOLAR_INITIAL, type }, C)
      const bs = bipolarFrame(s).blocks!
      const sg = type === 'npn' ? 1 : -1
      expect(bs.map((b) => Math.sign(b.rho) * sg)).toEqual([1, -1, -1, 1])
      expectRel(peak(bs.map((b) => b.rho)), q * 1e19, 1e-3)
      // das Feld kommt von beiden Seiten gleich am Übergang an, größer als auf dem Raster
      for (const i of [0, 2]) expectRel(bs[i].E1, bs[i + 1].E0, 1e-6)
      expect(Math.sign(bs[0].E1)).toBe(sg)
      expect(peak(bs.map((b) => b.E1))).toBeGreaterThan(peak(bipolarFrame(s).E))
    }
  })
  it('die Kästen bleiben aufsteigend, auch beim Durchgriff durch die Basis', () => {
    for (const p of [{ WB: 0.05e-4, NB: 1e15, UCE: 40 }, { WB: 0.05e-4, NB: 1e15, UBE: -2, UCE: 5 }, { WB: 0.3e-4, NB: 1e16, UCE: 40 }]) {
      const bs = bipolarFrame(evaluateBipolar({ ...BIPOLAR_INITIAL, ...p }, C)).blocks!
      expect(monotonic(bs.flatMap((b) => [b.u0, b.u1])), JSON.stringify(p)).toBe(true)
    }
  })
  it('im Vorgang gleitet jeder Kasten; ändert sich ihre Zahl (Metall), gelten die neuen', () => {
    const f = (p: object) => junctionFrame(evaluateJunction({ ...JUNCTION_INITIAL, ...p }, C))
    const [a, b] = [f({}), f({ U: -5 })]
    const mid = lerpFrame(a, b, 0.25).blocks!
    mid.forEach((z, i) => {
      for (const k of ['u0', 'u1', 'rho', 'E0', 'E1'] as const) expect(z[k]).toBeCloseTo(0.75 * a.blocks![i][k] + 0.25 * b.blocks![i][k], 6)
    })
    const metal = f({ metal: true })
    expect(lerpFrame(a, metal, 0.5).blocks).toBe(metal.blocks)
  })
  it('Feld und Ladung: daneben steht der Größtwert, Schatten auch bei ϱ, die schmale Seite sichtbar', () => {
    const s = evaluateJunction(JUNCTION_INITIAL, C)
    const other = evaluateJunction({ ...JUNCTION_INITIAL, NA: 1e19, U: -2 }, C)
    const r = lens(junctionUI, s, 'field')
    const ts = r.texts.map((x) => x.t)
    for (const t of ['+0,16', '−0,16', '+10', '−10', '+0,73']) expect(ts, t).toContain(t)
    // die p-Seite als Kasten von 1,5 px, links am Übergang
    const box = r.lines.find((l) => l.color === 'el')!.pts.map((p) => p[0])
    expect(Math.max(...box) - Math.min(...box)).toBeCloseTo(1.5, 6)
    expect(Math.max(...box)).toBeCloseTo(0.42 * 900, 3)
    const sh = lens(junctionUI, s, 'field', { shadows: [{ state: other, color: 'teal' }] })
    // je ein Umriss für beide Seiten, dazu E und φ; die Skala nimmt ihn mit
    expect(sh.lines.filter((l) => l.color === 'teal').length).toBe(4)
    expect(sh.texts.map((x) => x.t)).toContain('+1,6')
  })
  it('niedrige Linse: keine zwei Zahlen übereinander', () => {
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
  it('längs des Kanals: ohne Kanal liegt Q_K auf 0 und W_L ist gerade, bei U_DS = 0 der wahre Wert', () => {
    const off = lens(mosfetUI, evaluateMosfet({ ...MOSFET_INITIAL, UGS: 0 }, C), 'along')
    const y = heights(off.lines.find((l) => l.color === 'el')!.pts)
    // Zeile 82,7 px hoch: die Linie steht im untersten Zehntel
    expect(Math.min(...y)).toBeGreaterThan(24 + 2 * 82.6 - 12)
    const WL = heights(off.lines.filter((l) => l.color === 'fg').at(-1)!.pts)
    expect(Math.max(...WL) - Math.min(...WL)).toBeLessThan(0.1)
    const flat = lens(mosfetUI, evaluateMosfet({ ...MOSFET_INITIAL, UDS: 0 }, C), 'along').texts.map((x) => x.t)
    expect(flat).toContain('8,6·10⁻⁷')
    expect(flat.some((t) => /0,65/.test(t))).toBe(false)
    const on = lens(mosfetUI, evaluateMosfet(MOSFET_INITIAL, C), 'along').texts.map((x) => x.t)
    for (const t of ['1', '0', '8,6·10⁻⁷']) expect(on, t).toContain(t)
    // vertauschte Source: U beginnt bei 0, nicht bei einem Rundungsrest
    expect(lens(mosfetUI, evaluateMosfet({ ...MOSFET_INITIAL, UDS: -0.5 }, C), 'along').texts.some((x) => /⁻¹⁶/.test(x.t))).toBe(false)
  })
  it('längs des Kanals: beim pFET hat Q_K die Farbe der Löcher', () => {
    const colors = (type: 'nfet' | 'pfet') => lens(mosfetUI, evaluateMosfet({ ...MOSFET_INITIAL, type }, C), 'along').lines.map((l) => l.color)
    expect(colors('nfet')).toContain('el')
    expect(colors('pfet')).toContain('ho')
    expect(colors('pfet')).not.toContain('el')
  })
  it('quer: Schatten über derselben Tiefe, die RLZ eines höher dotierten Substrats ist schmaler', () => {
    const [state, sh] = [1e16, 1e17].map((NA) => evaluateMosfet({ ...MOSFET_INITIAL, NA }, C))
    const r = lens(mosfetUI, state, 'cross', { shadows: [{ state: sh, color: 'teal' }] })
    // Ende der RLZ: ab hier liegt W_L auf seinem letzten Wert
    const flatFrom = (pts: [number, number][]) => pts.find((p) => Math.abs(p[1] - pts[pts.length - 1][1]) < 0.1)![0] - 0.18 * 900
    const now = flatFrom(r.lines.filter((l) => l.color === 'fg' && l.pts.length > 5)[0].pts)
    const then = r.lines.filter((l) => l.color === 'teal')[0].pts
    expect(flatFrom(then) / now).toBeCloseTo(sh.cross!.wd / state.cross!.wd, 1)
    // und reicht bis an den rechten Rand
    expect(then[then.length - 1][0]).toBe(900)
  })
  it('Formelzeichen in Textfarben, die Farbe trägt die Linie', () => {
    // n und p am linken Rand (das n von n_i steht rechts)
    const color = (r: ReturnType<typeof lens>, t: string, x?: number) => r.texts.find((q) => q.t === t && (x === undefined || q.x === x))?.color
    const s = evaluateJunction({ ...JUNCTION_INITIAL, U: 0.5 }, C)
    const dens = lens(junctionUI, s, 'densities')
    expect([color(dens, 'n', 6), color(dens, 'p', 6)]).toEqual(['fg', 'fg'])
    const bands = lens(junctionUI, s, 'bands')
    expect([color(bands, 'Fn'), color(bands, 'Fp')]).toEqual(['mutedFg', 'mutedFg'])
    expect(bands.texts.some((x) => x.color === 'fermi')).toBe(false)
  })
  it('Halbleiter: passt „Besetzung f“ nicht in den Einschub, steht dort nur f', () => {
    const s = evaluateCrystal(CRYSTAL_INITIAL, C)
    const titles = (W: number) => lens(crystalUI, s, 'bands', { W }).texts.map((x) => x.t)
    expect(titles(900).some((t) => / f$/.test(t))).toBe(true)
    expect(titles(302).some((t) => / f$/.test(t))).toBe(false)
    for (const t of ['f', '0', '1']) expect(titles(302), t).toContain(t)
  })
})

describe('MOSFET im Querschnitt', () => {
  const draw = (p: object) => {
    const s = evaluateMosfet({ ...MOSFET_INITIAL, ...p }, C)
    const order: string[] = []
    const solid = new Set<number>()
    const props: Record<string, unknown> = { globalAlpha: 1 }
    const calls: Record<string, unknown> = {
      measureText: (t: string) => ({ width: 7 * t.length }),
      fillText: (t: string) => order.push(t),
      arc: (_x: number, y: number, r: number) => {
        // Ionen (r = 5) im Substrat mit voller Deckkraft: verarmt (der Punkt des Lesekopfs liegt darüber)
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
  it('keine RLZ unter dem Gate bei Akkumulation, tiefer mit der Bandverbiegung', () => {
    for (const type of ['nfet', 'pfet']) {
      expect(draw({ type, UGS: -2 }).rows).toBe(0)
      expect(draw({ type, UGS: 1 }).rows).toBeGreaterThan(2)
    }
    expect(draw({ UGS: -2, UDS: 5 }).rows).toBe(0)
  })
  it('die Namen liegen über den Teilchen', () => {
    const { order } = draw({})
    expect(order.filter((t) => t !== 'dot').length).toBeGreaterThan(4)
    expect(order.lastIndexOf('dot')).toBeLessThan(order.findIndex((t) => t !== 'dot'))
  })
})

describe('Landkarte: nur Paare, die sich lohnen', () => {
  it('jedes Paar nennt zwei Achsen, der Standard ist eins (in derselben Richtung)', () => {
    for (const ui of [crystalUI, junctionUI, bipolarUI, mosfetUI] as SimUI<unknown>[]) {
      const keys = new Set(PARAMS[ui.sim].map((sp) => sp.key).concat(ui.sim === 'bipolar' ? ['UBC'] : []))
      for (const [x, y] of ui.mapPairs) {
        expect(x).not.toBe(y)
        for (const k of [x, y]) expect(keys.has(k), `${ui.sim}.${k}`).toBe(true)
      }
      expect(ui.mapPairs.some(([x, y]) => x === ui.mapDefault[0] && y === ui.mapDefault[1])).toBe(true)
      // ein Paar nur einmal, in einer Richtung
      const seen = new Set(ui.mapPairs.map(([a, b]) => [a, b].sort().join('|')))
      expect(seen.size).toBe(ui.mapPairs.length)
    }
  })
})

describe('Landkarte: Pfeiltasten am Punkt', () => {
  const ui: SimUI<unknown>[] = [crystalUI, junctionUI, bipolarUI, mosfetUI] as SimUI<unknown>[]
  it('jede Achse, die mit „ohne“ beginnt: hinaus auf den kleinsten Wert und wieder zurück', () => {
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
  it('ein Schritt ändert nur die Achse der Taste, die andere nicht einmal beim Runden', () => {
    for (const u of ui) {
      for (const [x, y] of u.mapPairs) {
        for (const [k, other] of [[x, y], [y, x]]) {
          const p0 = u.initial as unknown as Record<string, unknown>
          const p1 = stepAxis(axisCore(u.sim, k, other), p0, 0.02, C)
          // U_BC setzt U_CE; neben U_BC hält U_BE es fest, U_CE folgt
          const moves = k === 'UBC' ? ['UCE'] : k === 'UBE' && other === 'UBC' ? ['UBE', 'UCE'] : [k]
          for (const key of Object.keys(p0)) if (!moves.includes(key)) expect(p1[key], `${u.sim} ${k}: ${key}`).toBe(p0[key])
        }
      }
    }
  })
  it('bei N_E = N_B bewegt sich U_CE (die Rundung von N_B galt sonst als Grenze)', () => {
    const p0 = { ...BIPOLAR_INITIAL, NE: 3e17, NB: 3e17, UCE: 5 } as unknown as Record<string, unknown>
    const p1 = restrict('bipolar', p0, stepAxis(axisCore('bipolar', 'UCE', 'NB'), p0, -0.02, C), C)
    expect(p1.UCE as number).toBeLessThan(4.6)
    expect(p1.NB).toBe(3e17)
  })
})

describe('Landkarte: Namen der Gebiete', () => {
  const nx = 20
  const ny = 10
  const grid = (f: (ix: number, iy: number) => string) => Array.from({ length: nx * ny }, (_, k) => f(k % nx, Math.floor(k / nx)))
  it('zwei getrennte Ecken desselben Falls: je ein Name, jeder in seiner Ecke', () => {
    // links unten und rechts oben „-“, dazwischen „a“ (der Schwerpunkt aller „-“ läge in „a“)
    const cells = grid((ix, iy) => (ix + iy < 9 || nx - 1 - ix + (ny - 1 - iy) < 9 ? '-' : 'a'))
    const spots = labelSpots(cells, nx, ny, 10, 10, () => 30, 7)
    for (const s of spots) expect(cells[Math.floor(s.y / 10) * nx + Math.floor(s.x / 10)]).toBe(s.key)
    expect(spots.filter((s) => s.key === '-').length).toBe(2)
  })
  it('ein schmales Band: senkrecht; zu klein: kein Name', () => {
    const cells = grid((ix) => (ix >= 9 && ix <= 11 ? 'b' : 'a'))
    const spots = labelSpots(cells, nx, ny, 10, 10, (k) => (k === 'b' ? 60 : 40), 7)
    const b = spots.find((s) => s.key === 'b')
    expect(b?.vertical).toBe(true)
    expect(labelSpots(cells, nx, ny, 10, 10, () => 500, 7)).toEqual([])
  })
})

describe('Speicherphase', () => {
  it('der Übergang bleibt in Durchlass, bis die Ladung abgeflossen ist; Bänder folgen U_j', () => {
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
  it('das Diagramm „Strom über der Zeit“ zeigt den Rückstrom auch bei kurzer Speicherzeit', () => {
    // K3.11: t_s = 0,4 µs von 60 µs, jede zwölfte Stützstelle ließ das Plateau aus
    const from = { ...J0, U: 0.6 }
    const to = { ...J0, U: -5 }
    const s = computeStored({ sim: 'junction', from, to, constants: C })!
    const all = { times: s.times, j: s.j, t: s.times[s.times.length - 1], ts: s.ts }
    const html = renderToStaticMarkup(createElement(TransientChart, { tr: all }))
    const d = [...html.matchAll(/ d="(M[^"]+)"/g)].map((r) => r[1]).sort((a, b) => b.length - a.length)[0]
    const lowest = Math.max(...[...d.matchAll(/[ML][\d.-]+ ([\d.-]+)/g)].map((r) => Number(r[1])))
    // die y-Achse reicht 5 % unter den kleinsten Strom: er liegt 4 % der Fläche über dem unteren Rand
    const H = 130
    const [top, bottom] = [22, H - 38]
    const [min, max] = [Math.min(...s.j) * 1.05, Math.max(...s.j) * 1.05]
    expect(lowest).toBeCloseTo(top + (1 - (Math.min(...s.j) - min) / (max - min)) * (bottom - top), 0)
  })
  it('ohne Speicherphase gleiten Bänder und Zonen mit der Hauptzeit (kein Sprung im ersten Schritt)', () => {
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

describe('Durchgriff: die RLZ reicht bis an den Kontakt', () => {
  const steps = (phi: Float64Array, barrier: number) => {
    let worst = 0
    for (let i = 1; i < phi.length; i++) worst = Math.max(worst, Math.abs(phi[i] - phi[i - 1]))
    return worst / barrier
  }
  const q = C.q
  for (const [name, prm] of [
    ['dünnes n-Gebiet, Sperr', { NA: 1e18, ND: 1e14, Wn: 1e-4, U: -5 }],
    ['dünnes n-Gebiet, Gleichgewicht', { NA: 1e18, ND: 1e14, Wn: 1e-4, U: 0 }],
    ['sehr dünn, −16 V', { NA: 1e18, ND: 1e14, Wn: 0.1e-4, U: -16 }],
    ['dünnes p-Gebiet', { NA: 1e14, ND: 1e18, Wp: 1e-4, U: -5 }],
    ['beide Seiten', { NA: 1e14, ND: 1e14, Wp: 0.5e-4, Wn: 0.5e-4, U: -10 }],
    ['Schottky', { metal: true, ND: 1e14, Wn: 1e-4, U: -5 }],
  ] as const) {
    it(`Bänder ohne Sprung, |E|max und w passen zur Spannung (${name})`, () => {
      const s = evaluateJunction({ ...JUNCTION_INITIAL, ...prm }, C)
      expect(s.reach).toBe(true)
      expect(steps(s.profiles!.phi, s.barrier)).toBeLessThan(0.05)
      // U_D − U = ∫|E| dx über die RLZ (Trapez über die Profile; nicht über die Sprünge des Felds an
      // ihren Rändern, wo die Flächenladung am Kontakt sitzt)
      const pr = s.profiles!
      let integral = 0
      for (let i = 1; i < pr.x.length; i++) if (pr.E[i] !== 0 && pr.E[i - 1] !== 0) integral += 0.5 * (Math.abs(pr.E[i]) + Math.abs(pr.E[i - 1])) * (pr.x[i] - pr.x[i - 1])
      expectRel(integral, s.barrier, 0.02)
      expectRel(Math.max(...Array.from(pr.E, Math.abs)), s.Emax, 0.02)
      expect(s.w).toBeLessThanOrEqual(s.params.Wp + s.params.Wn)
      expectRel(s.Cs, (C.eps0 * s.mat.epsr) / s.w, 1e-9)
    })
  }
  it('stetig an der Schwelle: w und |E|max ändern sich ohne Sprung, wenn die Weite unter w_n fällt', () => {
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
    // ganz ohne Durchgriff wie im Skript: |E|max = q·N_D·w_n/ε
    const s = at(300e-4)
    expectRel(s.Emax, (q * 1e14 * s.wn) / (C.eps0 * s.mat.epsr), 1e-9)
  })
  it('die Barriere wird nie negativ (U_j > U_D bei dünnen, schwach dotierten Gebieten)', () => {
    const s = evaluateJunction({ ...JUNCTION_INITIAL, NA: 1e14, ND: 1e14, U: 1 }, C)
    expect(s.Uj).toBeGreaterThan(s.UD)
    expect(s.barrier).toBeGreaterThan(0)
    expect(fillFormula(FORMULAS.barrier, () => '1')).toContain('\\max')
  })
})

describe('Durchgriff durch Emitter und Kollektor', () => {
  for (const [name, prm] of [
    ['Kollektor', { NC: 1e14, WC: 0.1e-4, UCE: 10 }],
    ['Emitter', { NB: 1e19, NE: 1e17, WE: 0.1e-4, UBE: -5 }],
    ['pnp, Kollektor', { type: 'pnp', NC: 1e14, WC: 0.1e-4, UCE: 10 }],
  ] as const) {
    it(`Bänder ohne Sprung am Kontakt (${name})`, () => {
      const s = evaluateBipolar({ ...BIPOLAR_INITIAL, ...prm }, C)
      const pr = s.profiles!
      let worst = 0
      for (let i = 1; i < pr.WL.length; i++) worst = Math.max(worst, Math.abs(pr.WL[i] - pr.WL[i - 1]))
      // die größte Stufe zwischen zwei Punkten: höchstens ein Zehntel der ganzen Bandverbiegung
      const span = Math.max(...pr.WL) - Math.min(...pr.WL)
      expect(worst / span).toBeLessThan(0.1)
      expect(s.EcE + s.EcC).toBeGreaterThan(0)
    })
  }
})

describe('Diagramme und Marken an Übergang und Transistor', () => {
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
  /** Abstand des Arbeitspunkts von der gezeichneten Kurve, relativ */
  const off = (spec: ReturnType<typeof jChart>, series = spec.series[0]) => {
    const { x, y } = spec.point!
    const k = series.x.findIndex((v, i) => i > 0 && series.x[i - 1] <= x && x <= v)
    if (k < 0) return Infinity
    const [x0, x1] = [series.x[k - 1], series.x[k]]
    const yc = x1 === x0 ? series.y[k] : series.y[k - 1] + ((series.y[k] - series.y[k - 1]) * (x - x0)) / (x1 - x0)
    return Math.abs(yc - y) / Math.abs(y)
  }

  it('Formel zu j: die eingesetzten Zahlen geben den gezeigten Strom, bei jedem Anteil', () => {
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
  it('Formel zu U_D der Schottky-Diode: mit n_n0, auch bei Eigenleitung', () => {
    for (const T of [300, 350, 450]) {
      const s = J({ material: 'Ge', metal: true, ND: 1e14, T })
      const v: Record<string, number> = { ...junctionUI.values(s, C), PhiB: C.PhiB_Ge }
      for (const k of FORMULAS.UDs.vars) expect(v[k.key], k.key).toBeDefined()
      expect(FORMULAS.UDs.sub).toContain('{nn0}')
      expect(v.PhiB - v.UT * Math.log(v.NLT / v.nn0)).toBeCloseTo(s.UD, 6)
    }
  })
  it('jede Marke steht, wo ihr Fall beginnt', () => {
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
  it('die Marke des Durchbruchs hängt nicht an U, auch wenn sich der Übergang erwärmt', () => {
    const mark = (U: number) => junctionUI.marks(J({ material: 'Ge', metal: true, ND: 5e16, U }), C, 'U').find((k) => k.key === 'breakdown')!.at
    for (const U of [-9, -4, 0.2]) expect(mark(U) / mark(0)).toBeCloseTo(1, 5)
  })
  it('die Grenze zur Sättigung gibt es nur mit U_BE > 0', () => {
    expect(bipolarUI.marks(B({ UBE: -1 }), C, 'UCE')).toEqual([])
    expect(bipolarUI.marks(B({ UBE: 0 }), C, 'UCE')).toEqual([])
    expect(bipolarUI.marks(B({}), C, 'UCE').map((k) => k.at)).toEqual([0.65])
  })
  it('der Arbeitspunkt liegt auf der Kurve', () => {
    for (const U of [-3, 0.72, 0.8, 1]) for (const key of ['iv', 'caps', 'invC2']) expect(off(jChart(key, { U })), `${key} ${U}`).toBeLessThan(0.02)
    expect(off(jChart('iv', { ND: 1e17, U: -11.85 }))).toBeLessThan(0.02)
    for (const log of [false, true])
      for (const UCE of [0.1, 0.05, -0.05, 5]) {
        const spec = bChart('output', { UCE }, log)
        expect(off(spec, spec.series[2]), `${UCE} ${log}`).toBeLessThan(0.02)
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
  it('die Verlängerung in 1/C_s² beginnt auch bei U > U_D an der Geraden', () => {
    const spec = jChart('invC2', { U: 1 })
    expect(spec.series[1].x[0]).toBeLessThan(spec.series[1].x[1])
    expect(spec.series[1].y[0]).toBeGreaterThan(0)
  })
  it('Kapazitäten enden an den Grenzen der Regler', () => {
    const spec = jChart('caps', { material: 'Ge', ND: 1e18, Wn: 1e-4, Wp: 1e-4 })
    const st = J({ material: 'Ge', ND: 1e18, Wn: 1e-4, Wp: 1e-4, U: 1 })
    expect(within('junction', st.params, st, C)).toBe(false)
    expect(spec.series[0].y.at(-1)).toBeNaN()
  })
  it('kehrt die Lawine I_B um, gibt es kein B, kein β und keine Grenzfrequenz', () => {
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
  it('in tiefer Sättigung (j_C < 0) gibt es kein B, in Zeile und Diagramm', () => {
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
    // „β über f“ zeigt eine Verstärkung genau dann, wenn die Zeile eine nennt
    for (const type of ['npn', 'pnp'])
      for (const p of [{ UBE: 0.65, UCE: -0.5 }, { UBE: 0, UCE: 5 }, { UBE: -1, UCE: 5 }, { UBE: 0.65, UCE: 5 }]) {
        const some = Number.isFinite(bipolarUI.rows(B({ ...p, type })).find((r) => r.quantity === 'B')!.value)
        expect(bChart('betaF', { ...p, type }).guides).toHaveLength(some ? 2 : 0)
      }
    // ein negativer Anteil, der am Kollektor ankommt, ist keiner
    expect(bipolarUI.rows(B({ UCE: 0 })).map((r) => r.value)).toEqual([NaN, NaN, NaN])
    expect(bipolarUI.rows(B({ UCE: 0.1 }))[0].value).toBeGreaterThan(0)
  })
  it('die Plakette j_C rechnet nur mit B, wo die Zeile eins zeigt; sonst gilt j_C = j_E − j_B', () => {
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
  it('U_ea steht nur dabei, wo es sie gibt', () => {
    const sat = bChart('output', { UCE: 0.1 }, false)
    expect(sat.guides).toEqual([])
    expect(sat.description).not.toContain('U_ea')
    expect(bChart('output', {}, false).description).toContain('U_ea')
    expect(bChart('output', { NB: 1e15, NC: 1e17, WB: 5e-4 }, false).guides).toHaveLength(1)
  })
})

describe('Anleitung', () => {
  it('jeder Schritt nennt eine Linse und ein Diagramm, die es in seiner Simulation gibt', () => {
    for (const ui of [crystalUI, junctionUI, bipolarUI, mosfetUI] as SimUI<unknown>[]) {
      for (const step of [...EFFECTS[ui.sim], ...guideSteps(ui.sim)]) {
        if (step.lens) expect(ui.lenses, `${ui.sim}.${step.key}`).toContain(step.lens)
        if (step.chart) expect(ui.charts, `${ui.sim}.${step.key}`).toContain(step.chart)
      }
    }
  })
})

describe('MOSFET: Marken, Diagramme und Formeln', () => {
  const at = (p: Partial<MosfetParams>) => evaluateMosfet({ ...MOSFET_INITIAL, ...p }, C)
  const chart = (key: string, p: Partial<MosfetParams>, log = false): ChartSpec => {
    const s = at(p)
    return mosfetUI.chart(key, s, s.params as unknown as Params, C, { log })
  }

  it('Marken: dort öffnet der Kanal und dort schnürt er ab, auch vertauscht und mit kurzem Kanal', () => {
    for (const p of [{}, { UDS: -0.4 }, { UDS: -0.5, UGS: 0.6, UBS: -1 }, { L: 0.05e-4, UGS: 0.8, UDS: 0.05 }, { L: 0.05e-4, UGS: 0.8 }, { L: 0.1e-4, UGS: 0.6, UDS: 3 }, { NK: 1e18, UGS: 0 }, { type: 'pfet' as const, UDS: -0.4 }, { type: 'pfet' as const, NK: 1e18, L: 0.1e-4 }]) {
      const s = at(p)
      const name = JSON.stringify(p)
      expect(at({ ...p, UGS: mosfetUI.marks(s, C, 'UGS')[0].at }).a, name).toBeCloseTo(0, 9)
      const hit = at({ ...p, UDS: mosfetUI.marks(s, C, 'UDS')[0].at })
      expect(hit.params.UDS / hit.a, name).toBeCloseTo(1, 9)
      expect(detectMosfet(hit, C).case, name).toBe('pinch')
    }
    // vertauscht leitet der Kanal schon, vorwärts nicht: keine Abschnürung zu zeigen
    expect(at({ UGS: 0.2, UDS: -0.5 }).a).toBeGreaterThan(0)
    expect(mosfetUI.marks(at({ UGS: 0.2, UDS: -0.5 }), C, 'UDS')).toEqual([])
    expect(mosfetUI.marks(evaluateMosfet({ ...MOSFET_INITIAL, L: 0.05e-4 }, { ...C, sigma0: 100 }), C, 'UDS')).toEqual([])
  })

  it('Ausgangskennlinien: U_DSsat hängt nicht am Arbeitspunkt und endet an den Grenzen', () => {
    const L = 0.05e-4
    const locus = (UDS: number) => chart('output', { L, UGS: 1, UDS }).series.at(-1)!
    const [a, b] = [locus(0.1), locus(0.4)]
    a.x.forEach((x, i) => expect(x).toBeCloseTo(b.x[i], 9))
    // zu jedem Punkt das U_GS, bei dem der Kanal dort abschnürt (a = U_DS)
    const s = at({ L, UGS: 1, UDS: 0 })
    const UGS = a.x.map((x) => s.Uth + (1 - s.sigma) * x)
    a.y.forEach((y, i) => expect(Number.isFinite(y), String(a.x[i])).toBe(allowed('mosfet', { ...MOSFET_INITIAL, L, UGS: UGS[i], UDS: a.x[i] } as unknown as Params, C)))
    expect(a.y.some(Number.isNaN)).toBe(true)
    // bis an die Grenze: dahinter fehlte sonst die Hälfte
    const last = a.y.findLastIndex(Number.isFinite)
    expect(a.x[last + 1] - a.x[last]).toBeLessThan(0.03)
  })
  it('die Legende nennt nur Kurven, die man sieht: U_DSsat auch beim kurzen Kanal, n_i nicht unter der Achse', () => {
    const legend = (spec: ChartSpec) => renderToStaticMarkup(createElement(Chart, { spec })).split('</svg>')[1]
    for (const p of [{}, { L: 0.05e-4, UGS: 0.8 }, { L: 0.05e-4, UGS: 1.1 }]) {
      const spec = chart('output', p)
      expect(spec.series.at(-1)!.y.filter(Number.isFinite).length, JSON.stringify(p)).toBeGreaterThan(5)
      expect(legend(spec)).toContain('DSsat')
    }
    // im Sperrbereich keine Abschnürung, beim letzten liegt sie ganz hinter den Grenzen
    for (const p of [{ UGS: -0.6 }, { L: 0.084e-4, T: 447, UGS: 2.04, UBS: -2.99 }]) expect(legend(chart('output', p))).not.toContain('DSsat')
    const density = (material: string) => {
      const s = evaluateCrystal({ ...CRYSTAL_INITIAL, material, ND: 1e16 } as never, C)
      return legend(crystalUI.chart('densityT', s, s.params as never, C, { log: true }))
    }
    expect(density('Si')).toMatch(/<sub>i</)
    expect(density('AlN')).not.toMatch(/<sub>i</)
  })

  it('der Hinweis „Verarmungstyp“ kommt nur mit Kanaldotierung', () => {
    const hot = at({ NA: 1e15, T: 400, UGS: 0 })
    expect(hot.Uth).toBeLessThan(0)
    expect(detectMosfet(hot, C).hints).not.toContain('depletionType')
    expect(detectMosfet(at({ NK: 1e18, UGS: 0 }), C).hints).toContain('depletionType')
  })

  it('C_GB geht in der Akkumulation gegen C_ox wie C(V) und fällt bis zur Schwelle', () => {
    for (const UGS of [-3, -2, -1, -0.5, 0]) {
      const s = at({ UGS })
      const cv = capacitanceCurve(s.params, C, 2, UGS, UGS + 1e-3)
      expectRel(s.CGB / s.CoxTotal, cv.points[0].C / cv.Cox, 0.01)
    }
    expect(at({ UGS: -3 }).CGB / at({ UGS: -3 }).CoxTotal).toBeGreaterThan(0.95)
    // stetig über das Flachband, und die Elektronen der Inversion zählen nicht mit
    let prev = at({ UGS: -3 })
    for (let UGS = -2.99; UGS < prev.Uth; UGS += 0.01) {
      const s = at({ UGS })
      expect(s.CGB, String(UGS)).toBeLessThan(prev.CGB)
      expect((prev.CGB - s.CGB) / s.CoxTotal, String(UGS)).toBeLessThan(0.05)
      prev = s
    }
  })

  it('Querschnitt: an der Oberfläche steht ψ_s, auch bei 2φ_b + U_CB < 0', () => {
    for (const p of [{ NA: 1e15, T: 420, UBS: 0.5, UDS: 0.5, cut: 0 }, { UDS: -1, cut: 1 }, {}, { UGS: -2 }]) {
      const cr = at(p).cross!
      expect(cr.psi[0], JSON.stringify(p)).toBeCloseTo(cr.psis, 9)
    }
  })

  // TeX der eingesetzten Formel als JavaScript: genug für I_D, g_m und U_DSsat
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
  it('die eingesetzten Zahlen geben den gezeigten Drainstrom, beide Typen und Richtungen, auch mit Substratdiode', () => {
    const keys = new Set<string>()
    for (const type of ['nfet', 'pfet'] as const)
      for (const NK of [0, 1e18])
        for (const p of [{}, { UGS: 0.3 }, { UDS: 0.1 }, { UDS: -0.4 }, { UGS: -1, UDS: -0.55, T: 400 }, { UDS: 0, UBS: 0.5 }, { L: 0.05e-4, UGS: 0.8 }, { L: 0.05e-4, UGS: 0.3, UDS: -0.3 }]) {
          const s = at({ ...p, type, NK })
          const f = mosfetFormulas(s)
          keys.add(f.ID)
          const name = `${f.ID} ${JSON.stringify({ ...p, NK })}`
          const shown = mosfetUI.values(s, C).ID
          // 10⁻²⁰: Rest der Differenz zweier gleicher Quadrate
          expect(Math.abs(compute(f.ID, s) - shown), name).toBeLessThan(1e-6 * Math.abs(shown) + 1e-20)
          expect(compute(f.UDSsat, s), name).toBeCloseTo(s.sign * s.UDSsat, 9)
        }
    expect([...keys].sort()).toEqual(['ID', 'IDP', 'IDPrev', 'IDrev'])
  })
  it('vertauscht nennt keine Formel U_GS − U_th: a zählt vom Drain aus', () => {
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
  it('g_m im Sperrbereich aus dem Kanalstrom, auch wo die Substratdiode den Drainstrom trägt', () => {
    for (const type of ['nfet', 'pfet'] as const)
      for (const p of [{ UGS: -0.6 }, { UGS: -1 }, { UGS: -0.8, T: 400 }, { UGS: -0.8, UDS: -0.5 }]) {
        const s = at({ ...p, type })
        const name = JSON.stringify([type, p])
        expectRel(compute(mosfetFormulas(s).gm, s), s.gm, 0.01)
        const v = mosfetUI.values(s, C)
        expect(Math.abs(v.ID + v.IBD - v.Ich), name).toBeLessThanOrEqual(1e-12 * Math.abs(v.IBD))
        // der Vergleich mit dem Bipolartransistor nimmt denselben Strom, sonst zeigte er nicht den Faktor m
        expect(chart('transfer', { ...p, type }).note, name).toContain(fmtQ(Math.abs(s.Ich) / s.mat.UT, 'gm'))
      }
  })
  it('g_m in der Sättigung: beide Seiten der Formel sind gleich', () => {
    for (const p of [{ L: 0.05e-4, UGS: 0.8 }, { UGS: 1, UDS: 3 }]) {
      const s = at(p)
      expectRel(Math.sqrt(2 * s.K * s.Ich * (1 + s.lambda * s.params.UDS)), s.gm, 0.01)
      expectRel(compute('gmSat', s), s.gm, 0.01)
    }
    for (const mirrored of [false, true]) for (const key of ['gmSat', 'gmSatRev']) expect(shownFormula(key, mirrored)!.tex).toMatch(/\\sqrt\{2K\|I_K\|\(1\+\\lambda \|U_\{DS\}\|\)\}.*I_K &= I_D\+I_\{BD\}/)
  })

  it('Übertragungskennlinie: I_D mit Substratdiode, g_m mit Vorzeichen', () => {
    for (const p of [{ UGS: -1, UDS: -0.55, T: 400 }, { UDS: 0, UBS: 0.5 }, {}]) {
      const s = at(p)
      expect(chart('transfer', p).point!.y).toBe(s.ID)
      expect(chart('transfer', p, true).point!.y).toBe(Math.max(Math.abs(s.ID), 1e-20))
      const { x, y } = chart('transfer', p).series[0]
      const i = x.findIndex((_, k) => Math.abs(-3 + (6 * k) / 90 - s.params.UGS) < 1e-9)
      expectRel(y[i], s.ID, 1e-6)
    }
    const s = at({ UDS: -0.4 })
    const gm = chart('transfer', { UDS: -0.4 }).series[1].y
    expectRel(gm[60] / 0.5, s.gm, 0.01)
    expect(s.gm).toBeLessThan(0)
  })

  it('C(V): der Arbeitspunkt liegt genau und auf der Kurve', () => {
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

  it('das lineare Diagramm richtet die Achse auch nach winzigen Strömen', () => {
    const html = (spec: ChartSpec) => renderToStaticMarkup(createElement(Chart, { spec }))
    const off = html(chart('output', { UGS: -2 }))
    expect(off).not.toContain('>0,5<')
    expect(off).toMatch(/10⁻²⁰/)
    // alles 0: weiter 0 … 1; logarithmisch eine Dekade, nicht zwölf
    const flat = (v: number, log: boolean): ChartSpec => ({ x: { label: 'x', min: 0, max: 1 }, y: { label: 'y', log, min: v, max: v }, series: [{ x: [0, 1], y: [v, v], color: 'fg' }], description: '' })
    expect(html(flat(0, false))).toContain('>0,5<')
    expect(html(flat(1e-12, true)).match(/>10⁻?[⁰¹²³⁴⁵⁶⁷⁸⁹]+</g)).toEqual(['>10⁻¹²<', '>10⁻¹¹<'])
  })

  it('eine Kurve verlässt das Diagramm, statt am Rand waagrecht weiterzulaufen', () => {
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
  it('Schatten: gestrichelt, was auch sonst gestrichelt ist (U_DSsat, n_i), sonst durchgezogen', () => {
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
  it('Hilfslinien: nur in der Fläche, was außerhalb liegt steht darunter; der Text liegt über den Kurven', () => {
    const show = (p: Record<string, unknown>) => {
      const s = evaluateBipolar({ ...BIPOLAR_INITIAL, ...p }, C)
      return renderToStaticMarkup(createElement(Chart, { spec: bipolarUI.chart('betaF', s, s.params as never, C, { log: true }) }))
    }
    const lines = (html: string) => html.match(/stroke="var\(--kind-s-border\)" stroke-dasharray/g)?.length ?? 0
    const inside = show({})
    expect(lines(inside)).toBe(2)
    expect(inside).not.toContain('</p>')
    // die Texte nach der Kurve, je in einer eigenen Zeile
    const texts = [...inside.matchAll(/<text x="[^"]+" y="([\d.]+)"[^>]*paint-order="stroke"/g)]
    expect(texts).toHaveLength(2)
    expect(texts[0].index).toBeGreaterThan(inside.indexOf('<path'))
    expect(Math.abs(Number(texts[0][1]) - Number(texts[1][1]))).toBeGreaterThanOrEqual(16)
    // f_β = 111 Hz und f_T = 38 Hz liegen links von 1 kHz
    const slow = show({ UBE: 0.3, UCE: 5, WB: 10e-4 })
    expect(lines(slow)).toBe(0)
    expect(slow.split('</svg>')[1]).toMatch(/111 Hz.*38,4 Hz/)
  })
  it('C_D über f: bei kurzer Speicherzeit geht der Wert für kleine f nicht in der Rundung unter', () => {
    for (const tau of [5e-12, 1e-8, 1e-5]) for (const f of [10, 1e4, 1e9]) {
      const { gd, CD } = diffusionAtFrequency(1, tau, tau, f)
      // g_d + jωC_D/2 = √(1 + jωτ) (C_D ist auf f → 0 bezogen): das Quadrat gibt wieder 1 + jωτ
      const w = 2 * Math.PI * f
      expectRel(gd * CD, tau, 1e-9)
      expect(gd ** 2 - ((w * CD) / 2) ** 2, `${tau} ${f}`).toBeCloseTo(1, 6)
    }
  })

  it('pFET: die Texte nennen die Richtung von U_th, nicht die des Betrags', () => {
    // auch beim Verarmungstyp (U_th > 0) stimmt so, was Substrat, Dotierung, DIBL und Wärme tun
    const Uth = (p: Partial<MosfetParams>) => mosfetUI.values(at({ type: 'pfet', NK: 1e18, L: 0.1e-4, UGS: 0.3, ...p }), C).Uth
    expect(Uth({})).toBeGreaterThan(0)
    expect(Uth({ UBS: -1 })).toBeLessThan(Uth({}))
    expect(Uth({ NA: 3e17 })).toBeLessThan(Uth({}))
    expect(Uth({ UDS: 2 })).toBeGreaterThan(Uth({}))
    expect(Uth({ T: 350 })).toBeGreaterThan(Uth({}))
    for (const key of ['cutoff', 'bodyEffect', 'substrate', 'shortChannel', 'tempCross']) for (const t of [effectsMirroredDe, effectsMirroredEn]) expect(t[`mosfet.${key}`], key).not.toContain('|U_th|')
  })
})
