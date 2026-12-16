import { describe, expect, it } from 'vitest'

import { DEFAULTS as C } from '@/lib/constants'
import { layout, reanchor, type Dot } from '@/lib/particles'
import { bipolarPlan, crystalPlan, junctionPlan, mosfetPlan } from '@/lib/plans'
import { Clock, makeProcess, shownFrame } from '@/lib/process'
import { BIPOLAR_INITIAL, evaluateBipolar } from '@/lib/sims/bipolar'
import { CRYSTAL_INITIAL, evaluateCrystal } from '@/lib/sims/crystal'
import { JUNCTION_INITIAL, evaluateJunction } from '@/lib/sims/junction'
import { MOSFET_INITIAL, evaluateMosfet } from '@/lib/sims/mosfet'
import { junctionTransient } from '@/lib/transient'
import { bipolarFrame, crystalFrame, junctionFrame, mosfetFrame } from '@/lib/view'

const a = evaluateJunction({ ...JUNCTION_INITIAL, U: 0.6 }, C)
const b = evaluateJunction({ ...JUNCTION_INITIAL, U: -5 }, C)

describe('Vorgänge und Uhr', () => {
  it('jeder Vorgang endet bei jeder Zeitlupe, in Echtzeit und mit reduzierter Bewegung im selben Zustand', () => {
    const p = makeProcess(junctionFrame(a), junctionFrame(b), b.tauMain)
    const end = shownFrame(p, p.duration)
    for (const slow of [1, 1e3, 5e4, 1e9]) {
      const clock = new Clock()
      for (let i = 0; i < 2000 && clock.t < p.duration; i++) clock.advance(1 / 60, slow, 1, false)
      if (slow === 1) expect(clock.t).toBeGreaterThan(p.duration)
      clock.finish(p.duration)
      expect(shownFrame(p, clock.t)).toBe(end)
    }
  })

  it('n Schritte vor und n zurück ergeben dasselbe Bild, auch über den Anfang hinweg', () => {
    const tr = junctionTransient(a, b, C)
    const p = makeProcess(junctionFrame(a), junctionFrame(b), b.tauMain, {
      transient: tr,
      regions: [{ key: 'n', u0: 0.5, u1: 1, major0: b.n.major0, minor0: b.n.minor0, minorField: 'p' }],
    })
    for (const step of [0.01, 0.05, 0.2]) {
      const clock = new Clock()
      clock.t = 1e-7
      const t0 = clock.t
      const ph0 = clock.phase
      const before = shownFrame(p, clock.t)
      for (let i = 0; i < 30; i++) clock.step(-1, step, 5e4, 1)
      for (let i = 0; i < 30; i++) clock.step(1, step, 5e4, 1)
      expect(clock.t).toBeCloseTo(t0, 15)
      expect(clock.phase).toBeCloseTo(ph0, 9)
      const after = shownFrame(p, clock.t)
      after.p.forEach((v, i) => expect(Math.abs(v - before.p[i])).toBeLessThanOrEqual(1e-9 * Math.abs(before.p[i])))
    }
  })

  it('in der Pause ändert sich zwischen zwei Bildern nichts', () => {
    const clock = new Clock()
    clock.setPaused(true)
    const t = clock.t
    const ph = clock.phase
    clock.advance(1 / 60, 5e4, 1, false)
    expect(clock.t).toBe(t)
    expect(clock.phase).toBe(ph)
  })
})

// --- Kein Teilchen kommt aus dem Nichts ------------------------------------------------------

function check(prev: Dot[], next: Dot[], maxStep: number) {
  const byId = new Map(prev.map((d) => [d.id, d]))
  const nextIds = new Set(next.map((d) => d.id))
  for (const d of next) {
    const p = byId.get(d.id)
    if (!p) {
      // neu: nur an einem Kontakt, als Paar, an einer Störstelle
      expect(['contact', 'pair', 'ion'], `${d.id} erscheint bei ${d.u.toFixed(3)}`).toContain(d.edge)
      continue
    }
    const dist = Math.hypot(d.u - p.u, (d.v - p.v) * 0.3)
    expect(dist, `${d.id} springt`).toBeLessThan(maxStep)
  }
  for (const p of prev) {
    if (nextIds.has(p.id)) continue
    // verschwunden: nur an einem Kontakt, durch Rekombination, als Paar, an einer Störstelle
    expect(['contact', 'rec', 'pair', 'ion'], `${p.id} verschwindet bei ${p.u.toFixed(3)}`).toContain(p.edge)
  }
}

describe('Kein Teilchen kommt aus dem Nichts', () => {
  const cases = [
    { name: 'Halbleiter', make: (U: number, light: number, T: number) => { const s = evaluateCrystal({ ...CRYSTAL_INITIAL, U: U * 10, light, T: 250 + T * 100 }, C); const f = crystalFrame(s); return crystalPlan(s, f) } },
    { name: 'pn-Übergang', make: (U: number, light: number, T: number) => { const s = evaluateJunction({ ...JUNCTION_INITIAL, U: U * 0.7, light, T: 280 + T * 40 }, C); const f = junctionFrame(s); return junctionPlan(s, f) } },
    { name: 'Bipolartransistor', make: (U: number, _l: number, T: number) => { const s = evaluateBipolar({ ...BIPOLAR_INITIAL, UBE: 0.5 + U * 0.2, T: 280 + T * 40 }, C); const f = bipolarFrame(s); return bipolarPlan(s, f) } },
    { name: 'MOSFET', make: (U: number, _l: number, T: number) => { const s = evaluateMosfet({ ...MOSFET_INITIAL, UGS: 0.5 + U, T: 280 + T * 40 }, C); const f = mosfetFrame(s); return mosfetPlan(s, f) } },
  ]
  for (const c of cases) {
    it(`${c.name}: 600 kleine Schritte, auch beim Verstellen von Spannung, Licht und Temperatur`, () => {
      let plan = c.make(0, 0, 0)
      let an = reanchor(null, plan, 0)
      const dt = 0.01
      let prev = layout(an, 0).dots
      for (let i = 1; i <= 600; i++) {
        const phase = i * dt
        if (i % 100 === 0) {
          // Verstellen: neue Zahlen und Geschwindigkeiten, die Anker halten den Stand
          const k = i / 600
          plan = c.make(k, k > 0.4 ? 0.5 : 0, k)
          an = reanchor(an, plan, phase)
        }
        const next = layout(an, phase).dots
        check(prev, next, 0.08)
        prev = next
      }
    })
  }
})
