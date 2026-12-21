import { describe, expect, it } from 'vitest'

import { DEFAULTS as C } from '@/lib/constants'
import { layout, reanchor, type Dot } from '@/lib/particles'
import { bipolarPlan, crystalPlan, junctionPlan, mosfetPlan } from '@/lib/plans'
import { Clock, makeProcess, shownFrame, shownScalar, transientStart } from '@/lib/process'
import { BIPOLAR_INITIAL, evaluateBipolar } from '@/lib/sims/bipolar'
import { CRYSTAL_INITIAL, evaluateCrystal } from '@/lib/sims/crystal'
import { JUNCTION_INITIAL, evaluateJunction } from '@/lib/sims/junction'
import { MOSFET_INITIAL, evaluateMosfet } from '@/lib/sims/mosfet'
import { crystalTransient, junctionTransient } from '@/lib/transient'
import { expectRel } from '@/lib/test-utils'
import { bipolarFrame, crystalFrame, junctionFrame, mosfetFrame } from '@/lib/view'

const a = evaluateJunction({ ...JUNCTION_INITIAL, U: 0.6 }, C)
const b = evaluateJunction({ ...JUNCTION_INITIAL, U: -5 }, C)

describe('processes and clock', () => {
  it('every process ends in the same state at any slow motion, in real time and with reduced motion', () => {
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

  it('n steps forward and n back give the same picture, even across the beginning', () => {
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

  it('nothing changes between two frames while paused', () => {
    const clock = new Clock()
    clock.setPaused(true)
    const t = clock.t
    const ph = clock.phase
    clock.advance(1 / 60, 5e4, 1, false)
    expect(clock.t).toBe(t)
    expect(clock.phase).toBe(ph)
  })
})

function check(prev: Dot[], next: Dot[], maxStep: number) {
  const byId = new Map(prev.map((d) => [d.id, d]))
  const nextIds = new Set(next.map((d) => d.id))
  for (const d of next) {
    const p = byId.get(d.id)
    if (!p) {
      expect(['contact', 'pair', 'ion'], `${d.id} appears at ${d.u.toFixed(3)}`).toContain(d.edge)
      continue
    }
    const dist = Math.hypot(d.u - p.u, (d.v - p.v) * 0.3)
    expect(dist, `${d.id} jumps`).toBeLessThan(maxStep)
  }
  for (const p of prev) {
    if (nextIds.has(p.id)) continue
    expect(['contact', 'rec', 'pair', 'ion'], `${p.id} disappears at ${p.u.toFixed(3)}`).toContain(p.edge)
  }
}

describe('no particle comes out of nowhere', () => {
  const cases = [
    { name: 'semiconductor', make: (U: number, light: number, T: number) => { const s = evaluateCrystal({ ...CRYSTAL_INITIAL, U: U * 10, light, T: 250 + T * 100 }, C); const f = crystalFrame(s); return crystalPlan(s, f) } },
    { name: 'pn junction', make: (U: number, light: number, T: number) => { const s = evaluateJunction({ ...JUNCTION_INITIAL, U: U * 0.7, light, T: 280 + T * 40 }, C); const f = junctionFrame(s); return junctionPlan(s, f) } },
    { name: 'bipolar transistor', make: (U: number, _l: number, T: number) => { const s = evaluateBipolar({ ...BIPOLAR_INITIAL, UBE: 0.5 + U * 0.2, T: 280 + T * 40 }, C); const f = bipolarFrame(s); return bipolarPlan(s, f) } },
    { name: 'MOSFET', make: (U: number, _l: number, T: number) => { const s = evaluateMosfet({ ...MOSFET_INITIAL, UGS: 0.5 + U, T: 280 + T * 40 }, C); const f = mosfetFrame(s); return mosfetPlan(s, f) } },
  ]
  for (const c of cases) {
    it(`${c.name}: 600 small steps, also while voltage, light and temperature change`, () => {
      let plan = c.make(0, 0, 0)
      let an = reanchor(null, plan, 0)
      const dt = 0.01
      let prev = layout(an, 0).dots
      for (let i = 1; i <= 600; i++) {
        const phase = i * dt
        if (i % 100 === 0) {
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

describe('a process replaces a running one', () => {
  const c = evaluateJunction({ ...JUNCTION_INITIAL, U: -4 }, C)
  const regionsOf = (s: typeof b) => [
    { key: 'n', u0: 0.5, u1: 1, zone: 2, major0: s.n.major0, minor0: s.n.minor0, minorField: 'p' as const, UT: s.mat.UT },
    { key: 'p', u0: 0.5, u1: 0, zone: 0, reversed: true, major0: s.p.major0, minor0: s.p.minor0, minorField: 'n' as const, UT: s.mat.UT },
  ]
  const tr1 = junctionTransient(a, b, C)
  const p1 = makeProcess(junctionFrame(a), junctionFrame(b), b.tauMain, { transient: tr1, regions: regionsOf(b) })
  for (const [name, t] of [
    ['in the storage phase', tr1.ts * 0.5],
    ['after 30 %', p1.duration * 0.3],
    ['fading into the final state', p1.duration * 0.95],
  ] as const) {
    it(`densities, current and bands do not jump (${name})`, () => {
      const start = transientStart(p1, t)!
      expect(start).toBeDefined()
      const now = shownFrame(p1, t)
      const tr2 = junctionTransient(b, c, C, start)
      const p2 = makeProcess(now, junctionFrame(c), c.tauMain, { transient: tr2, regions: regionsOf(c) })
      expectRel(tr2.j[0], shownScalar(p1, 'j', t), 1e-9)
      expect(tr2.uj![0]).toBeCloseTo(tr1.uj ? Number(tr1.uj[Math.round(t / (tr1.times[1] - tr1.times[0]))]) : 0, 1)
      const first = shownFrame(p2, 0)
      for (const field of ['n', 'p'] as const) {
        let worst = 0
        for (let i = 0; i < now.u.length; i++) worst = Math.max(worst, Math.abs(Math.log10(first[field][i] / now[field][i])))
        expect(worst).toBeLessThan(0.05)
      }
      for (let i = 0; i < now.u.length; i++) expect(Math.abs(first.WL[i] - now.WL[i])).toBeLessThan(1e-6)
    })
  }
  it('the semiconductor too: light off and on again while the excess decays', () => {
    const on = evaluateCrystal({ ...CRYSTAL_INITIAL, light: 0.5 }, C)
    const off = evaluateCrystal({ ...CRYSTAL_INITIAL, light: 0 }, C)
    const region = (s: typeof on) => [{ key: 'bar', u0: 0, u1: 1, major0: s.eq.n, minor0: s.eq.p, minorField: 'p' as const, UT: s.mat.UT }]
    const q1 = makeProcess(crystalFrame(on), crystalFrame(off), off.tau, { transient: crystalTransient(on, off, C), regions: region(off) })
    for (const t of [q1.duration * 0.2, q1.duration * 0.9]) {
      const now = shownFrame(q1, t)
      const q2 = makeProcess(now, crystalFrame(on), on.tau, { transient: crystalTransient(off, on, C, transientStart(q1, t)), regions: region(on) })
      const first = shownFrame(q2, 0)
      let worst = 0
      for (let i = 0; i < now.u.length; i++) worst = Math.max(worst, Math.abs(Math.log10(first.p[i] / now.p[i])))
      expect(worst).toBeLessThan(0.05)
    }
  })
  it('no start without a running process, then the steady state before it holds', () => {
    expect(transientStart(p1, p1.duration)).toBeUndefined()
    expect(transientStart(makeProcess(junctionFrame(a), junctionFrame(b), b.tauMain), 0)).toBeUndefined()
  })
})

describe('densities of a stored process', () => {
  it('fade into the final state, or the rest of the decay would jump by decades on the log scale at the end', () => {
    const on = evaluateCrystal({ ...CRYSTAL_INITIAL, light: 0.5 }, C)
    const off = evaluateCrystal(CRYSTAL_INITIAL, C)
    const bar = [{ key: 'bar', u0: 0, u1: 1, major0: off.eq.n, minor0: off.eq.p, minorField: 'p' as const }]
    const decay = makeProcess(crystalFrame(on), crystalFrame(off), off.tau, { transient: crystalTransient(on, off, C), regions: bar })
    const last = shownFrame(decay, decay.duration * (1 - 1e-6))
    last.p.forEach((v, i) => expect(Math.abs(Math.log10(v / decay.to.p[i]))).toBeLessThan(0.01))
  })
})

describe('semiconductor at the intrinsic threshold', () => {
  it('minorities glide to their new places, also when dragged back and forth across the threshold', () => {
    const make = (T: number) => {
      const s = evaluateCrystal({ ...CRYSTAL_INITIAL, ND: 1e14, T }, C)
      return crystalPlan(s, crystalFrame(s))
    }
    let an = reanchor(null, make(440), 0)
    let prev = layout(an, 0).dots
    const temps = [441, 442, 443, 444, 445, 446, 447, 446, 445, 444, 443, 442]
    for (let i = 1; i <= 400; i++) {
      const phase = i * 0.01
      if (i % 20 === 0 && temps.length) an = reanchor(an, make(temps.shift()!), phase)
      const next = layout(an, phase).dots
      check(prev, next, 0.08)
      prev = next
    }
  })
})
