import { describe, expect, it } from 'vitest'

import { DEFAULTS as C, withChanges } from '@/lib/constants'
import { CRYSTAL_INITIAL, evaluateCrystal } from '@/lib/sims/crystal'
import { JUNCTION_INITIAL, evaluateJunction } from '@/lib/sims/junction'
import { crystalTransient, junctionTransient, snapAt, solvedAt } from '@/lib/transient'
import { expectRel } from '@/lib/test-utils'

describe('Umschalten der Diode (S. 165–166)', () => {
  const from = evaluateJunction({ ...JUNCTION_INITIAL, U: 0.6 }, C)
  const to = evaluateJunction({ ...JUNCTION_INITIAL, U: -5 }, C)
  const tr = junctionTransient(from, to, C)

  it('Sperrstrom fließt zuerst konstant weiter, dann fällt er', () => {
    expect(solvedAt(tr, 'j', tr.ts * 0.5)!).toBeLessThan(0)
    expectRel(-solvedAt(tr, 'j', tr.ts * 0.5)!, 5 / C.RV, 0.02)
    expect(Math.abs(solvedAt(tr, 'j', tr.duration)!)).toBeLessThan(0.01 * tr.jR)
  })
  it('t_s ≈ τ·ln(1 + j_F/j_R) zur Kontrolle (Ladungssteuerung, für j_F ≫ j_R)', () => {
    const f = evaluateJunction({ ...JUNCTION_INITIAL, U: 0.75 }, C)
    const t = evaluateJunction({ ...JUNCTION_INITIAL, U: -1 }, C)
    const r = junctionTransient(f, t, C)
    const jF = f.j.diffP + f.j.diffN
    const expected = t.tauMain * Math.log(1 + jF / r.jR)
    expect(jF / r.jR).toBeGreaterThan(5)
    expect(r.ts).toBeGreaterThan(0.4 * expected)
    expect(r.ts).toBeLessThan(1.5 * expected)
    expect(r.trr).toBeGreaterThan(r.ts)
  })
  it('kürzere Lebensdauer macht die Diode schneller', () => {
    const f2 = evaluateJunction({ ...JUNCTION_INITIAL, U: 0.6, tau0: 100e-9 }, C)
    const t2 = evaluateJunction({ ...JUNCTION_INITIAL, U: -5, tau0: 100e-9 }, C)
    expect(junctionTransient(f2, t2, C).ts).toBeLessThan(tr.ts / 10)
  })
  it('R_V wirkt auf die Speicherzeit', () => {
    const c2 = withChanges({ RV: 20 })
    const t2 = junctionTransient(evaluateJunction({ ...JUNCTION_INITIAL, U: 0.6 }, c2), evaluateJunction({ ...JUNCTION_INITIAL, U: -5 }, c2), c2)
    expect(t2.ts).toBeGreaterThan(tr.ts)
  })
  it('endet im Endzustand', () => {
    const end = snapAt(tr, 'n', tr.duration)!
    expect(Math.abs(end[0] - to.n.excess)).toBeLessThan(1e-6 * to.n.minor0 + 1)
  })
})

describe('dünnes Gebiet, das die RLZ fast füllt', () => {
  it('der Vorgang endet beim stationären Strom', () => {
    const p = { ...JUNCTION_INITIAL, ND: 1e14, Wn: 1e-4 }
    const to = evaluateJunction({ ...p, U: 0.6 }, C)
    expect(to.n.wDiff).toBeGreaterThan(2 * to.n.wNeutral)
    const tr = junctionTransient(evaluateJunction({ ...p, U: 0.55 }, C), to, C)
    expectRel(tr.j[tr.j.length - 1], to.j.total, 0.01)
  })
})

describe('Schottky-Diode', () => {
  // die App zeigt diesen Vorgang nicht (keine Speicherladung, `stored.needed`); der Strom soll trotzdem stimmen
  it('der Vorgang endet beim stationären Strom, samt thermischer Emission', () => {
    const p = { ...JUNCTION_INITIAL, material: 'Ge' as const, metal: true, ND: 1e17 }
    for (const [U0, U1] of [[0, 0.3], [0.3, 0.1], [0.3, -2]]) {
      const to = evaluateJunction({ ...p, U: U1 }, C)
      const tr = junctionTransient(evaluateJunction({ ...p, U: U0 }, C), to, C)
      expectRel(tr.j[tr.j.length - 1], to.j.total, 0.01)
    }
  })
})

describe('Licht aus und an (S. 93–94)', () => {
  it('die Dichte klingt mit τ ab', () => {
    const on = evaluateCrystal({ ...CRYSTAL_INITIAL, light: 0.01, length: 1000e-4, tau0: 10e-9 }, C)
    const off = evaluateCrystal({ ...CRYSTAL_INITIAL, light: 0, length: 1000e-4, tau0: 10e-9 }, C)
    const tr = crystalTransient(on, off, C)
    const mid = (t: number) => snapAt(tr, 'bar', t)![80]
    expectRel(mid(off.tau) / mid(0), Math.exp(-1), 0.02)
  })
})

describe('Halbleiter: Strom und Leitfähigkeit mit Licht und anderem dazu', () => {
  const at = (o: Partial<typeof CRYSTAL_INITIAL>) => evaluateCrystal({ ...CRYSTAL_INITIAL, U: 5, ...o }, C)
  const both = (tr: ReturnType<typeof crystalTransient>, share: number) => (['j', 'sigma'] as const).map((k) => solvedAt(tr, k, share * tr.duration)!)
  it('was die Temperatur ändert, gleitet mit der Hauptzeit, in beiden gleich', () => {
    for (const [a, b] of [[at({}), at({ T: 500, light: 0.5 })], [at({ T: 500, light: 0.5 }), at({})]]) {
      const tr = crystalTransient(a, b, C)
      expect(both(tr, 0)).toEqual([a.j, a.sigma])
      // nach 1 % des Vorgangs (6 % von τ) ist fast noch der ganze Weg übrig
      const [j, sigma] = both(tr, 0.01)
      expect(Math.abs(j - a.j)).toBeLessThan(0.15 * Math.abs(b.j - a.j))
      expect(Math.abs(sigma - a.sigma)).toBeLessThan(0.15 * Math.abs(b.sigma - a.sigma))
      const end = both(tr, 1)
      expectRel(end[0], b.j, 0.01)
      expectRel(end[1], b.sigma, 0.01)
    }
  })
  it('die Leitfähigkeit folgt dem Überschuss der Lösung wie der Strom', () => {
    const tr = crystalTransient(at({ ND: 1e14 }), at({ ND: 1e14, light: 0.5 }), C)
    // schwaches Feld: j = σ·E zu jeder Zeit
    const { E } = at({ ND: 1e14 })
    for (const share of [0.02, 0.1, 0.5, 1]) {
      const [j, sigma] = both(tr, share)
      expectRel(j, sigma * E, 0.1)
    }
  })
})
