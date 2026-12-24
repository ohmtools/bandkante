import { describe, expect, it } from 'vitest'

import { DEFAULTS as C } from '@/lib/constants'
import { densityPerDot, FLASH, layout, mostDots, reanchor, type Anchored, type Dot, type Flash, type Plan } from '@/lib/particles'
import { bipolarPlan, crystalPlan, junctionPlan, mosfetPlan } from '@/lib/plans'
import { BIPOLAR_INITIAL, evaluateBipolar, type BipolarParams } from '@/lib/sims/bipolar'
import { CRYSTAL_INITIAL, evaluateCrystal, type CrystalParams } from '@/lib/sims/crystal'
import { evaluateJunction, JUNCTION_INITIAL, type JunctionParams } from '@/lib/sims/junction'
import { evaluateMosfet, MOSFET_INITIAL, type MosfetParams } from '@/lib/sims/mosfet'
import { expectRel } from '@/lib/test-utils'
import { bipolarFrame, crystalFrame, junctionFrame, mosfetFrame } from '@/lib/view'

const crystal = (o: Partial<CrystalParams>) => { const s = evaluateCrystal({ ...CRYSTAL_INITIAL, ...o }, C); return crystalPlan(s, crystalFrame(s)) }
const junction = (o: Partial<JunctionParams>) => { const s = evaluateJunction({ ...JUNCTION_INITIAL, ...o }, C); return junctionPlan(s, junctionFrame(s)) }
const bipolar = (o: Partial<BipolarParams>) => { const s = evaluateBipolar({ ...BIPOLAR_INITIAL, ...o }, C); return bipolarPlan(s, bipolarFrame(s)) }
const mosfet = (o: Partial<MosfetParams>) => { const s = evaluateMosfet({ ...MOSFET_INITIAL, ...o }, C); return mosfetPlan(s, mosfetFrame(s)) }

type Picture = { dots: Dot[]; flashes: Flash[] }
/** `back`: steps taken back before it */
type Change = { at: number; plan: Plan; back?: number }

const DT = 0.01
const distance = (a: { u: number; v: number }, b: { u: number; v: number }) => Math.hypot(a.u - b.u, (a.v - b.v) * 0.3)
const same = (a: Flash, b: Flash) => a.kind === b.kind && a.u === b.u && a.v === b.v
// expect for every dot in every frame would take most of the time
const check = (ok: boolean, message: () => string) => {
  if (!ok) expect.fail(message())
}

/** Between two frames: whoever comes or goes as a pair has one ring where it is, no ring is without its pair, nobody jumps */
function checkPairsAndRings(prev: Picture, next: Picture, at: string) {
  const before = new Map(prev.dots.map((d) => [d.id, d]))
  const after = new Map(next.dots.map((d) => [d.id, d]))
  const near = 2.5 * DT
  const place = (d: { u: number }) => `at ${d.u.toFixed(3)}, ${at}`
  const quiet = (d: Dot) => d.edge === 'contact' || d.edge === 'ion'
  check(before.size === prev.dots.length, () => `two dots with one name, ${at}`)
  for (const d of next.dots) {
    const p = before.get(d.id)
    if (p) check(distance(p, d) < 8 * DT, () => `${d.id} jumps by ${distance(p, d)} ${place(d)}`)
    else check(d.edge === 'pair' || quiet(d), () => `${d.id} appears ${place(d)}`)
  }
  for (const d of prev.dots) check(after.has(d.id) || d.edge === 'rec' || quiet(d), () => `${d.id} disappears ${place(d)}`)
  const come = next.dots.filter((d) => d.edge === 'pair' && !before.has(d.id))
  const gone = prev.dots.filter((d) => d.edge === 'rec' && !after.has(d.id))
  const rings = next.flashes.filter((f) => !prev.flashes.some((q) => same(f, q)))
  for (const [kind, dots] of [['gen', come], ['rec', gone]] as const) {
    const own = rings.filter((f) => f.kind === kind)
    for (const d of dots) check(own.some((f) => distance(f, d) < near), () => `${kind}: no ring for ${d.id} ${place(d)}`)
    for (const f of own) {
      check(f.age <= DT / FLASH + 1e-6, () => `${kind}: ring begins late ${place(f)}`)
      for (const carrier of ['e', 'h']) check(dots.some((d) => d.kind === carrier && distance(f, d) < near), () => `${kind}: ring without its ${carrier} ${place(f)}`)
    }
    check(dots.length === 2 * own.length, () => `${kind}: ${own.length} rings for ${dots.length} carriers, ${at}`)
  }
  for (const f of prev.flashes) check(f.age >= 1 - DT / FLASH - 1e-6 || next.flashes.filter((q) => same(f, q)).length === 1, () => `${f.kind}: ring cut off ${place(f)}`)
}

/** A new plan moves nothing at the moment it comes */
function checkSamePicture(a: Picture, b: Picture, at: string) {
  const sorted = (p: Picture) => [...p.dots].sort((x, y) => (x.id < y.id ? -1 : 1))
  const rings = (p: Picture) => p.flashes.map((f) => `${f.kind} ${f.u} ${f.v}`).sort()
  const [x, y] = [sorted(a), sorted(b)]
  expect(y.map((d) => d.id), at).toEqual(x.map((d) => d.id))
  x.forEach((d, i) => check(distance(d, y[i]) < 0.02 && Math.abs(d.alpha - y[i].alpha) < 1e-9, () => `${d.id} moves with the change, ${at}`))
  expect(rings(b), at).toEqual(rings(a))
}

function play(first: Plan, changes: Change[], end: number, each: (an: Anchored, picture: Picture, phase: number) => void = () => {}) {
  let an = reanchor(null, first, 0)
  let i = 0
  let picture = layout(an, 0)
  const step = (dir: 1 | -1) => {
    i += dir
    const next = layout(an, i * DT)
    if (dir > 0) checkPairsAndRings(picture, next, `${(i * DT).toFixed(2)} s`)
    else checkPairsAndRings(next, picture, `back at ${(i * DT).toFixed(2)} s`)
    picture = next
  }
  const waiting = [...changes]
  while (i * DT < end) {
    step(1)
    while (waiting.length > 0 && waiting[0].at <= i * DT) {
      const { plan, back = 0 } = waiting.shift()!
      for (let k = 0; k < back; k++) step(-1)
      an = reanchor(an, plan, i * DT)
      const now = layout(an, i * DT)
      checkSamePicture(picture, now, `change at ${(i * DT).toFixed(2)} s`)
      picture = now
    }
    each(an, picture, i * DT)
  }
  return an
}

function random(seed: number) {
  let x = seed
  return () => (x = (x * 48271) % 2147483647) / 2147483647
}

describe('every pair has its ring', () => {
  const pick = <T,>(r: () => number, list: readonly T[]) => list[Math.floor(r() * list.length)]
  const sims: [string, number, (r: () => number) => Plan][] = [
    ['undoped semiconductor', 12, (r) => crystal({ ND: 0, T: 200 + 600 * r(), U: pick(r, [0, 5, -20]), light: pick(r, [0, 0.5]) })],
    ['doped semiconductor', 12, (r) => crystal({ ND: 1e15, NA: 1e14, T: 100 + 700 * r(), U: pick(r, [0, 0, 5]), light: pick(r, [0, 0.5]) })],
    ['semiconductor with other dopings', 12, (r) => crystal({ ND: pick(r, [0, 1e14, 1e16]), NA: pick(r, [0, 1e14, 1e15, 1e16]), T: 200 + 600 * r(), U: pick(r, [0, -5]) })],
    ['pn junction', 4, (r) => junction({ U: pick(r, [-3, 0, 0.4, 0.6]), light: pick(r, [0, 0.5]), T: 280 + 120 * r() })],
    ['bipolar transistor', 4, (r) => bipolar({ UBE: pick(r, [0, 0.6, 0.7]), UCE: pick(r, [-0.65, 0.1, 5]), T: 280 + 60 * r() })],
    ['MOSFET', 4, (r) => mosfet({ NA: 1e15, T: 400 + 60 * r(), UDS: pick(r, [-0.5, 0, 5]), UGS: pick(r, [-1, 1]) })],
  ]
  for (const [name, runs, make] of sims)
    it(`${name}: whatever changes, also in quick succession, back halfway, after steps back and several times in the pause`, () => {
      for (let run = 1; run <= runs; run++) {
        const r = random(run * 7919)
        const plans = [make(r)]
        const changes: Change[] = []
        let at = 0
        while (at < 8) {
          at += pick(r, [0, 0, 0.03, 0.2, 0.5, 1, 1.5, 2.5])
          plans.push(r() < 0.3 && plans.length > 1 ? plans[plans.length - 2] : make(r))
          changes.push({ at, plan: plans[plans.length - 1], back: r() < 0.2 ? Math.floor(120 * r()) : 0 })
        }
        const an = play(plans[0], changes, 13)
        const { dots } = layout(an, 13)
        for (const p of an.plan.pops) if (p.partner) expect(dots.filter((d) => d.id.startsWith(`${p.id}:`)).length, `${p.id}, run ${run}`).toBe(Math.ceil(p.count))
        expect(dots.some((d) => d.id.startsWith('lone'))).toBe(false)
      }
    })

  const heat = (o: Partial<CrystalParams>, from: number, to: number) => ({ from: crystal({ ...o, T: from }), to: crystal({ ...o, T: to }) })
  const dots = (plan: Plan, kind: 'e' | 'h') => Math.ceil(plan.pops.find((p) => p.kind === kind)!.count)
  const flashes = (from: Plan, to: Plan) => {
    const seen = new Map<string, Flash>()
    play({ ...from, streams: [] }, [{ at: 1, plan: { ...to, streams: [] } }], 5, (_an, { flashes: now }) => now.forEach((f) => seen.set(`${f.kind} ${f.u} ${f.v}`, f)))
    return [...seen.values()]
  }
  for (const [name, o] of [['n-type', { ND: 1e16, NA: 1e15 }], ['p-type', { ND: 0, NA: 1e15 }], ['n-type with a voltage', { ND: 1e15, U: 5 }], ['undoped with a voltage', { ND: 0, U: 5 }]] as const)
    it(`heating a ${name} semiconductor creates one pair per new minority, cooling lets one recombine per lost one`, () => {
      const { from, to } = heat(o, 300, 800)
      const pairs = Math.max(dots(to, 'e') - dots(from, 'e'), dots(to, 'h') - dots(from, 'h'))
      expect(pairs).toBeGreaterThan(8)
      expect(flashes(from, to).map((f) => f.kind)).toEqual(Array(pairs).fill('gen'))
      expect(flashes(to, from).map((f) => f.kind)).toEqual(Array(pairs).fill('rec'))
    })
  it('impurities give and take majorities without a ring', () => {
    const { from, to } = heat({ ND: 1e15 }, 30, 300)
    expect(dots(to, 'e')).toBeGreaterThan(dots(from, 'e'))
    expect(flashes(from, to)).toEqual([])
    expect(flashes(to, from)).toEqual([])
  })
  it('partners that drifted apart run towards each other, not over the edge', () => {
    const { from, to } = heat({ ND: 0, U: 5 }, 400, 800)
    let farthest = 0
    let history: Dot[][] = []
    play(to, [{ at: 3, plan: from }], 6, (_an, { dots: now }) => {
      const gone = (history.at(-1) ?? []).filter((d) => d.edge === 'rec' && d.id.match(/^[eh]:/) && !now.some((q) => q.id === d.id))
      const paths = gone.map((d) => history.slice(-80).map((frame) => frame.find((q) => q.id === d.id)!.u))
      if (paths.length === 2) {
        const apart = paths[0].map((u, i) => Math.abs(u - paths[1][i]))
        farthest = Math.max(farthest, apart[0])
        for (let i = 1; i < apart.length; i++) expect(apart[i]).toBeLessThan(apart[i - 1] + 0.003)
      }
      history = [...history, now]
    })
    expect(farthest).toBeGreaterThan(0.2)
  })
  it('after any changes the resting carriers stand as in a fresh picture, or a gap would look like a depletion zone', () => {
    const places = (an: Anchored, phase: number) => layout(an, phase, undefined, 0).dots.map((d) => `${d.kind} ${d.u.toFixed(6)} ${d.v.toFixed(6)}`).sort()
    const temperatures = [300, 400, 500, 600, 700, 800]
    for (const o of [{ ND: 0 }, { ND: 0, NA: 1e15 }, { ND: 1e14 }]) {
      const plans = temperatures.map((T) => ({ ...crystal({ ...o, T }), streams: [] }))
      const fresh = plans.map((plan) => places(reanchor(null, plan, 0), 20))
      for (let run = 1; run <= 200; run++) {
        const r = random(run * 7919)
        let [an, phase, last] = [reanchor(null, pick(r, plans), 0), 0, 0]
        for (let i = 0; i < 2 + 4 * r(); i++) {
          phase += pick(r, [0, 0.025, 0.5, 1, 1.5, 2.2])
          last = Math.floor(r() * plans.length)
          an = reanchor(an, plans[last], phase)
        }
        expect(places(an, 20), `run ${run} to ${temperatures[last]} K`).toEqual(fresh[last])
      }
    }
  })
  it('new pairs wait until those that leave have met, or both would stand in one place with one ring on the other', () => {
    const crowded = (list: { u: number; v: number }[]) => list.some((x, i) => list.slice(0, i).some((y) => distance(x, y) < 0.015))
    const at = (T: number): Plan => ({ ...crystal({ ND: 0, T }), streams: [] })
    for (const T of [400, 500, 700])
      for (const second of [0.5, 1, 1.5, 1.9])
        play(at(700), [{ at: 1, plan: at(300) }, { at: 1 + second, plan: at(T) }], 6, (_an, { dots: now, flashes: rings }, phase) => {
          const when = `${T} K after ${second} s, ${phase.toFixed(2)} s`
          for (const kind of ['e', 'h']) check(!crowded(now.filter((d) => d.kind === kind)), () => `two ${kind} in one place, ${when}`)
          check(!crowded(rings), () => `ring on ring, ${when}`)
        })
  })
  it('a slider moved back and forth in the pause leaves no ring behind', () => {
    const at = (T: number) => crystal({ ND: 0, T })
    let an = reanchor(reanchor(null, at(200), 0), at(200), 5)
    for (let i = 0; i < 20; i++) an = reanchor(an, at(400 + i), 5)
    an = reanchor(an, at(200), 5)
    for (let i = 0; i <= 300; i++) expect(layout({ ...an, plan: { ...an.plan, streams: [] } }, 5 + i * 0.01).flashes).toEqual([])
  })
  it('with reduced motion the new number is there at once, without a ring', () => {
    const { from, to } = heat({ ND: 1e15 }, 300, 800)
    const { dots: now, flashes: rings } = layout(reanchor(reanchor(null, from, 0), { ...to, streams: [] }, 0, true), 0)
    for (const kind of ['e', 'h'] as const) expect(now.filter((d) => d.kind === kind).length).toBe(dots(to, kind))
    expect(rings).toEqual([])
  })
  it('while a slider is dragged pairs already come and go, or all would wait until it rests', () => {
    const seen = { gen: 0, rec: 0 }
    const drag = (from: number, to: number, at: number) => Array.from({ length: 120 }, (_, i) => ({ at: at + i / 40, plan: { ...crystal({ ND: 1e15, T: from + ((to - from) * i) / 119 }), streams: [] } }))
    play(drag(300, 800, 0)[0].plan, [...drag(300, 800, 1), ...drag(800, 300, 7)], 12, (_an, { flashes: now }, phase) => {
      if (phase < 4) seen.gen = Math.max(seen.gen, now.filter((f) => f.kind === 'gen').length)
      if (phase > 7 && phase < 10) seen.rec = Math.max(seen.rec, now.filter((f) => f.kind === 'rec').length)
    })
    expect(seen.gen).toBeGreaterThan(0)
    expect(seen.rec).toBeGreaterThan(0)
  })
  it('steps back across a change and forward again show no ring without its pair', () => {
    const { from, to } = heat({ ND: 1e15, U: 5 }, 300, 800)
    for (const [a, b] of [[from, to], [to, from]])
      for (const second of [0.3, 1.2, 1.7]) {
        const an = play(a, [{ at: 1, plan: b }, { at: 1 + second, plan: a }], 1 + second)
        const picture = (i: number) => layout(an, 1 + second + i * 0.01)
        const there = picture(20)
        for (let i = 20; i > -(second + 0.5) * 100; i--) checkPairsAndRings(picture(i - 1), picture(i), `${second}, ${i}`)
        expect(picture(20)).toEqual(there)
      }
  })
  it('the lens says what one of the dots on the screen stands for, all the time', () => {
    const { from, to } = heat({ ND: 1e15 }, 300, 800)
    play(from, [{ at: 1, plan: to }, { at: 2.4, plan: from }, { at: 2.9, plan: to }], 6, (an, { dots: now }, phase) => {
      for (const kind of ['e', 'h'] as const) expect(Math.ceil(mostDots(an, kind, phase)!.count - 1e-9), `${kind}, ${phase} s`).toBe(now.filter((d) => d.id.startsWith(`${kind}:`)).length)
    })
  })
})

describe('the scale of the dots', () => {
  it('is the density in the middle of the region with most of them, shared among its dots', () => {
    const state = evaluateJunction(JUNCTION_INITIAL, C)
    const frame = junctionFrame(state)
    const an = reanchor(null, junctionPlan(state, frame), 0)
    const { count } = mostDots(an, 'e', 0)!
    expectRel(densityPerDot(an, 'e', 0, frame)! * count, state.n.major0)
    expectRel(densityPerDot(an, 'h', 0, frame)! * mostDots(an, 'h', 0)!.count, state.p.major0)
    expect(densityPerDot(reanchor(null, { pops: [], streams: [] }, 0), 'e', 0, frame)).toBeNull()
  })
})
