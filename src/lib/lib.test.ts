import { describe, expect, it } from 'vitest'

import { modelWarnings, violated } from '@/lib/checks'
import { DEFAULTS as C, DEFS, ORDERED, changed, trusted, valueWarnings, withChanges, withinLimits } from '@/lib/constants'
import { formatTrim, parseNumber } from '@/lib/format'
import { allFinite } from '@/lib/physics/numeric'
import { headerRoom, pickTimeLevel, spread } from '@/lib/layout'
import { sanitize, violatedLimits } from '@/lib/limits'
import { onTrack, PARAMS, spec } from '@/lib/params'
import { axisCore } from '@/lib/mapgrid'
import { BIPOLAR_INITIAL, evaluateBipolar } from '@/lib/sims/bipolar'
import { CRYSTAL_INITIAL, evaluateCrystal } from '@/lib/sims/crystal'
import { JUNCTION_INITIAL, evaluateJunction } from '@/lib/sims/junction'
import { MOSFET_INITIAL, evaluateMosfet } from '@/lib/sims/mosfet'
import { SIMS, type Sim } from '@/lib/sims'
import { autoSlow, DEFAULT_TEMPO, PARTICLE_FACTORS, processScreenTime, SCREEN_MAX, SCREEN_MIN, SLOW_STEPS, stepFrom } from '@/lib/tempo'
import { fromHash, toHash } from '@/lib/url'

const INITIALS = {
  crystal: CRYSTAL_INITIAL,
  junction: JUNCTION_INITIAL,
  bipolar: BIPOLAR_INITIAL,
  mosfet: MOSFET_INITIAL,
} as Record<Sim, Record<string, unknown>>

describe('Zustand im Link', () => {
  it('in die Adresse und zurück ergibt denselben Zustand', () => {
    for (const sim of SIMS) {
      const params = { ...INITIALS[sim] }
      for (const spec of PARAMS[sim]) {
        if (spec.kind === 'choice') continue
        params[spec.key] = spec.fromPos(0.37)
      }
      const hash = toHash(sim, params, 'bands', { Wg_Si: 1.2 })
      const back = fromHash(hash, INITIALS)
      expect(back?.sim).toBe(sim)
      expect(back?.lens).toBe('bands')
      expect(back?.constants).toEqual({ Wg_Si: 1.2 })
      for (const spec of PARAMS[sim]) {
        const a = back?.params[spec.key]
        const b = params[spec.key]
        if (typeof b === 'number') expect(Math.abs((a as number) - b) / Math.max(Math.abs(b), 1e-30)).toBeLessThan(1e-5)
        else expect(a).toBe(b)
      }
    }
  })
  it('kaputte Werte fallen auf den Ausgangszustand zurück', () => {
    const back = fromHash('#sim=junction&NA=abc&ND=1e30&T=-5&material=Unobtainium&c.Wg_Si=-3&c.foo=2', INITIALS)
    expect(back?.params).toEqual(JUNCTION_INITIAL)
    expect(back?.constants).toEqual({})
    // leere Werte (ein abgeschnittener Link) sind keine 0
    expect(fromHash('#sim=crystal&ND=', INITIALS)?.params).toEqual(CRYSTAL_INITIAL)
    expect(fromHash('#sim=mosfet&UGS=&UDS=+&cut=', INITIALS)?.params).toEqual(MOSFET_INITIAL)
    expect(fromHash('#sim=junction&c.PhiMH=', INITIALS)?.constants).toEqual({})
    expect(fromHash('#sim=crystal&ND=0', INITIALS)?.params.ND).toBe(0)
    expect(fromHash('#sim=nichts', INITIALS)).toBeNull()
    expect(fromHash('', INITIALS)).toBeNull()
  })
})

describe('Marken und Weiten bleiben im Rahmen', () => {
  const uth = (prm: Partial<typeof MOSFET_INITIAL>) => evaluateMosfet({ ...MOSFET_INITIAL, ...prm }, C).Uth
  it('eine Schwellspannung jenseits des Reglers der Gatespannung liegt nicht auf seiner Bahn', () => {
    const UGS = spec('mosfet', 'UGS')
    const high = uth({ NA: 1e18, dox: 20e-7 })
    const low = uth({ NA: 1e17, NK: 1e18, dox: 20e-7 })
    expect(high).toBeGreaterThan(3)
    expect(low).toBeLessThan(-3)
    expect(onTrack(UGS, high, C)).toBe(false)
    expect(onTrack(UGS, low, C)).toBe(false)
    expect(onTrack(UGS, uth({}), C)).toBe(true)
    // die Enden selbst gehören dazu
    expect(onTrack(UGS, 3, C) && onTrack(UGS, -3, C)).toBe(true)
  })
  it('die Bahn richtet sich beim pn-Übergang nach dem Material', () => {
    const U = spec('junction', 'U')
    const end = U.fromPos(1, C, 'GaN')
    expect(onTrack(U, end, C, 'GaN')).toBe(true)
    expect(onTrack(U, end, C, 'Ge')).toBe(false)
  })
  it('Weiten rücken auseinander und bleiben in der Zeile, sonst stehen sie auf ihrer Stelle', () => {
    expect(spread([10, 100, 200], [50, 60, 40], 300, 4)).toEqual([10, 100, 200])
    // links hinaus und zwei übereinander
    expect(spread([-20, 41, 200], [66, 82, 66], 328, 4)).toEqual([0, 70, 200])
    // rechts hinaus: die Nachbarn weichen nach links
    expect(spread([10, 230, 290], [50, 60, 40], 300, 4)).toEqual([10, 196, 260])
  })
  it('hält der Header die Zeitsteuerung in seiner Zeile, bricht die Shell sie nicht um', () => {
    const [views, others, gap, hang] = [422, 295.4, 16, 8]
    const widths = [221.3, 179.3, 99.3]
    const seen = new Set<number>()
    for (let content = 880; content < 1140; content++) {
      const at = { content, brand: 119, views: views + 1 + 2 * gap, gap, others, hang }
      const level = pickTimeLevel(widths, headerRoom({ ...at, wraps: true }), false)
      // wie AppShell (`need`): die Knöpfe gerundet und ohne ihren Überstand; nie knapper als nötig
      const need = (i: number) => at.brand + views + Math.round(others + widths[i]) + 49
      if (level < 2) expect(need(level), `${content} px, Stufe ${level}`).toBeLessThanOrEqual(content)
      if (level > 0) expect(need(level - 1), `${content} px, Stufe ${level}`).toBeGreaterThan(content)
      // quer bricht nichts um: dort zählt der Überstand als Platz
      const low = pickTimeLevel(widths, headerRoom({ ...at, wraps: false }), true)
      if (low < 3) expect(need(low) - hang).toBeLessThanOrEqual(content)
      seen.add(level).add(low)
    }
    expect([...seen].sort()).toEqual([0, 1, 2, 3])
  })
})

describe('Konstanten', () => {
  it('jeder Eintrag hat Einheit, Grenzen, Vertrauensbereich und Quelle', () => {
    for (const d of DEFS) {
      expect(d.min, d.key).toBeLessThan(d.max)
      expect(d.value, d.key).toBeGreaterThanOrEqual(d.min)
      expect(d.value, d.key).toBeLessThanOrEqual(d.max)
      expect(d.trust[0], d.key).toBeLessThanOrEqual(d.value)
      expect(d.trust[1], d.key).toBeGreaterThanOrEqual(d.value)
      expect(d.source.length, d.key).toBeGreaterThan(0)
      expect(typeof d.unit).toBe('string')
      expect(d.tex.length).toBeGreaterThan(0)
    }
  })

  it('jede Konstante nimmt ihre eigenen Grenzen an, wie die Eingabe sie rundet', () => {
    for (const d of DEFS) {
      expect(withinLimits(d.key, Number(d.min.toPrecision(12))), `${d.key} min`).toBe(true)
      expect(withinLimits(d.key, Number(d.max.toPrecision(12))), `${d.key} max`).toBe(true)
    }
  })

  it('mit Standardwerten erscheint keine Warnung, in keinem Reglerzustand', () => {
    expect(valueWarnings(C)).toEqual([])
    // Ohne Änderung prüft die App nichts: hier die Voraussetzungen selbst, danach mit einer Änderung,
    // die nichts bewirkt (an den Enden der Regler sind manche schon mit den Standardwerten verletzt)
    for (const [a, b] of ORDERED) expect(C[a], `${a} < ${b}`).toBeLessThan(C[b])
    const c = withChanges({ thCutDrain: C.thCutDrain * (1 + 1e-9) })
    expect(changed(c)).toEqual(['thCutDrain'])
    for (const sim of SIMS) {
      // der Emitter ist mit Absicht so stark dotiert, dass Boltzmann nur noch näherungsweise gilt
      expect(violated(sim, INITIALS[sim], C), sim).toEqual(sim === 'bipolar' ? ['boltzmann'] : [])
      for (const pos of [0, 0.5, 1]) {
        const params = { ...INITIALS[sim] }
        for (const spec of PARAMS[sim]) if (spec.kind !== 'choice') params[spec.key] = spec.fromPos(pos)
        expect(modelWarnings(sim, params, c), `${sim} ${pos}`).toEqual([])
      }
    }
  })

  it('knapp außerhalb jedes Vertrauensbereichs erscheint eine Warnung', () => {
    for (const d of DEFS) {
      const outside = d.trust[1] * (d.trust[1] >= 0 ? 1.01 : 0.99) + (d.trust[1] === 0 ? 1e-6 : 0)
      const v = outside <= d.max ? outside : d.trust[0] * (d.trust[0] >= 0 ? 0.99 : 1.01)
      expect(trusted(d.key, v), d.key).toBe(false)
      expect(valueWarnings(withChanges({ [d.key]: v })), d.key).toContain(d.key)
    }
  })

  it('eine Grenze des Vertrauensbereichs gehört dazu, so abgetippt, wie die Warnung sie nennt', () => {
    for (const d of DEFS)
      for (const limit of d.trust) {
        const typed = Number((parseNumber(formatTrim(limit / d.scale, 6), d.unit) * d.scale).toPrecision(15))
        expect(trusted(d.key, typed), `${d.key} ${limit}`).toBe(true)
      }
  })

  it('verletzte Reihenfolge der Schwellen warnt', () => {
    expect(valueWarnings(withChanges({ thShort: 4 }))).toContain('thShort')
  })

  it('μ_min über μ_max warnt, auch wenn jeder Wert für sich im Vertrauensbereich liegt', () => {
    expect(valueWarnings(withChanges({ muMinP_Si: 550 }))).toEqual(['muMinP_Si'])
    expect(valueWarnings(withChanges({ muMaxN_GaN: 100, muMinN_GaN: 150 }))).toEqual(['muMinN_GaN', 'muMaxN_GaN'])
  })

  it('innerhalb seiner Grenzen geändert ändert jede Konstante mindestens ein Ergebnis, ohne NaN', () => {
    // Zustände, in denen jede Konstante wirkt
    const probes: { sim: Sim; p: Record<string, unknown> }[] = [
      { sim: 'crystal', p: { ...CRYSTAL_INITIAL, light: 0.3, U: 5, T: 300 } },
      { sim: 'crystal', p: { ...CRYSTAL_INITIAL, ND: 1e15, T: 60 } },
      { sim: 'crystal', p: { ...CRYSTAL_INITIAL, ND: 0, NA: 1e15, T: 60 } },
      ...(['Ge', 'GaAs', 'GaN', 'AlN'] as const).flatMap((material) => [
        { sim: 'crystal' as Sim, p: { ...CRYSTAL_INITIAL, material, light: 0.3, hnu: 3.5, U: 20, length: 1e-4, ND: 1e15, T: 300 } },
        { sim: 'crystal' as Sim, p: { ...CRYSTAL_INITIAL, material, ND: 1e16, T: 60 } },
        { sim: 'crystal' as Sim, p: { ...CRYSTAL_INITIAL, material, ND: 0, NA: 1e16, T: 200 } },
      ]),
      { sim: 'crystal', p: { ...CRYSTAL_INITIAL, material: 'SiO2' } },
      { sim: 'crystal', p: { ...CRYSTAL_INITIAL, U: 20, length: 1e-4 } },
      { sim: 'crystal', p: { ...CRYSTAL_INITIAL, ND: 0, NA: 1e16, U: 20, length: 1e-4 } },
      { sim: 'junction', p: { ...JUNCTION_INITIAL, U: 0.4, light: 0.5 } },
      { sim: 'junction', p: { ...JUNCTION_INITIAL, NA: 5e18, ND: 5e18, U: 0.1 } },
      { sim: 'junction', p: { ...JUNCTION_INITIAL, NA: 1e19, ND: 1e19, U: -1 } },
      { sim: 'junction', p: { ...JUNCTION_INITIAL, NA: 1e18, ND: 1e17, U: -16 } },
      { sim: 'junction', p: { ...JUNCTION_INITIAL, NA: 5e17, ND: 5e17, U: -8 } },
      // unter U_BR: jenseits davon setzt der Bahnwiderstand den Strom, nicht der Anteil der Lawine (UAval)
      { sim: 'junction', p: { ...JUNCTION_INITIAL, NA: 5e17, ND: 5e17, U: -5.4 } },
      { sim: 'junction', p: { ...JUNCTION_INITIAL, ND: 1e15, tau0: 10e-9, T: 450, U: -16 } },
      ...(['Si', 'Ge', 'GaAs', 'GaN'] as const).map((material) => ({
        sim: 'junction' as Sim,
        p: { ...JUNCTION_INITIAL, material, metal: true, ND: 1e16, U: 0.2 },
      })),
      { sim: 'bipolar', p: { ...BIPOLAR_INITIAL } },
      { sim: 'bipolar', p: { ...BIPOLAR_INITIAL, NB: 5e17, NC: 5e17, UCE: 10 } },
      { sim: 'mosfet', p: { ...MOSFET_INITIAL, UBS: -1, NK: 1e17, L: 0.1e-4, UDS: 1.5, UGS: 2, T: 350, dox: 2e-7 } },
      { sim: 'mosfet', p: { ...MOSFET_INITIAL, UDS: -2, UGS: 0, UBS: 0 } },
      { sim: 'mosfet', p: { ...MOSFET_INITIAL, UDS: 0.3, UGS: 2 } },
      { sim: 'mosfet', p: { ...MOSFET_INITIAL, type: 'pfet' } },
    ]
    const signature = (sim: Sim, p: Record<string, unknown>, c: typeof C): number[] => {
      switch (sim) {
        case 'crystal': {
          const s = evaluateCrystal(p as never, c, { profiles: false })
          return [s.eq.n, s.eq.p, s.j, s.sigma, s.maxExcess, s.L, s.eq.eta, s.ionized]
        }
        case 'junction': {
          const s = evaluateJunction(p as never, c, { profiles: false })
          return [s.j.total, s.UD, s.w, s.Tj, s.gd, s.lambda, s.CD, s.Emax]
        }
        case 'bipolar': {
          const s = evaluateBipolar(p as never, c, { profiles: false })
          return [s.j.C, s.j.B, s.wB, s.B]
        }
        case 'mosfet': {
          const s = evaluateMosfet(p as never, c, { profiles: false })
          return [s.ID, s.Uth, s.CGS, s.CDB, s.jG, s.Eox, s.cross!.psis, s.IBD]
        }
      }
    }
    const base = probes.map(({ sim, p }) => signature(sim, p, C))
    // Schwellen der Erkennung ändern Fälle, keine Ergebnisse, die Grenzen der Regler nur, wohin man
    // kommt (src/lib/limits.test.ts); R_V wirkt nur beim Umschalten (src/lib/transient.test.ts)
    for (const d of DEFS.filter((d) => d.group !== 'detection' && d.group !== 'limits' && d.key !== 'RV')) {
      const v = d.value === 0 ? 0.1 : d.value * (d.value > 0 ? 1.3 : 0.7)
      const v2 = Math.min(d.max, Math.max(d.min, v))
      const c = withChanges({ [d.key]: v2 })
      let differs = false
      probes.forEach(({ sim, p }, i) => {
        const sig = signature(sim, p, c)
        expect(allFinite(sig), `${d.key} in ${sim}`).toBe(true)
        if (sig.some((x, k) => Math.abs(x - base[i][k]) > 1e-9 * Math.abs(base[i][k]) + 1e-300)) differs = true
      })
      expect(differs, `${d.key} ändert kein Ergebnis`).toBe(true)
    }
  })

  it('Zurücksetzen stellt genau die Standardwerte her', () => {
    expect(changed(withChanges({}))).toEqual([])
    expect(withChanges({})).toEqual(C)
  })

  it('jede Voraussetzung der zweiten Prüfung hat einen Auslöser', () => {
    const w = (sim: Sim, p: object, ch: Record<string, number>) => modelWarnings(sim, p as Record<string, unknown>, withChanges(ch)).map((x) => x.assumption)
    expect(w('junction', JUNCTION_INITIAL, { Wg_Si: 0.5, NL_Si: 1e21, NV_Si: 1e21 })).toContain('doping')
    expect(w('crystal', { ...CRYSTAL_INITIAL, ND: 1e16 }, { NL_Si: 1e15 })).toContain('boltzmann')
    expect(w('junction', JUNCTION_INITIAL, { Wg_Si: 0.5, NL_Si: 1e21, NV_Si: 1e21 })).toContain('barrier')
    expect(w('junction', { ...JUNCTION_INITIAL, Wn: 10e-4 }, { muMaxP_Si: 48000, muMinP_Si: 5500 })).toContain('collisions')
    // Der Löser: ein nicht endliches Ergebnis zählt als Fehlschlag
    expect(violated('junction', { ...JUNCTION_INITIAL, NA: Number.NaN }, C)).toContain('solver')
    // und die betroffenen Konstanten werden genannt
    const mw = modelWarnings('crystal', { ...CRYSTAL_INITIAL } as Record<string, unknown>, withChanges({ NL_Si: 1e15, q: 1.7e-19 }))
    expect(mw.find((x) => x.assumption === 'boltzmann')?.constants).toEqual(['NL_Si'])
  })

  it('verbieten Konstanten im Vertrauensbereich selbst den Ausgangszustand, warnt die App', () => {
    // W_g,0 = 11 eV: der Kollektor bricht schon bei 2 V durch, jede Einstellung ist verboten
    const c = withChanges({ WgBR: 11, q: 1.7e-19 })
    const p = sanitize('bipolar', INITIALS.bipolar, c, INITIALS.bipolar)
    expect(violatedLimits('bipolar', p, c)).toEqual(['zener'])
    expect(modelWarnings('bipolar', p, c)).toEqual([{ assumption: 'limits', constants: ['WgBR'] }])
    for (const sim of SIMS) {
      for (const d of DEFS) {
        for (const v of d.trust) {
          const c = withChanges({ [d.key]: v })
          const p = sanitize(sim, INITIALS[sim], c, INITIALS[sim])
          if (violatedLimits(sim, p, c).length > 0) expect(modelWarnings(sim, p, c), `${sim} ${d.key} = ${v}`).not.toEqual([])
        }
      }
    }
  })

  it('Boltzmann beim pnp und pFET mit den gespiegelten Bändern (p-Emitter gegen N_V, n-Substrat gegen N_L)', () => {
    const c = withChanges({ NV_Si: 5e18 })
    expect(violated('bipolar', { ...BIPOLAR_INITIAL, type: 'pnp', NE: 1e18 }, c)).toContain('boltzmann')
    expect(violated('bipolar', { ...BIPOLAR_INITIAL, type: 'npn', NE: 1e18 }, c)).not.toContain('boltzmann')
    const n = withChanges({ NL_Si: 5e17 })
    expect(violated('mosfet', { ...MOSFET_INITIAL, type: 'pfet', NA: 1e17 }, n)).toContain('boltzmann')
    expect(violated('mosfet', { ...MOSFET_INITIAL, type: 'nfet', NA: 1e17 }, n)).not.toContain('boltzmann')
  })
})

describe('Spannungsregler', () => {
  it('Tastenschritte treffen 0 V genau: Pos1 und zehnmal Bild auf, und einzeln weg und zurück', () => {
    for (const sim of SIMS) {
      for (const sp of PARAMS[sim]) {
        if (sp.kind !== 'voltage') continue
        const go = (v: number, d: number) => sp.fromPos(Math.min(1, Math.max(0, sp.toPos(v) + d)))
        let v = sp.fromPos(0)
        for (let i = 0; i < 10; i++) v = go(v, sp.step * 10)
        expect(v, `${sim} ${sp.key} Bild auf`).toBe(0)
        for (const n of [1, 7, 45, 67, 99]) {
          for (const d of [sp.step, -sp.step]) {
            for (let i = 0; i < n; i++) v = go(v, d)
            for (let i = 0; i < n; i++) v = go(v, -d)
            expect(v, `${sim} ${sp.key} ${n} Schritte`).toBe(0)
          }
        }
      }
    }
  })
  it('der Punkt der Landkarte trifft U_BC = 0 genau', () => {
    const ax = axisCore('bipolar', 'UBC')
    for (let n = 1; n < 25; n++) {
      let v = ax.fromPos(0.5 + n * 0.02, C)
      for (let i = 0; i < n; i++) v = ax.fromPos(ax.toPos(v, C) - 0.02, C)
      expect(v, `${n} Schritte`).toBe(0)
    }
  })
})

describe('Geschwindigkeit', () => {
  it('eine Pfeiltaste führt von einem Wert zwischen zwei Stufen zur Nachbarstufe', () => {
    for (const steps of [SLOW_STEPS, PARTICLE_FACTORS]) {
      const n = steps.length - 1
      const to = (pos: number, by: number) => Math.round(Math.min(1, Math.max(0, stepFrom(pos, 1 / n, by))) * n)
      for (let i = 0; i <= n; i++) {
        // von einer Stufe genau eine weiter, an den Enden keine
        expect(to(i / n, 1)).toBe(Math.min(n, i + 1))
        expect(to(i / n, -1)).toBe(Math.max(0, i - 1))
        if (i === n) continue
        for (const between of [0.05, 0.4, 0.5, 0.6, 0.95]) {
          expect(to((i + between) / n, 1)).toBe(i + 1)
          expect(to((i + between) / n, -1)).toBe(i)
        }
      }
    }
  })
  it('„Automatisch anpassen“ hält die Hauptzeit für jede Lebensdauer und Basisweite zwischen 0,15 und 2 s', () => {
    for (let i = 0; i <= 40; i++) {
      const tau0 = 10 ** (-8 + (4 * i) / 40)
      const s = evaluateJunction({ ...JUNCTION_INITIAL, tau0 }, C, { quick: true })
      const slow = autoSlow(DEFAULT_TEMPO.junction.slow, s.tauMain)
      expect(s.tauMain * slow).toBeGreaterThanOrEqual(SCREEN_MIN)
      expect(s.tauMain * slow).toBeLessThanOrEqual(SCREEN_MAX)
    }
    for (let i = 0; i <= 40; i++) {
      const WB = 10 ** (Math.log10(0.05e-4) + ((Math.log10(20e-4) - Math.log10(0.05e-4)) * i) / 40)
      const s = evaluateBipolar({ ...BIPOLAR_INITIAL, WB }, C, { quick: true })
      const slow = autoSlow(DEFAULT_TEMPO.bipolar.slow, s.tauMain)
      expect(s.tauMain * slow).toBeGreaterThanOrEqual(SCREEN_MIN)
      expect(s.tauMain * slow).toBeLessThanOrEqual(SCREEN_MAX)
    }
  })
  it('die Standardwerte lassen einen Vorgang in ein bis zwei Sekunden ablaufen', () => {
    const j = evaluateJunction(JUNCTION_INITIAL, C, { quick: true })
    expect(processScreenTime(j.tauMain, DEFAULT_TEMPO.junction.slow)).toBeGreaterThan(1)
    expect(processScreenTime(j.tauMain, DEFAULT_TEMPO.junction.slow)).toBeLessThan(2)
    const b = evaluateBipolar(BIPOLAR_INITIAL, C, { quick: true })
    expect(b.tauMain * DEFAULT_TEMPO.bipolar.slow).toBeGreaterThan(0.2)
    expect(b.tauMain * DEFAULT_TEMPO.bipolar.slow).toBeLessThan(0.7)
    const m = evaluateMosfet(MOSFET_INITIAL, C, { quick: true })
    expect(m.tauMain * DEFAULT_TEMPO.mosfet.slow).toBeGreaterThan(0.2)
    expect(m.tauMain * DEFAULT_TEMPO.mosfet.slow).toBeLessThan(0.7)
  })
})
