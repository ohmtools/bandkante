import { describe, expect, it } from 'vitest'

import { DEFAULTS as C, withChanges } from '@/lib/constants'
import type { Palette } from '@/lib/draw/common'
import { lerpFrame } from '@/lib/frame'
import { drawThought, THOUGHT_DURATION } from '@/lib/draw/device'
import { FLASH, home, layout, mostDots, reanchor, type Dot } from '@/lib/particles'
import { bipolarPlan, crystalPlan, injection, junctionPlan, mosfetPlan } from '@/lib/plans'
import { Clock, makeProcess, nextStart, shownFrame, shownScalar, showsTransient, storesCharge, transientStart } from '@/lib/process'
import { BIPOLAR_INITIAL, evaluateBipolar } from '@/lib/sims/bipolar'
import { CRYSTAL_INITIAL, evaluateCrystal } from '@/lib/sims/crystal'
import { JUNCTION_INITIAL, evaluateJunction } from '@/lib/sims/junction'
import { MOSFET_INITIAL, evaluateMosfet } from '@/lib/sims/mosfet'
import { crystalTransient, junctionTransient } from '@/lib/transient'
import { expectRel } from '@/lib/test-utils'
import { computeStored } from '@/lib/stored'
import { bipolarFrame, crystalFrame, junctionFrame, JUNCTION_AT, mosfetFrame, WELL } from '@/lib/view'
import { m } from '@/i18n'
import { bipolarUI } from '@/sims/bipolar'
import { crystalUI } from '@/sims/crystal'
import { junctionUI } from '@/sims/junction'
import { mosfetUI } from '@/sims/mosfet'
import type { Params, SimUI } from '@/sims/types'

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

  it('with reduced motion the first step back takes effect at once, and playing on jumps to the end', () => {
    const p = makeProcess(junctionFrame(a), junctionFrame(b), b.tauMain)
    const clock = new Clock()
    clock.finish(p.duration)
    // after a while the clock still stands at the end
    for (let i = 0; i < 300; i++) clock.advance(1 / 60, 5e4, 1, true, p.duration)
    expect(clock.t).toBe(p.duration)
    clock.step(-1, 0.05, 5e4, 1, true)
    expect(clock.t).toBeLessThan(p.duration)
    expect(clock.phase).toBe(0)
    clock.setPaused(false)
    clock.advance(1 / 60, 5e4, 1, true, p.duration)
    expect(shownFrame(p, clock.t)).toBe(p.to)
  })

  it('the current over time stays a little after its end, with reduced motion only while one steps through it', () => {
    const p = makeProcess(junctionFrame(a), junctionFrame(b), b.tauMain, { transient: junctionTransient(a, b, C) })
    const shown = (at: number, reduce: boolean) => showsTransient(p, at * p.duration, reduce)
    expect([shown(0.5, false), shown(1.2, false), shown(2, false)]).toEqual([true, true, false])
    expect([shown(0.5, true), shown(1, true)]).toEqual([true, false])
    expect(showsTransient(makeProcess(junctionFrame(a), junctionFrame(b), b.tauMain), 0, false)).toBe(false)
  })

  it('charge is given back only while a junction switched off has some', () => {
    const switching = (from: typeof a, to: typeof a) => makeProcess(junctionFrame(from), junctionFrame(to), to.tauMain, { transient: junctionTransient(from, to, C) })
    const off = switching(a, b)
    expect([storesCharge(off, 0), storesCharge(off, off.duration)]).toEqual([true, false])
    expect(storesCharge(switching(b, a), 0)).toBe(false)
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
  for (const d of next) expect(d.u >= 0 && d.u <= 1, `${d.id} outside the device at ${d.u.toFixed(3)}`).toBe(true)
  for (const p of prev) {
    if (nextIds.has(p.id)) continue
    expect(['contact', 'rec', 'pair', 'ion'], `${p.id} disappears at ${p.u.toFixed(3)}`).toContain(p.edge)
  }
}

describe('no particle comes out of nowhere', () => {
  const cases = [
    { name: 'semiconductor', make: (U: number, light: number, T: number) => { const s = evaluateCrystal({ ...CRYSTAL_INITIAL, U: U * 10, light, T: 250 + T * 100 }, C); const f = crystalFrame(s); return crystalPlan(s, f) } },
    { name: 'semiconductor, lamp at the edge', make: (U: number, light: number, T: number) => { const s = evaluateCrystal({ ...CRYSTAL_INITIAL, U: -U * 10, light: 0.5 + light, lamp: T > 0.5 ? 1 : 0, T: 300 }, C); const f = crystalFrame(s); return crystalPlan(s, f) } },
    { name: 'pn junction', make: (U: number, light: number, T: number) => { const s = evaluateJunction({ ...JUNCTION_INITIAL, U: U * 0.7, light, T: 280 + T * 40 }, C); const f = junctionFrame(s); return junctionPlan(s, f) } },
    { name: 'bipolar transistor', make: (U: number, _l: number, T: number) => { const s = evaluateBipolar({ ...BIPOLAR_INITIAL, UBE: 0.5 + U * 0.2, T: 280 + T * 40 }, C); const f = bipolarFrame(s); return bipolarPlan(s, f) } },
    { name: 'bipolar transistor, from forward active to saturation and inverse', make: (U: number) => { const s = evaluateBipolar({ ...BIPOLAR_INITIAL, UBE: U > 0.6 ? 0 : 0.65, UCE: U > 0.6 ? -0.65 : U > 0.3 ? 0.1 : 5 }, C); const f = bipolarFrame(s); return bipolarPlan(s, f) } },
    { name: 'MOSFET, hot with reverse current at the drain, then in forward bias', make: (U: number) => { const s = evaluateMosfet({ ...MOSFET_INITIAL, NA: 1e15, T: 450, UDS: U > 0.6 ? -0.5 : 5 * (1 - U) }, C); const f = mosfetFrame(s); return mosfetPlan(s, f) } },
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

describe('the flash of a recombination', () => {
  const crystal = (o: object) => { const s = evaluateCrystal({ ...CRYSTAL_INITIAL, ...o }, C); return crystalPlan(s, crystalFrame(s)) }
  const junction = (o: object) => { const s = evaluateJunction({ ...JUNCTION_INITIAL, ...o }, C); return junctionPlan(s, junctionFrame(s)) }
  const bipolar = () => { const s = evaluateBipolar(BIPOLAR_INITIAL, C); return bipolarPlan(s, bipolarFrame(s)) }
  const mosfet = (o: object) => { const s = evaluateMosfet({ ...MOSFET_INITIAL, ...o }, C); return mosfetPlan(s, mosfetFrame(s)) }
  const cases = [
    { name: 'intrinsic semiconductor', plans: [crystal({ ND: 0, NA: 0, T: 400 })] },
    { name: 'semiconductor with light and voltage', plans: [crystal({ light: 0.5, U: 5 })] },
    { name: 'intrinsic semiconductor cooling down in several steps', plans: [700, 640, 560, 480, 400].map((T) => crystal({ ND: 0, NA: 0, T })) },
    { name: 'doped semiconductor cooling down in the intrinsic range', plans: [800, 700, 600].map((T) => crystal({ ND: 1e14, T })), apart: 0.5 },
    { name: 'pn junction in forward bias', plans: [junction({ U: 0.6 })] },
    { name: 'bipolar transistor', plans: [bipolar()] },
    { name: 'MOSFET with the drain in forward bias', plans: [mosfet({ T: 400, UGS: -1, UDS: -0.55 })] },
  ]
  // `apart`: doped, n and p fall at different rates, so one partner is there up to that many seconds before the other
  for (const { name, plans, apart = 0 } of cases) {
    it(`${name}: begins where and when both partners meet, and they are gone from then on`, () => {
      const dt = 0.01
      let an = reanchor(null, plans[0], 0)
      let prev = layout(an, 0)
      let begun = 0
      let gone: (Dot & { at: number })[] = []
      for (let i = 1; i <= 2000; i++) {
        const next = i % 50 === 0 && i / 50 < plans.length ? plans[i / 50] : null
        if (next) an = reanchor(an, next, i * dt)
        const now = layout(an, i * dt)
        const ids = new Set(now.dots.map((d) => d.id))
        gone = [...gone.filter((d) => i - d.at <= apart / dt), ...prev.dots.filter((d) => !ids.has(d.id)).map((d) => ({ ...d, at: i }))]
        for (const f of now.flashes) {
          if (f.kind !== 'rec' || prev.flashes.some((q) => q.kind === 'rec' && q.u === f.u && q.v === f.v)) continue
          begun++
          expect(f.age).toBeLessThanOrEqual(dt / FLASH + 1e-9)
          const here = gone.filter((d) => Math.hypot(d.u - f.u, (d.v - f.v) * 0.3) < 0.02)
          for (const kind of ['e', 'h']) expect(here.some((d) => d.kind === kind), `${kind} at ${f.u.toFixed(3)}, ${(i * dt).toFixed(2)} s`).toBe(true)
          expect(here.some((d) => d.at === i), `the last partner at ${f.u.toFixed(3)}, ${(i * dt).toFixed(2)} s`).toBe(true)
        }
        for (const d of gone) if (d.at === i && d.edge === 'rec') expect(now.flashes.some((f) => f.kind === 'rec' && Math.hypot(d.u - f.u, (d.v - f.v) * 0.3) < 0.02), `${d.id} goes without a flash`).toBe(true)
        for (const q of prev.flashes) if (q.kind === 'rec' && q.age < 0.8) expect(now.flashes.some((f) => f.kind === 'rec' && f.u === q.u && f.v === q.v), `cut off at ${(i * dt).toFixed(2)} s`).toBe(true)
        prev = now
      }
      expect(begun).toBeGreaterThan(0)
    })
  }
  it('lasts as long as every other one, of generation too, in all simulations', () => {
    const dt = 0.01
    for (const { name, plans } of cases) {
      let an = reanchor(null, plans[0], 0)
      const last = new Map<string, number>()
      for (let i = 1; i <= 1500; i++) {
        if (i % 50 === 0 && i / 50 < plans.length) an = reanchor(an, plans[i / 50], i * dt)
        for (const f of layout(an, i * dt).flashes) {
          const key = `${f.kind} ${f.u} ${f.v}`
          const before = last.get(key)
          if (before !== undefined && f.age > before) expect(f.age - before, `${name}, ${key}`).toBeCloseTo(dt / FLASH, 6)
          last.set(key, f.age)
        }
      }
      expect(last.size, name).toBeGreaterThan(0)
    }
  })
  it('stands in the base of the transistor too, wherever a carrier on its way through it recombines', () => {
    const s = evaluateBipolar(BIPOLAR_INITIAL, C)
    const f = bipolarFrame(s)
    const run = bipolarPlan(s, f).streams.filter((q) => q.id === 'run')
    const an = reanchor(null, { pops: [], streams: run }, 0, true)
    const flashes = Array.from({ length: 2000 }, (_, i) => layout(an, i * 0.02).flashes).flat()
    expect(flashes.length).toBeGreaterThan(0)
    for (const q of flashes) {
      expect(q.kind).toBe('rec')
      expect(q.u).toBeGreaterThanOrEqual(f.zones[2].u0)
      expect(q.u).toBeLessThanOrEqual(f.zones[2].u1)
    }
  })
  it('follows the meeting of electrons and holes in the thought experiment too', () => {
    const [W, H] = [900, 240]
    const arcs = (t: number) => {
      const out: { x: number; y: number; color: string }[] = []
      const ctx = new Proxy({} as Record<string, unknown>, {
        get: (o, k: string) => k in o ? o[k] : (...args: number[]) => void (k === 'arc' && out.push({ x: args[0], y: args[1], color: '' }), (k === 'fill' || k === 'stroke') && out.length && (out[out.length - 1].color ||= String(o[k === 'fill' ? 'fillStyle' : 'strokeStyle']))),
      }) as unknown as CanvasRenderingContext2D
      const pal = { ...Object.fromEntries(['el', 'ho', 'elFill', 'hoFill', 'ring', 'bg', 'warn'].map((k) => [k, k])), fermi: '#0000ff' } as unknown as Palette
      drawThought(ctx, pal, W, H, t, JUNCTION_AT, junctionFrame(a).zones[1])
      return out
    }
    const flashColor = (c: string) => !['el', 'ho', 'ring'].includes(c)
    const meet = 0.45 + 0.45 / 1.4
    const before = arcs(meet - 1e-4)
    const after = arcs(meet + 1e-4)
    expect(before.some((q) => flashColor(q.color))).toBe(false)
    const flashes = after.filter((q) => flashColor(q.color))
    expect(flashes.length).toBeGreaterThan(0)
    for (const q of flashes)
      for (const kind of ['el', 'ho']) {
        const here = new Set(before.filter((d) => d.color === kind && Math.hypot(d.x - q.x, d.y - q.y) < 1).map((d) => `${d.x} ${d.y}`))
        expect(here.size, `one ${kind} runs there`).toBe(1)
      }
    expect(after.filter((q) => q.color === 'el').length).toBeLessThan(before.filter((q) => q.color === 'el').length)
    expect(arcs(meet + FLASH / THOUGHT_DURATION + 1e-4).some((q) => flashColor(q.color))).toBe(false)
  })
  it('a pair that comes flashes as generation, one that leaves never does', () => {
    const [cold, hot] = [crystal({ ND: 0, NA: 0, T: 400 }), crystal({ ND: 0, NA: 0, T: 700 })]
    const kinds = (from: typeof cold, to: typeof cold) => {
      const pops = (p: typeof cold) => ({ ...p, streams: [] })
      const an = reanchor(reanchor(null, pops(from), 0), pops(to), 5)
      return new Set(Array.from({ length: 300 }, (_, i) => layout(an, 5 + i * 0.01).flashes.map((f) => f.kind)).flat())
    }
    expect([...kinds(cold, hot)]).toEqual(['gen'])
    expect([...kinds(hot, cold)]).toEqual(['rec'])
  })
})

describe('a process replaces a running one', () => {
  const c = evaluateJunction({ ...JUNCTION_INITIAL, U: -4 }, C)
  const regionsOf = (s: typeof b) => [
    { key: 'n', u0: 0.5, u1: 1, zone: 2, major0: s.n.major0, minor0: s.n.minor0, minorField: 'p' as const },
    { key: 'p', u0: 0.5, u1: 0, zone: 0, reversed: true, major0: s.p.major0, minor0: s.p.minor0, minorField: 'n' as const },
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
    const region = (s: typeof on) => [{ key: 'bar', u0: 0, u1: 1, major0: s.eq.n, minor0: s.eq.p, minorField: 'p' as const }]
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

describe('a process starts from the picture shown, even if the equilibrium changes', () => {
  // as in sim-root: the parameters before, the last change (at the share `at` of its duration, or over), the new one
  const run = (ui: SimUI<unknown>, before: Params, change: Params | null, next: Params, at = 0.06) => {
    const evalAt = (p: Params) => ui.evaluate({ ...ui.initial, ...p }, C)
    const from = evalAt(before)
    const mid = change ? evalAt({ ...before, ...change }) : from
    const to = evalAt({ ...before, ...change, ...next })
    const stored = ui.stored!
    const params = (s: unknown) => (s as { params: Params }).params
    const tr1 = change && stored.needed(from, mid) ? computeStored({ sim: ui.sim, from: params(from), to: params(mid), constants: C }) : null
    const tau = Math.max(ui.tauMain(from), ui.tauMain(mid))
    const p1 = change ? makeProcess(ui.frame(from), ui.frame(mid), tau, tr1 ? { transient: tr1, regions: stored.regions(mid) } : {}) : makeProcess(ui.frame(from), ui.frame(from), 0)
    const t = change ? at * p1.duration : 0
    const regions = stored.regions(to)
    expect(stored.needed(mid, to)).toBe(true)
    const start = nextStart(p1, t, stored.regions(mid), regions)
    const tr = computeStored({ sim: ui.sim, from: params(mid), to: params(to), constants: C, start })!
    const now = shownFrame(p1, t)
    const p2 = makeProcess(now, ui.frame(to), ui.tauMain(to), { transient: tr, regions })
    return { p1, t, now, start, tr, p2, regions }
  }
  const cases: [string, SimUI<unknown>, Params, Params | null, Params][] = [
    ['pn: T still gliding, then U', junctionUI as SimUI<unknown>, { U: 0.5 }, { T: 400 }, { U: 0.6 }],
    ['pn: U still running, then T and U together', junctionUI as SimUI<unknown>, { U: 0.5 }, { U: 0.6 }, { U: 0.3, T: 400 }],
    ['pn: T and U together, colder', junctionUI as SimUI<unknown>, { U: -5, T: 450 }, null, { U: 0, T: 300 }],
    ['pn: T and U together, warmer', junctionUI as SimUI<unknown>, { U: -5 }, null, { U: 0, T: 450 }],
    ['semiconductor: T still gliding, then light off', crystalUI as SimUI<unknown>, { light: 0.5 }, { T: 500 }, { light: 0 }],
    ['semiconductor: T and light together', crystalUI as SimUI<unknown>, { light: 0.5 }, null, { light: 0, T: 500 }],
    ['semiconductor: out of freeze-out, light on', crystalUI as SimUI<unknown>, { T: 50 }, null, { light: 0.5, T: 300 }],
  ]
  for (const [name, ui, before, change, next] of cases)
    it(name, () => {
      const { p1, t, now, start, p2, regions } = run(ui, before, change, next)
      expect(start).toBeDefined()
      expectRel(shownScalar(p2, 'j', 0) || 1e-300, shownScalar(p1, 'j', t) || 1e-300, 1e-9)
      const first = shownFrame(p2, 0)
      const edges = regions.flatMap((r) => (r.zone !== undefined ? [now.zones[r.zone].u0, now.zones[r.zone].u1] : [])).filter((u) => u > 0 && u < 1)
      for (let i = 0; i < now.u.length; i++) {
        // the one grid point next to the edge of the depletion zone lies half inside it
        if (edges.some((u) => Math.abs(u - now.u[i]) < 1 / (now.u.length - 1))) continue
        for (const f of ['n', 'p'] as const) expect(Math.abs(Math.log10(first[f][i] / now[f][i])), `${f} at ${now.u[i]}`).toBeLessThan(0.2)
        for (const f of ['WL', 'WFn', 'WFp'] as const) expect(Math.abs(first[f][i] - now[f][i]), `${f} at ${now.u[i]}`).toBeLessThan(0.02)
      }
      // this process too is a pure function of time: n steps forward and back give the same picture
      const clock = new Clock()
      clock.t = p2.duration * 0.2
      const here = shownFrame(p2, clock.t)
      for (const dir of [1, -1] as const) for (let i = 0; i < 25; i++) clock.step(dir, 0.05, 0.05 / (p2.duration * 0.07), 1)
      const back = shownFrame(p2, clock.t)
      for (let i = 0; i < here.u.length; i++) expectRel(back.p[i], here.p[i], 1e-6)
    })
  it('at the same temperature the exact start is kept', () => {
    expect(run(junctionUI as SimUI<unknown>, { U: 0.5 }, null, { U: 0.6 }).start).toBeUndefined()
    const r = run(junctionUI as SimUI<unknown>, { U: 0.5 }, { U: -5 }, { U: -4 }, 0.3)
    expect(r.start).toEqual(transientStart(r.p1, r.t))
  })
  it('a waiting job keeps its start until the temperature changes', () => {
    const at = (p: Params) => junctionUI.evaluate({ ...junctionUI.initial, ...p }, C)
    const regions = (p: Params) => junctionUI.stored!.regions(at(p))
    const still = makeProcess(junctionUI.frame(at({ U: 0.5 })), junctionUI.frame(at({ U: 0.5 })), 0)
    const start = { snaps: {}, j: 1 }
    expect(nextStart(still, 0, regions({ U: 0.6 }), regions({ U: 0.7 }), { start })).toBe(start)
    const other = nextStart(still, 0, regions({ U: 0.6 }), regions({ U: 0.7, T: 400 }), { start })
    expect(other).not.toBe(start)
    expect(other!.uj).toBeCloseTo(at({ U: 0.5 }).Uj, 9)
  })
  it.each([
    [crystalUI, { U: 2, light: 0.5 }, { light: 0 }, { muMaxN_Si: 1120 }],
    [crystalUI, { U: 2, light: 0.5 }, { light: 0 }, { muMaxP_Si: 384 }],
    [junctionUI, { U: 0.5 }, { U: 0.6 }, { muMaxP_Si: 384 }],
  ] as [SimUI<unknown>, Params, Params, Record<string, number>][])('also when the constants change with it, as by a shadow (%#)', (ui, before, change, changes) => {
    const c = withChanges(changes)
    const from = { ...ui.initial, ...before }
    const to = { ...from, ...change }
    const shown = ui.frame(ui.evaluate(from, C))
    const still = makeProcess(shown, shown, 0)
    const regions = ui.stored!.regions(ui.evaluate(to, c))
    for (const waiting of [undefined, { start: undefined }]) {
      const start = nextStart(still, 0, ui.stored!.regions(ui.evaluate(from, C)), regions, waiting, false)
      const tr = computeStored({ sim: ui.sim, from, to, constants: c, start })!
      const p = makeProcess(shown, ui.frame(ui.evaluate(to, c)), 1e-9, { transient: tr, regions })
      expectRel(shownScalar(p, 'j', 0), shown.scalars.j, 1e-9)
      const mid = Math.round(0.4 * shown.u.length)
      expectRel(shownFrame(p, 0).p[mid], shown.p[mid], 0.05)
    }
  })
  it('no storage phase when coming out of reverse bias, even if it gets colder', () => {
    expect(run(junctionUI as SimUI<unknown>, { U: -5, T: 450 }, null, { U: -1, T: 300 }).tr.ts).toBeNaN()
  })
})

describe('lens and readhead follow the picture shown', () => {
  it('MOSFET: cross-section and pinch-off glide with the clock, moving the cut takes effect at once', () => {
    const on = evaluateMosfet(MOSFET_INITIAL, C)
    const off = evaluateMosfet({ ...MOSFET_INITIAL, UGS: 0.1 }, C)
    const p = makeProcess(mosfetFrame(on), mosfetFrame(off), on.tauMain)
    const psi = (s: typeof on, t: number) => mosfetUI.readout(s, shownFrame(p, t), 0.5, 'cross')[0].v
    expect(psi(off, 0)).toBeCloseTo(on.cross!.psis, 9)
    expect(psi(off, p.duration)).toBe(off.cross!.psis)
    const mid = psi(off, on.tauMain * 0.5)
    expect(mid).toBeLessThan(on.cross!.psis)
    expect(mid).toBeGreaterThan(off.cross!.psis)
    expect(shownScalar(p, 'Eox', 0)).toBeCloseTo(on.Eox, 6)
    // the cut only chooses where to read
    const moved = evaluateMosfet({ ...MOSFET_INITIAL, UGS: 0.1, cut: 0.9 }, C)
    expect(psi(moved, 0)).toBeCloseTo(evaluateMosfet({ ...MOSFET_INITIAL, cut: 0.9 }, C).cross!.psis, 9)
  })
  it('bipolar: the frame carries the currents of the lens', () => {
    for (const o of [{}, { UBE: 0, UCE: -0.65 }, { type: 'pnp' as const }]) {
      const s = evaluateBipolar({ ...BIPOLAR_INITIAL, ...o }, C)
      const { scalars } = bipolarFrame(s)
      for (const k of ['nE', 'nC', 'pE', 'pC', 'rek', 'genBC', 'E', 'C'] as const) expect(scalars[k]).toBe(s.j[k])
      expect([scalars.UjBE, scalars.UjBC]).toEqual([s.UjBE, s.UjBC])
    }
  })
  it('MOSFET: I_S = I_D + I_B, even with the substrate diodes conducting', () => {
    for (const o of [{}, { UBS: 0.5, T: 400 }, { UGS: -1, UDS: -0.55, T: 400 }, { UDS: -0.5, type: 'pfet' as const }]) {
      const { ID, IB, IS } = mosfetFrame(evaluateMosfet({ ...MOSFET_INITIAL, ...o }, C)).scalars
      expectRel(ID + IB, IS, 1e-6)
    }
  })
})

describe('particles show the model', () => {
  const slots = Array.from({ length: 200 }, (_, i) => i)
  const mean = (a: number[]) => a.reduce((x, y) => x + y, 0) / a.length
  it('semiconductor: pairs recombine on the side to which the excess drifts', () => {
    for (const [o, U] of [[{ ND: 1e16, NA: 0 }, 5], [{ ND: 1e16, NA: 0 }, -5], [{ ND: 0, NA: 1e16 }, 5], [{ ND: 0, NA: 1e16 }, -5]] as const) {
      const s = evaluateCrystal({ ...CRYSTAL_INITIAL, ...o, U, light: 0.5 }, C)
      const x = Array.from(s.grid!)
      const ex = Array.from(s.excess!)
      let sum = 0
      let mom = 0
      for (let i = 1; i < x.length; i++) {
        const w = 0.5 * (ex[i] + ex[i - 1]) * (x[i] - x[i - 1])
        sum += w
        mom += w * 0.5 * (x[i] + x[i - 1])
      }
      const centre = mom / sum / s.params.length
      const legs = crystalPlan(s, crystalFrame(s)).streams.find((q) => q.id === 'light')!.legs
      const at = mean(slots.map((k) => legs(k)[0].path[2].u))
      expect(Math.sign(at - 0.5), JSON.stringify([o, U])).toBe(Math.sign(centre - 0.5))
      // electrons run to the positive terminal (left for U > 0)
      expect(Math.sign(mean(slots.map((k) => legs(k)[0].path[1].u - legs(k)[1].path[1].u)))).toBe(-Math.sign(U))
    }
  })
  it('Schottky: no holes in the metal', () => {
    for (const o of [{ U: 0.3 }, { U: 0.6 }, { U: -5 }, { U: -1, light: 0.5 }]) {
      const s = evaluateJunction({ ...JUNCTION_INITIAL, metal: true, ...o }, C)
      const an = reanchor(null, junctionPlan(s, junctionFrame(s)), 0, true)
      for (let i = 0; i < 300; i++) for (const d of layout(an, i * 0.05).dots) if (d.kind === 'h') expect(d.u, `${d.id} ${JSON.stringify(o)}`).toBeGreaterThan(JUNCTION_AT - 0.02)
    }
  })
  it('bipolar: in inverse mode the collector injects, and ④ appears only at a junction in reverse bias', () => {
    const plan = (o: object) => {
      const s = evaluateBipolar({ ...BIPOLAR_INITIAL, ...o }, C)
      const f = bipolarFrame(s)
      const pl = bipolarPlan(s, f)
      return { s, f, get: (id: string) => pl.streams.find((q) => q.id === id) }
    }
    for (const type of ['npn', 'pnp']) {
      const inv = plan({ type, UBE: 0, UCE: -0.7 })
      for (const k of slots) for (const leg of inv.get('two')!.legs(k)) expect(leg.path.at(-1)!.u).toBeGreaterThan(inv.f.zones[4].u0)
      expect(inv.get('four')).toBeUndefined()
      expect(plan({ type, UCE: 0.1 }).get('four')).toBeUndefined()
      const normal = plan({ type })
      for (const leg of normal.get('two')!.legs(1)) expect(leg.path.at(-1)!.u).toBeLessThan(normal.f.zones[0].u1)
      expect(normal.get('four')).toBeDefined()
      // inverse with the emitter in reverse bias: ④ at the BE depletion zone
      const deep = plan({ type, UBE: -0.1, UCE: -0.75 })
      const z = deep.f.zones[1]
      expect(deep.get('four')!.legs(1)[0].path[0].u).toBeCloseTo((z.u0 + z.u1) / 2, 9)
    }
    // long base, short lifetime: almost everything recombines (nC/nE would be 73 here)
    const long = plan({ WB: 20e-4, tau0: 10e-9, UBE: -0.1, UCE: -0.75 })
    expect(injection(long.s).alpha).toBeLessThan(0.05)
    expect(mean(slots.map((k) => (long.get('run')!.legs(k).length === 2 ? 1 : 0)))).toBeGreaterThan(0.9)
    expect(bipolarUI.lensHint(long.s, 'densities')).toBe(m.rlzStretched)
    expect(bipolarUI.lensHint(plan({}).s, 'densities')).toBe(m.sideExaggerated)
  })
  it('MOSFET: the reverse current at the drain is generation, in forward bias recombination', () => {
    for (const type of ['nfet', 'pfet'] as const) {
      const s = evaluateMosfet({ ...MOSFET_INITIAL, type, T: 450, NA: 1e15, UDS: 5 }, C)
      const { streams } = mosfetPlan(s, mosfetFrame(s))
      expect(streams.find((q) => q.id === 'diode')).toBeUndefined()
      const gen = streams.find((q) => q.id === 'diodeGen')!
      expect(gen.genAt).toBe(true)
      const [car, sub] = gen.legs(3)
      expect(car.path[0]).toEqual(sub.path[0])
      expect([car.kind, sub.kind]).toEqual(type === 'nfet' ? ['e', 'h'] : ['h', 'e'])
      // the carrier of the well goes into the drain, the other one to the substrate contact
      expect(car.path.at(-1)!.u).toBeGreaterThan(1 - WELL)
      expect(sub.path.at(-1)!.v).toBe(1)
      const fwd = evaluateMosfet({ ...MOSFET_INITIAL, type, T: 400, UGS: -1, UDS: -0.55 }, C)
      const ids = mosfetPlan(fwd, mosfetFrame(fwd)).streams.map((q) => q.id)
      expect(ids).toContain('diode')
      expect(ids).not.toContain('diodeGen')
    }
  })
  it('resting particles are spread evenly, without a gap that looks like a depletion zone', () => {
    let sum = 0
    let count = 0
    for (let seed = 1; seed <= 300; seed++)
      for (const n of [6, 9, 12, 16]) {
        const u = Array.from({ length: n }, (_, k) => home(seed * 7919, k).a).sort((x, y) => x - y)
        const gaps = u.map((x, i) => (i ? x - u[i - 1] : x)).concat(1 - u[n - 1])
        sum += Math.max(...gaps) * n
        count++
      }
    // largest gap in units of the mean spacing: pure chance would give about 2.5 to 3
    expect(sum / count).toBeLessThan(2)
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
  it('no particle visibly vanishes or appears in the middle of the bar, even when compensation changes the type', () => {
    const make = (NA: number) => {
      const s = evaluateCrystal({ ...CRYSTAL_INITIAL, ND: 1e16, NA }, C)
      return crystalPlan(s, crystalFrame(s))
    }
    for (const [from, to] of [[9.9e15, 1.02e16], [1.02e16, 9.9e15], [5e15, 2e16]]) {
      let an = reanchor(null, make(from), 0)
      let prev = layout(an, 0).dots
      an = reanchor(an, make(to), 0)
      for (let i = 1; i <= 300; i++) {
        const next = layout(an, i * 0.01).dots
        const seen = (list: Dot[], d: Dot) => list.some((q) => q.id === d.id)
        // the populations only: currents have their own rules (above)
        const jumps = [...prev.filter((d) => !seen(next, d)), ...next.filter((d) => !seen(prev, d))].filter((d) => /^[eh]:/.test(d.id) && d.u > 0.04 && d.u < 0.96)
        for (const d of jumps) expect(d.alpha, `${d.id} at ${d.u.toFixed(2)}, ${(i / 100).toFixed(2)} s`).toBeLessThan(0.3)
        for (const d of next) {
          const p = prev.find((q) => q.id === d.id)
          if (p) expect(Math.abs(d.alpha - p.alpha), `${d.id} ${(i / 100).toFixed(2)} s`).toBeLessThan(0.35)
        }
        prev = next
      }
    }
  })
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

// as in sim-root; `cut`: the share of the first process at which the second replaces it
const chain = (ui: SimUI<unknown>, before: Params, changes: Params[], cut = 1) => {
  const evalAt = (p: Params) => ui.evaluate({ ...ui.initial, ...p }, C)
  let prm = before
  let state = evalAt(prm)
  let p = makeProcess(ui.frame(state), ui.frame(state), 0)
  for (const change of changes) {
    const t = cut * p.duration
    const next = { ...prm, ...change }
    const to = evalAt(next)
    const params = (s: unknown) => (s as { params: Params }).params
    const regions = ui.stored!.regions(to)
    const tr = ui.stored!.needed(state, to) ? computeStored({ sim: ui.sim, from: params(state), to: params(to), constants: C, start: nextStart(p, t, ui.stored!.regions(state), regions) }) : null
    p = makeProcess(shownFrame(p, t), ui.frame(to), Math.max(ui.tauMain(state), ui.tauMain(to)), tr ? { transient: tr, regions } : {})
    prm = next
    state = to
  }
  return p
}

describe('quasi-Fermi levels during a process', () => {
  const pn = junctionUI as SimUI<unknown>
  const bar = crystalUI as SimUI<unknown>
  const cases: [string, SimUI<unknown>, Params, Params[], number?][] = [
    ['pn: hot and lightly doped, further into reverse bias', pn, { material: 'Ge', T: 450, U: -1 }, [{ U: -2 }]],
    ['pn: hot, into reverse bias', pn, { material: 'Ge', T: 450, U: 0 }, [{ U: -1 }]],
    ['pn: warmer and into reverse bias', pn, { material: 'Ge', U: 0 }, [{ T: 400, U: -0.5 }]],
    ['pn: still getting warmer, then U', pn, { material: 'Ge', U: -1 }, [{ T: 450 }, { U: -1.1 }], 0.3],
    ['semiconductor: up into the intrinsic range, light on', bar, {}, [{ T: 800, light: 0.8 }]],
    ['semiconductor: lightly doped, light on', bar, { ND: 1e14 }, [{ T: 600, light: 0.8 }]],
    ['semiconductor: down into freeze-out, light off', bar, { ND: 1e14, T: 650, tau0: 1e-8, light: 0.3 }, [{ T: 50, light: 0 }]],
    ['semiconductor: undoped, warmer and more light', bar, { material: 'GaAs', ND: 0, T: 400, light: 0.3 }, [{ T: 800, light: 1 }]],
    ['semiconductor: undoped and hot, light on', bar, { ND: 0, T: 700 }, [{ light: 0.3 }]],
    ['semiconductor: GaN out of freeze-out, light on', bar, { material: 'GaN', ND: 1e14, T: 50, hnu: 3.6 }, [{ T: 650, light: 1 }]],
  ]
  for (const [name, ui, before, changes, cut] of cases)
    it(`stay between the two states (${name})`, () => {
      const p = chain(ui, before, changes, cut)
      expect(p.transient).not.toBeNull()
      for (const f of ['WFn', 'WFp'] as const) {
        const lo = Math.min(...p.from[f], ...p.to[f])
        const hi = Math.max(...p.from[f], ...p.to[f])
        for (const k of [0, 0.001, 0.01, 0.05, 0.15, 0.3, 0.5, 0.7, 0.9, 0.97]) {
          const shown = shownFrame(p, k * p.duration)[f]
          expect(Math.min(...shown), `${f} at ${k}`).toBeGreaterThan(lo - 0.5)
          expect(Math.max(...shown), `${f} at ${k}`).toBeLessThan(hi + 0.5)
        }
      }
    })
})

describe('temperature or lifetime change together with voltage or light', () => {
  const pn = junctionUI as SimUI<unknown>
  const currents = (p: ReturnType<typeof chain>) => Array.from({ length: 401 }, (_, i) => shownScalar(p, 'j', (i / 400) ** 2 * p.duration))
  const smooth: [string, Params, Params[], number?][] = [
    ['warmer, light on', { U: 0.4 }, [{ T: 400, light: 0.3 }]],
    ['colder, light on', { U: 0.4, T: 400 }, [{ T: 300, light: 0.3 }]],
    ['warmer, light off', { U: 0.4, light: 0.3 }, [{ T: 400, light: 0 }]],
    ['colder, light off', { U: 0.4, T: 400, light: 0.3 }, [{ T: 300, light: 0 }]],
    ['warmer, 10 mV more', { U: 0.4 }, [{ T: 400, U: 0.41 }]],
    ['colder, further into reverse bias', { U: -5, T: 450 }, [{ T: 300, U: -6 }]],
    ['GaAs, warmer, light on', { material: 'GaAs', ND: 1e16, U: 1 }, [{ T: 400, light: 0.3 }]],
    ['shorter lifetime, light on', { U: 0.4 }, [{ tau0: 1e-8, light: 0.3 }]],
    ['shorter lifetime, colder, light on', { U: 0.49, T: 400, tau0: 1e-4, NA: 1e15, ND: 1e16 }, [{ T: 250, tau0: 1e-6, light: 0.3 }]],
    ['shorter lifetime, light on in reverse bias', { U: -10.8, Wn: 6.2e-4 }, [{ tau0: 1.1e-6, light: 0.59 }]],
    ['shorter lifetime, colder, light on in reverse bias', { U: -10.8, Wn: 6.2e-4 }, [{ T: 290, tau0: 1.1e-6, light: 0.59 }]],
    ['still getting warmer, then light on', { U: 0.4 }, [{ T: 400 }, { light: 0.3 }], 0.03],
    ['light still fading in reverse bias, then shorter lifetime, light off', { NA: 1e16, U: -1, light: 1 }, [{ light: 0.5 }, { tau0: 1e-6, light: 0 }], 0.1],
    ['light still fading in reverse bias, then warmer, shorter lifetime, light off', { NA: 1e16, U: -1, light: 1 }, [{ light: 0.5 }, { T: 320, tau0: 1e-6, light: 0 }], 0.1],
    ['still getting warmer with more light, then back', { U: 0.4 }, [{ T: 400, light: 0.3 }, { T: 300, light: 0 }], 0.05],
  ]
  it.each(smooth)('the current glides from the one state to the other (%s)', (_, before, changes, cut) => {
    const p = chain(pn, before, changes, cut)
    expect(p.transient).not.toBeNull()
    const j = currents(p)
    const [a, b] = [p.from.scalars.j, p.to.scalars.j]
    const span = Math.abs(b - a)
    expectRel(j[0], a, 1e-9)
    expect(Math.abs(shownScalar(p, 'j', 0.001 * p.duration) - a)).toBeLessThan(0.4 * span)
    expect(Math.min(...j)).toBeGreaterThan(Math.min(a, b) - 0.2 * span)
    expect(Math.max(...j)).toBeLessThan(Math.max(a, b) + 0.2 * span)
  })
  const overshoot = (p: ReturnType<typeof chain>, key: 'j' | 'sigma') => {
    const v = Array.from({ length: 401 }, (_, i) => shownScalar(p, key, (i / 400) ** 2 * p.duration))
    const [a, b] = [p.from.scalars[key], p.to.scalars[key]]
    expectRel(v[0], a, 1e-9)
    return Math.max(0, Math.max(...v) - Math.max(a, b), Math.min(a, b) - Math.min(...v))
  }
  const bar = crystalUI as SimUI<unknown>
  it.each([
    ['pn: warmer, light off, more reverse current than the light took away', pn, { material: 'Ge', U: -4, light: 0.4 }, { T: 320, light: 0 }],
    ['pn: colder, light on, less of it collected', pn, { material: 'GaN', hnu: 3.6, tau0: 6e-7, lamp: 0.07, U: -6 }, { T: 280, light: 0.4 }],
    ['pn: warmer, light on, more of it collected', pn, { U: -17, T: 105, light: 1 }, { T: 240, light: 0.94 }],
    ['pn: colder, shorter lifetime, light on', pn, { hnu: 1.6, lamp: 0.19, U: -4.5 }, { T: 125, tau0: 8.9e-6, light: 0.86 }],
    ['pn: colder, much shorter lifetime, light on far from the junction', pn, { material: 'Ge', hnu: 1.6, lamp: 0.85, light: 0.025, U: -0.36 }, { T: 280, tau0: 1.9e-7, light: 0.94 }],
    ['pn: hot, colder, further into reverse bias, light on', pn, { material: 'Ge', T: 400, U: -1 }, { T: 380, U: -3, light: 0.7 }],
    ['pn: at the limit of self-heating, warmer, light on', pn, { material: 'Ge', T: 430, tau0: 1e-7, U: -0.3 }, { T: 449, light: 0.5 }],
    ['semiconductor: warmer, light on, slower carriers', bar, { ND: 0, length: 0.0035, U: 5, T: 114 }, { T: 362, light: 0.035 }],
    ['semiconductor: warmer, light on, less current at the end', bar, { ND: 1.5e14, U: -10.8 }, { T: 320, light: 0.075 }],
    ['semiconductor: warmer, longer lifetime, light on', bar, { ND: 0, U: 5, tau0: 1.9e-7 }, { T: 436, tau0: 7.4e-5, light: 1 }],
  ] as [string, SimUI<unknown>, Params, Params][])('light and temperature together take the current no further than the same step at one temperature (%s)', (_, ui, before, change) => {
    const { T } = { ...ui.initial, ...before }
    const p = chain(ui, before, [change])
    for (const key of ui === bar ? (['j', 'sigma'] as const) : (['j'] as const)) {
      const alone = [T, change.T].map((fixed) => overshoot(chain(ui, { ...before, T: fixed }, [{ ...change, T: fixed }]), key))
      expect(overshoot(p, key)).toBeLessThan(Math.max(...alone) + 0.03 * Math.abs(p.to.scalars[key] - p.from.scalars[key]))
    }
  })
  it.each([
    ['pn: light on', pn, { material: 'Ge', U: 0.52, T: 535, light: 0.25 }, [{ T: 382 }, { light: 1 }], 0.001],
    ['pn: 20 mV more', pn, { material: 'Ge', U: 0.8, T: 375 }, [{ T: 294 }, { U: 0.82 }], 0.13],
    ['semiconductor: light on', bar, { material: 'Ge', ND: 0, length: 0.0013, U: 2.3 }, [{ T: 215 }, { light: 1 }], 0.34],
  ] as [string, SimUI<unknown>, Params, Params[], number][])('the densities of a picture that still glides with the temperature set off no current that is not shown (%s)', (_, ui, before, changes, cut) => {
    const p = chain(ui, before, changes, cut)
    expect(overshoot(p, 'j')).toBeLessThan(0.1 * Math.max(Math.abs(p.from.scalars.j), Math.abs(p.to.scalars.j)))
  })
  it('a shorter lifetime acts on the light at once, or the densities would head for a multiple of both states', () => {
    for (const T of [300, 280]) {
      const p = chain(pn, { U: 0 }, [{ T, tau0: 1e-6, light: 0.5 }])
      const i = Math.round(0.35 * (p.to.u.length - 1))
      for (const k of [0.02, 0.05, 0.1, 0.2, 0.4, 0.7]) expect(shownFrame(p, k * p.duration).n[i]).toBeLessThan(1.3 * Math.max(p.from.n[i], p.to.n[i]))
    }
  })
  it('at the temperature shown the new voltage does not heat the junction beyond both states', () => {
    const hot = { T: 534, tau0: 1.5e-8, NA: 1.4e16, ND: 2.2e15, Wp: 9e-4, Wn: 88e-4, U: -0.88 }
    const p = chain(pn, hot, [{ T: 571, light: 0.8, U: -0.37 }, { T: 514, light: 0, U: -0.86 }], 0.25)
    expect(Math.max(...currents(p).map(Math.abs))).toBeLessThan(1.5 * Math.abs(p.from.scalars.j))
  })
  it.each([
    [{ U: 0.6 }, { T: 320, U: 0.5 }, 0.01],
    [{ material: 'Ge', T: 512, U: -1.3, light: 0.8 }, { U: -0.4, light: 0.3 }, 0.01],
    [{ U: 0.5, light: 1 }, { T: 280, light: 0 }, 0.05],
  ] as [Params, Params, number][])('the current of a running process goes on when a change that alters nothing replaces it (%j → %j)', (before, change, cut) => {
    const [whole, replaced] = [chain(pn, before, [change]), chain(pn, before, [change, { U: Number(change.U ?? before.U) + 1e-9 }], cut)]
    const t0 = cut * whole.duration
    const top = Math.abs(shownScalar(whole, 'j', t0))
    for (const k of [0.001, 0.003, 0.01, 0.03, 0.1, 0.3, 0.7]) {
      const t = k * (whole.duration - t0)
      expect(Math.abs(shownScalar(replaced, 'j', t) - shownScalar(whole, 'j', t0 + t))).toBeLessThan(0.02 * top)
    }
  })
  it('switched from reverse to forward bias, then warmer and less voltage: no reverse current that neither state has', () => {
    const j = currents(chain(pn, { U: -5 }, [{ U: 0.6 }, { T: 301 }, { U: 0.55 }], 0.05))
    expect(Math.min(...j)).toBeGreaterThan(0)
  })
  it.each([
    ['stored charge flows off', 0.6, -5, 0.007, { light: 0.05 }, { light: 0.05, T: 305 }],
    ['the bands still show reverse bias', -5, 0.6, 0.2, { U: 0.55 }, { U: 0.55, T: 310 }],
  ] as [string, number, number, number, Params, Params][])('a change that arrives before the one before it is solved takes the course of both at once (%s)', (_, U0, U1, cut, one, two) => {
    const p = chain(pn, { U: U0 }, [{ U: U1 }])
    const t = cut * p.duration
    const now = shownFrame(p, t)
    const at = (o: Params) => pn.evaluate({ ...pn.initial, U: U1, ...o }, C) as typeof a
    const [from, first, both] = [at({}), at(one), at(two)]
    const [r0, r1, r2] = [from, first, both].map(pn.stored!.regions)
    const quick = nextStart(makeProcess(now, now, 0), 0, r1, r2, { start: nextStart(p, t, r0, r1) })
    const [j, expected] = [quick, nextStart(p, t, r0, r2)].map((start) => computeStored({ sim: 'junction', from: from.params, to: both.params, constants: C, start })!.j)
    j.forEach((v, k) => expect(Math.abs(v - expected[k])).toBeLessThan(1e-3 * Math.abs(expected[0])))
  })
  it('stored charge that a lower voltage clears is a spike of its own, whatever the temperature does', () => {
    const spike = (o: Params) => Math.min(...currents(chain(pn, { U: 0.99, ...o }, [{ U: 0.51, tau0: 0.62e-6, T: 100, ...o }])))
    expect(spike({})).toBeLessThan(-100)
    expectRel(spike({}), spike({ T: 300 }), 0.3)
  })
  it('light heads for the current of the shorter lifetime, as if the lifetime had been that short before', () => {
    const lit = { tau0: 1.1e-6, light: 0.59 }
    const [together, before] = [{}, { tau0: lit.tau0 }].map((o) => currents(chain(pn, { U: -10.8, ...o }, [lit])))
    const span = Math.abs(before[400] - before[0])
    together.forEach((j, i) => expect(Math.abs(j - before[i])).toBeLessThan(0.05 * span))
  })
  it('a voltage step has the peak it has without them', () => {
    const peak = (p: ReturnType<typeof chain>) => Math.max(...currents(p))
    expect(peak(chain(pn, { U: 0.4 }, [{ T: 400, U: 0.6 }]))).toBeLessThan(1.1 * peak(chain(pn, { U: 0.4 }, [{ U: 0.6 }])))
  })
  it.each([
    ['warmer', { U: 0.6 }, [{ T: 400, U: -5 }]],
    ['colder', { U: 0.6, T: 400 }, [{ T: 300, U: -5 }]],
    ['GaAs, warmer', { material: 'GaAs', ND: 1e16, U: 1.3 }, [{ T: 400, U: -5 }]],
    ['shorter lifetime, colder', { U: 0.6, T: 400 }, [{ T: 300, tau0: 1e-7, U: -5 }]],
    ['colder in the middle of the storage phase', { U: 0.6, T: 400 }, [{ U: -5 }, { T: 300, U: -6 }], 0.03],
    ['still getting warmer in forward bias', { U: -5 }, [{ T: 400, U: 0.6 }, { T: 300, U: -6 }], 0.3],
  ] as [string, Params, Params[], number?][])('stored charge flows off with j_R, and only the time changes the temperature (%s)', (_, before, changes, cut) => {
    const p = chain(pn, before, changes, cut)
    const { ts, jR } = p.transient!
    expect(ts).toBeGreaterThan(0)
    expect(ts).toBeLessThan(0.5 * p.duration)
    if (ts > 0.01 * p.duration) expectRel(shownScalar(p, 'j', 0.9 * ts), -jR, 1e-3)
    const after = currents(p).filter((_, i) => (i / 400) ** 2 * p.duration > ts)
    expect(Math.min(...after)).toBeGreaterThanOrEqual(-jR * (1 + 1e-6))
    after.slice(1).forEach((j, i) => expect(j).toBeGreaterThan(after[i] - 1e-3 * jR))
    const warmth = (t: number) => (shownScalar(p, 'perUT', t) - p.from.scalars.perUT) / (p.to.scalars.perUT - p.from.scalars.perUT)
    expect(warmth(1.05 * ts)).toBeLessThan(0.3)
  })
  it.each([
    [{ U: 0.4 }, { T: 400, light: 0.3 }],
    [{ U: 0.4, T: 400 }, { T: 300, light: 0.3 }],
    [{ U: 0.6 }, { T: 400, U: 0.59 }],
    [{ U: 0.6, T: 400 }, { T: 300, U: 0.61 }],
  ] as Params[][])('the density at the edge of the depletion zone does not run ahead of the bands (%j → %j)', (before, change) => {
    const p = chain(pn, before, [change])
    const shown = shownFrame(p, 0.001 * p.duration)
    const i = Math.ceil(shown.zones[2].u0 * (shown.u.length - 1)) + 1
    expect(Math.abs(Math.log(shown.p[i] / p.from.p[i]) / Math.log(p.to.p[i] / p.from.p[i]))).toBeLessThan(0.15)
  })
  it.each([
    ['pn: less forward voltage', pn, { U: 0.5 }, [{ U: 0.4 }]],
    ['pn: light on', pn, { U: 0.4 }, [{ light: 0.3 }]],
    ['pn: into reverse bias', pn, { U: 0.6 }, [{ U: -5 }]],
    ['pn: into forward bias', pn, { U: 0 }, [{ U: 0.5 }]],
    ['pn: thin p region', pn, { NA: 1.2e15, ND: 4e17, Wp: 1.6e-4, U: 0.95 }, [{ U: 0.03 }]],
    ['pn: stored charge still flows off', pn, { U: 0.6 }, [{ U: 0.5 }, { light: 0.3 }], 0.01],
    ['pn: in the reverse recovery', pn, { U: 0.6 }, [{ U: -5 }, { light: 0.05 }], 0.1],
    ['pn: in the storage phase', pn, { U: 0.6 }, [{ U: -5 }, { U: 0.55 }], 0.01],
    ['semiconductor: light on', bar, { U: 5 }, [{ light: 0.3 }]],
    ['semiconductor: light off, less voltage', bar, { U: 5, light: 0.5 }, [{ U: 2, light: 0 }]],
    ['semiconductor: light on while U still rises', bar, { ND: 1e14, U: 0.1 }, [{ U: 10 }, { light: 0.3 }], 0.02],
    ['semiconductor: light off while U still rises', bar, { ND: 1e14, U: 0.1, light: 0.3 }, [{ U: 10 }, { light: 0 }], 0.02],
  ] as [string, SimUI<unknown>, Params, Params[], number?][])('a hundredth of a kelvin changes nothing (%s)', (_, ui, before, changes, cut) => {
    const [a, b] = [changes, changes.map((change, i) => ({ ...change, T: 300 + 0.01 * (i + 1) }))].map((list) => currents(chain(ui, before, list, cut)))
    const top = Math.max(...a.map(Math.abs))
    a.forEach((j, i) => expect(Math.abs(b[i] - j)).toBeLessThan(0.02 * top))
  })
  it('an edge whose density vanished in the process before does not turn the solution into NaN', () => {
    const at = (o: Partial<typeof JUNCTION_INITIAL>) => evaluateJunction({ ...JUNCTION_INITIAL, ...o }, C)
    const { regions } = junctionUI.stored!
    const states = [at({ U: -4.228 }), at({ U: 0.7, T: 335 }), at({ U: 0.68, T: 335 }), at({ U: 0.66, T: 335 })]
    let process = makeProcess(junctionFrame(states[0]), junctionFrame(states[0]), 0)
    states.slice(1).forEach((to, i) => {
      const from = states[i]
      const t = i === 0 ? 1 : 1e-6
      const start = nextStart(process, t, regions(from), regions(to))
      const tr = computeStored({ sim: 'junction', from: from.params, to: to.params, constants: C, start })!
      expect(tr.j.every(Number.isFinite)).toBe(true)
      expect(tr.snaps.n.every((snap) => snap.every(Number.isFinite))).toBe(true)
      process = makeProcess(shownFrame(process, t), junctionFrame(to), Math.max(from.tauMain, to.tauMain), { transient: tr, regions: regions(to) })
    })
  })
})

describe('when the voltage at the junction rises', () => {
  const step = (before: Params, after: Params) => {
    const [a, b] = [before, after].map((p) => junctionUI.evaluate({ ...junctionUI.initial, ...p }, C))
    const tr = computeStored({ sim: 'junction', from: a.params, to: b.params, constants: C })!
    return makeProcess(junctionUI.frame(a), junctionUI.frame(b), junctionUI.tauMain(b), { transient: tr, regions: junctionUI.stored!.regions(b) })
  }
  it('no quasi-Fermi level plunges out of the range of the two states', () => {
    for (const [before, after] of [[{ U: 0 }, { U: 0.5 }], [{ U: -5 }, { U: 0.6 }], [{ material: 'GaAs', U: 0 }, { material: 'GaAs', U: 1 }], [{ material: 'GaN', U: 0 }, { material: 'GaN', U: 2.6 }]] as Params[][]) {
      const p = step(before, after)
      for (const f of ['WFn', 'WFp'] as const) {
        const lo = Math.min(...p.from[f], ...p.to[f])
        const hi = Math.max(...p.from[f], ...p.to[f])
        for (const k of [0, 0.001, 0.01, 0.05, 0.15, 0.3, 0.5, 0.7, 0.9, 0.97]) {
          const shown = shownFrame(p, k * p.duration)[f]
          expect(Math.min(...shown), `${f} ${JSON.stringify(after)} at ${k}`).toBeGreaterThan(lo - 0.1)
          expect(Math.max(...shown), `${f} ${JSON.stringify(after)} at ${k}`).toBeLessThan(hi + 0.1)
        }
      }
    }
  })
  // the way down is the hard case: on the way up the new process too would tie the density to the gliding picture
  it.each([0.6, 0.3, -1])('a process that replaces it starts at the density shown (then U = %d V)', (U) => {
    const p1 = step({ U: 0 }, { U: 0.5 })
    const t = 0.03 * p1.duration
    const now = shownFrame(p1, t)
    const mid = junctionUI.evaluate({ ...junctionUI.initial, U: 0.5 }, C)
    const to = junctionUI.evaluate({ ...junctionUI.initial, U }, C)
    const regions = junctionUI.stored!.regions(to)
    const start = nextStart(p1, t, junctionUI.stored!.regions(mid), regions)
    const tr = computeStored({ sim: 'junction', from: mid.params, to: to.params, constants: C, start })!
    const first = shownFrame(makeProcess(now, junctionUI.frame(to), junctionUI.tauMain(to), { transient: tr, regions }), 0)
    const edges = [now.zones[1].u0, now.zones[1].u1]
    for (let i = 0; i < now.u.length; i++) {
      if (edges.some((u) => Math.abs(u - now.u[i]) < 1 / (now.u.length - 1))) continue
      for (const f of ['n', 'p'] as const) expect(Math.abs(Math.log10(first[f][i] / now[f][i])), `${f} at ${now.u[i]}`).toBeLessThan(0.1)
    }
  })
})

describe('light', () => {
  it('at the pn junction the density arises in the light cone, even though the photocurrent raises U_j by a few mV', () => {
    const [a, b] = [{ U: 0 }, { U: 0, light: 1 }].map((p) => junctionUI.evaluate({ ...junctionUI.initial, ...p }, C))
    expect(b.Uj).toBeGreaterThan(a.Uj + 1e-3)
    const tr = computeStored({ sim: 'junction', from: a.params, to: b.params, constants: C })!
    const p = makeProcess(junctionUI.frame(a), junctionUI.frame(b), junctionUI.tauMain(b), { transient: tr, regions: junctionUI.stored!.regions(b) })
    const f = shownFrame(p, 0.05 * p.duration)
    const i = Math.round(0.9 * f.zones[0].u1 * (f.u.length - 1))
    expect(f.n[i] / p.to.n[i]).toBeGreaterThan(0.1)
  })
  it('semiconductor: the steep edge of the light cone stays straight when a process starts, without steps on the log scale', () => {
    for (const [before, change] of [[{ ND: 0, NA: 1e16, U: -20, light: 0.5 }, { light: 0 }], [{ tau0: 1e-7, U: 10, light: 0.5 }, { light: 0.4 }]] as Params[][]) {
      const p = chain(crystalUI as SimUI<unknown>, before, [change])
      const first = shownFrame(p, 0)
      for (const f of ['n', 'p'] as const) first[f].forEach((v, i) => expect(Math.abs(Math.log10(v / p.from[f][i])), `${f} at ${first.u[i]}`).toBeLessThan(0.1))
    }
  })
  it('semiconductor: when it goes out while U is still rising, j never flows backwards', () => {
    const [a, b, c] = [{ U: 0, light: 1 }, { U: 10, light: 1 }, { U: 10, light: 0 }].map((p) => crystalUI.evaluate({ ...crystalUI.initial, ...p }, C))
    const p1 = makeProcess(crystalUI.frame(a), crystalUI.frame(b), crystalUI.tauMain(b))
    const t = 0.05 * p1.duration
    const regions = crystalUI.stored!.regions(c)
    const start = nextStart(p1, t, crystalUI.stored!.regions(b), regions)
    const tr = computeStored({ sim: 'crystal', from: b.params, to: c.params, constants: C, start })!
    const p2 = makeProcess(shownFrame(p1, t), crystalUI.frame(c), crystalUI.tauMain(c), { transient: tr, regions })
    for (let k = 0; k <= 50; k++) expect(shownScalar(p2, 'j', (k / 50) * p2.duration), String(k)).toBeGreaterThan(0)
  })
})

describe('while the edge of a zone moves, the picture beside it stays flat', () => {
  it('bands and potential are level outside the depletion zone, as field and charge are', () => {
    const pn = (U: number) => junctionFrame(evaluateJunction({ ...JUNCTION_INITIAL, NA: 1e16, ND: 1e16, U }, C))
    const npn = (o: object) => bipolarFrame(evaluateBipolar({ ...BIPOLAR_INITIAL, ...o }, C))
    for (const [from, to] of [
      [pn(0), pn(-4)],
      [pn(0.5), pn(-5)],
      [pn(-16), pn(0)],
      [npn({}), npn({ UCE: 0.1 })],
      [npn({ UBE: -1 }), npn({ UBE: 0.7 })],
    ])
      for (const k of [0.1, 0.5, 0.9]) {
        const f = lerpFrame(from, to, k)
        for (const z of f.zones.filter((q) => q.kind !== 'rlz')) {
          const inside = Array.from(f.u.keys()).filter((i) => f.u[i] >= z.u0 && f.u[i] <= z.u1)
          for (const key of ['WL', 'phi'] as const) {
            const v = inside.map((i) => f[key][i])
            expect(Math.max(...v) - Math.min(...v), `${key} in ${z.kind} at ${k}`).toBeLessThan(1e-9)
          }
        }
      }
  })
  it('at the start and at the end it is the picture of the state before and after', () => {
    const [x, y] = [junctionFrame(a), junctionFrame(b)]
    for (const [k, end] of [[1e-9, x], [1 - 1e-9, y]] as const) {
      const f = lerpFrame(x, y, k)
      for (const key of ['WL', 'WFn', 'WFp', 'phi'] as const) f[key].forEach((v, i) => expect(Math.abs(v - end[key][i])).toBeLessThan(1e-6))
    }
  })
})

describe('device and lens show the same moment', () => {
  /** A canvas that only records its calls */
  const record = (draw: (ctx: CanvasRenderingContext2D) => void) => {
    const calls: string[] = []
    const text = (args: unknown[]) => args.map((v) => (typeof v === 'number' ? v.toFixed(2) : JSON.stringify(v))).join()
    const gradient = { addColorStop: (...args: unknown[]) => calls.push(`addColorStop(${text(args)})`) }
    const ctx = new Proxy({} as Record<string, unknown>, {
      get: (o, k: string) => {
        if (k === 'canvas') return {}
        if (k === 'measureText') return (t: string) => ({ width: t.length * 6 })
        if (k in o) return o[k]
        return (...args: unknown[]) => {
          calls.push(`${k}(${text(args)})`)
          return gradient
        }
      },
      set: (o, k: string, v) => {
        o[k] = v
        calls.push(`${k}=${v}`)
        return true
      },
    })
    draw(ctx as unknown as CanvasRenderingContext2D)
    return calls
  }
  const pal = new Proxy({}, { get: (_, k) => String(k) }) as Palette
  const [W, H] = [936, 240]
  const cases: [SimUI<unknown>, Params, Params][] = [
    [crystalUI as SimUI<unknown>, { light: 0.5 }, { T: 500 }],
    [crystalUI as SimUI<unknown>, { light: 0.5 }, { tau0: 1e-8 }],
    [crystalUI as SimUI<unknown>, { T: 300 }, { T: 60 }],
    [junctionUI as SimUI<unknown>, { U: 0.5 }, { T: 400 }],
    [junctionUI as SimUI<unknown>, { U: 0.5 }, { tau0: 1e-8 }],
    [junctionUI as SimUI<unknown>, { U: 0 }, { U: 0.6 }],
    [junctionUI as SimUI<unknown>, { material: 'GaAs', ND: 1e16, U: 1.3 }, { U: -5 }],
    [bipolarUI as SimUI<unknown>, {}, { T: 400 }],
    [bipolarUI as SimUI<unknown>, { WB: 1e-4 }, { WB: 10e-4 }],
    [bipolarUI as SimUI<unknown>, { type: 'pnp' }, { tau0: 1e-8 }],
    [mosfetUI as SimUI<unknown>, {}, { T: 450 }],
  ]
  for (const [ui, before, change] of cases)
    it(`at the start everything is as before (${ui.sim} ${JSON.stringify(before)} → ${JSON.stringify(change)})`, () => {
      const from = ui.evaluate({ ...ui.initial, ...before }, C)
      const to = ui.evaluate({ ...ui.initial, ...before, ...change }, C)
      const frame = shownFrame(makeProcess(ui.frame(from), ui.frame(to), 1), 0)
      const device = (s: unknown) => record((ctx) => ui.drawDevice({ ctx, pal, W, H, frame, dots: [], flashes: [], readhead: null, fade: 1 }, s, {} as Params))
      expect(device(to)).toEqual(device(from))
      for (const lens of ui.lenses) {
        const drawn = (s: unknown) => record((ctx) => ui.drawLens({ ctx, pal, W, H, lens, frame, shadows: [], dots: [], readhead: null }, s))
        expect(drawn(to), lens).toEqual(drawn(from))
        expect(ui.readout(to, frame, 0.3, lens), lens).toEqual(ui.readout(from, frame, 0.3, lens))
      }
    })
  it('glow: while cross-fading it is that of the new device at once, otherwise that of the picture', () => {
    const of = (o: Partial<Params>) => evaluateJunction({ ...JUNCTION_INITIAL, ND: 1e16, U: 1.2, ...o } as typeof JUNCTION_INITIAL, C)
    const [from, to] = [of({ material: 'GaAs' }), of({ material: 'GaN' })]
    const p = makeProcess(junctionFrame(from), junctionFrame(to), 0, { crossfade: true })
    p.duration = 1
    const glows = (frame: ReturnType<typeof junctionFrame>, s: typeof to, fade: number) =>
      record((ctx) => junctionUI.drawDevice({ ctx, pal, W, H, frame, dots: [], flashes: [], readhead: null, fade }, s, {})).some((c) => c.startsWith('createRadialGradient'))
    expect(glows(junctionFrame(from), from, 1)).toBe(true)
    expect(glows(shownFrame(p, 0.3), to, 0.5)).toBe(false)
  })

  it('particles: majorities stay in their region of the picture shown, even while charge is stored', () => {
    const [on, off] = [evaluateJunction({ ...JUNCTION_INITIAL, U: 0.6 }, C), evaluateJunction({ ...JUNCTION_INITIAL, U: -5 }, C)]
    const [from, to] = [junctionFrame(on), junctionFrame(off)]
    const an = reanchor(reanchor(null, junctionPlan(on, from), 0), junctionPlan(off, to), 5)
    for (const k of [0, 0.5, 1]) {
      const { zones } = lerpFrame(from, to, k)
      for (const phase of [5, 5.5, 8])
        for (const d of layout(an, phase, zones).dots) {
          if (d.id.startsWith('nE') && !d.edge) expect(d.u, `${d.id} at ${k}, ${phase}`).toBeGreaterThan(zones[2].u0 - 0.01)
          if (d.id.startsWith('pH') && !d.edge) expect(d.u, `${d.id} at ${k}, ${phase}`).toBeLessThan(zones[0].u1 + 0.01)
        }
    }
  })

  it('what a dot stands for matches the dots on the screen', () => {
    const at = (T: number) => {
      const s = evaluateCrystal({ ...CRYSTAL_INITIAL, ND: 1e14, T }, C)
      return crystalPlan(s, crystalFrame(s))
    }
    const an = reanchor(reanchor(null, at(300), 0), at(700), 5)
    const holes = (phase: number) => layout(an, phase).dots.filter((d) => d.id.startsWith('h:')).length
    // while paused the dots of 300 K are still there, later those of 700 K
    for (const phase of [5, 8]) expect(Math.ceil(mostDots(an, 'h', phase)!.count)).toBe(holes(phase))
    expect(holes(8)).toBeGreaterThan(holes(5))
  })

  it('the title of a row lies beneath its curve, or it would hide the peak at the emitter on a phone', () => {
    const s = evaluateBipolar(BIPOLAR_INITIAL, C)
    const calls = record((ctx) => bipolarUI.drawLens({ ctx, pal, W: 334, H: 176, lens: 'field', frame: bipolarFrame(s), shadows: [], dots: [], readhead: null }, s))
    const title = calls.findLastIndex((q) => q.startsWith('fillText') && q.includes('E in'))
    expect(title).toBeGreaterThan(0)
    expect(calls.indexOf('strokeStyle=field')).toBeGreaterThan(title)
    // the same for the channel charge along the channel
    const mos = evaluateMosfet(MOSFET_INITIAL, C)
    const along = record((ctx) => mosfetUI.drawLens({ ctx, pal, W: 334, H: 96, lens: 'along', frame: mosfetFrame(mos), shadows: [], dots: [], readhead: null }, mos))
    const charge = along.findLastIndex((q) => q.startsWith('fillText') && q.includes(' in As/cm'))
    expect(charge).toBeGreaterThan(0)
    expect(along.indexOf('strokeStyle=el')).toBeGreaterThan(charge)
  })
})
