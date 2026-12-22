import { describe, expect, it } from 'vitest'

import { DEFAULTS as C } from '@/lib/constants'
import type { Palette } from '@/lib/draw/common'
import { lerpFrame } from '@/lib/frame'
import { home, layout, mostDots, reanchor, type Dot } from '@/lib/particles'
import { bipolarPlan, crystalPlan, injection, junctionPlan, mosfetPlan } from '@/lib/plans'
import { Clock, makeProcess, nextStart, shownFrame, shownScalar, transientStart } from '@/lib/process'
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

  it('mit reduzierter Bewegung wirkt der erste Schritt zurück sofort, und weiter geht es ans Ende', () => {
    const p = makeProcess(junctionFrame(a), junctionFrame(b), b.tauMain)
    const clock = new Clock()
    clock.finish(p.duration)
    // eine Weile warten: die Uhr bleibt am Ende stehen
    for (let i = 0; i < 300; i++) clock.advance(1 / 60, 5e4, 1, true, p.duration)
    expect(clock.t).toBe(p.duration)
    clock.step(-1, 0.05, 5e4, 1, true)
    expect(clock.t).toBeLessThan(p.duration)
    expect(clock.phase).toBe(0)
    clock.setPaused(false)
    clock.advance(1 / 60, 5e4, 1, true, p.duration)
    expect(shownFrame(p, clock.t)).toBe(p.to)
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
  // nie außerhalb des Bauelements
  for (const d of next) expect(d.u >= 0 && d.u <= 1, `${d.id} bei ${d.u.toFixed(3)}`).toBe(true)
  for (const p of prev) {
    if (nextIds.has(p.id)) continue
    // verschwunden: nur an einem Kontakt, durch Rekombination, als Paar, an einer Störstelle
    expect(['contact', 'rec', 'pair', 'ion'], `${p.id} verschwindet bei ${p.u.toFixed(3)}`).toContain(p.edge)
  }
}

describe('Kein Teilchen kommt aus dem Nichts', () => {
  const cases = [
    { name: 'Halbleiter', make: (U: number, light: number, T: number) => { const s = evaluateCrystal({ ...CRYSTAL_INITIAL, U: U * 10, light, T: 250 + T * 100 }, C); const f = crystalFrame(s); return crystalPlan(s, f) } },
    { name: 'Halbleiter, Lampe am Rand', make: (U: number, light: number, T: number) => { const s = evaluateCrystal({ ...CRYSTAL_INITIAL, U: -U * 10, light: 0.5 + light, lamp: T > 0.5 ? 1 : 0, T: 300 }, C); const f = crystalFrame(s); return crystalPlan(s, f) } },
    { name: 'pn-Übergang', make: (U: number, light: number, T: number) => { const s = evaluateJunction({ ...JUNCTION_INITIAL, U: U * 0.7, light, T: 280 + T * 40 }, C); const f = junctionFrame(s); return junctionPlan(s, f) } },
    { name: 'Bipolartransistor', make: (U: number, _l: number, T: number) => { const s = evaluateBipolar({ ...BIPOLAR_INITIAL, UBE: 0.5 + U * 0.2, T: 280 + T * 40 }, C); const f = bipolarFrame(s); return bipolarPlan(s, f) } },
    { name: 'Bipolartransistor, normal bis gesättigt und invers', make: (U: number) => { const s = evaluateBipolar({ ...BIPOLAR_INITIAL, UBE: U > 0.6 ? 0 : 0.65, UCE: U > 0.6 ? -0.65 : U > 0.3 ? 0.1 : 5 }, C); const f = bipolarFrame(s); return bipolarPlan(s, f) } },
    { name: 'MOSFET, heiß mit Sperrstrom am Drain, dann in Durchlass', make: (U: number) => { const s = evaluateMosfet({ ...MOSFET_INITIAL, NA: 1e15, T: 450, UDS: U > 0.6 ? -0.5 : 5 * (1 - U) }, C); const f = mosfetFrame(s); return mosfetPlan(s, f) } },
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

describe('Ein Vorgang löst einen laufenden ab', () => {
  // Durchlass → Sperr, mitten im Vorgang weiter auf −4 V: der neue beginnt beim gezeigten Bild
  const c = evaluateJunction({ ...JUNCTION_INITIAL, U: -4 }, C)
  const regionsOf = (s: typeof b) => [
    { key: 'n', u0: 0.5, u1: 1, zone: 2, major0: s.n.major0, minor0: s.n.minor0, minorField: 'p' as const },
    { key: 'p', u0: 0.5, u1: 0, zone: 0, reversed: true, major0: s.p.major0, minor0: s.p.minor0, minorField: 'n' as const },
  ]
  const tr1 = junctionTransient(a, b, C)
  const p1 = makeProcess(junctionFrame(a), junctionFrame(b), b.tauMain, { transient: tr1, regions: regionsOf(b) })
  for (const [name, t] of [
    ['in der Speicherphase', tr1.ts * 0.5],
    ['nach 30 %', p1.duration * 0.3],
    ['im Übergang in den Endzustand', p1.duration * 0.95],
  ] as const) {
    it(`Dichten, Strom und Bänder springen nicht (${name})`, () => {
      const start = transientStart(p1, t)!
      expect(start).toBeDefined()
      const now = shownFrame(p1, t)
      const tr2 = junctionTransient(b, c, C, start)
      const p2 = makeProcess(now, junctionFrame(c), c.tauMain, { transient: tr2, regions: regionsOf(c) })
      // Strom und Spannung am Übergang wie gezeigt
      expectRel(tr2.j[0], shownScalar(p1, 'j', t), 1e-9)
      expect(tr2.uj![0]).toBeCloseTo(tr1.uj ? Number(tr1.uj[Math.round(t / (tr1.times[1] - tr1.times[0]))]) : 0, 1)
      // Dichten im ersten gezeigten Bild wie im letzten des alten Vorgangs (log, höchstens 0,05 Dekaden)
      const first = shownFrame(p2, 0)
      for (const field of ['n', 'p'] as const) {
        let worst = 0
        for (let i = 0; i < now.u.length; i++) worst = Math.max(worst, Math.abs(Math.log10(first[field][i] / now[field][i])))
        expect(worst).toBeLessThan(0.05)
      }
      // die Bänder ebenso
      for (let i = 0; i < now.u.length; i++) expect(Math.abs(first.WL[i] - now.WL[i])).toBeLessThan(1e-6)
    })
  }
  it('auch beim Halbleiter: Licht aus und mitten im Abklingen wieder an', () => {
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
  it('ohne laufenden Vorgang kein Anfang (dann der stationäre Zustand davor)', () => {
    expect(transientStart(p1, p1.duration)).toBeUndefined()
    expect(transientStart(makeProcess(junctionFrame(a), junctionFrame(b), b.tauMain), 0)).toBeUndefined()
  })
})

describe('Ein Vorgang beginnt beim gezeigten Bild, auch wenn sich das Gleichgewicht ändert', () => {
  // wie in sim-root: Parameter davor, der letzte Wechsel (steht bei `at` seiner Dauer oder ist vorbei), der neue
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
    ['pn: T gleitet noch, dann U', junctionUI as SimUI<unknown>, { U: 0.5 }, { T: 400 }, { U: 0.6 }],
    ['pn: U läuft noch, dann T und U zusammen', junctionUI as SimUI<unknown>, { U: 0.5 }, { U: 0.6 }, { U: 0.3, T: 400 }],
    ['pn: T und U zusammen, kälter', junctionUI as SimUI<unknown>, { U: -5, T: 450 }, null, { U: 0, T: 300 }],
    ['pn: T und U zusammen, wärmer', junctionUI as SimUI<unknown>, { U: -5 }, null, { U: 0, T: 450 }],
    ['Halbleiter: T gleitet noch, dann Licht aus', crystalUI as SimUI<unknown>, { light: 0.5 }, { T: 500 }, { light: 0 }],
    ['Halbleiter: T und Licht zusammen', crystalUI as SimUI<unknown>, { light: 0.5 }, null, { light: 0, T: 500 }],
    ['Halbleiter: aus dem Ausfrieren, Licht an', crystalUI as SimUI<unknown>, { T: 50 }, null, { light: 0.5, T: 300 }],
  ]
  for (const [name, ui, before, change, next] of cases)
    it(name, () => {
      const { p1, t, now, start, p2, regions } = run(ui, before, change, next)
      expect(start).toBeDefined()
      expectRel(shownScalar(p2, 'j', 0) || 1e-300, shownScalar(p1, 'j', t) || 1e-300, 1e-9)
      const first = shownFrame(p2, 0)
      const edges = regions.flatMap((r) => (r.zone !== undefined ? [now.zones[r.zone].u0, now.zones[r.zone].u1] : [])).filter((u) => u > 0 && u < 1)
      for (let i = 0; i < now.u.length; i++) {
        // die eine Stützstelle neben dem Rand der RLZ liegt halb in ihr
        if (edges.some((u) => Math.abs(u - now.u[i]) < 1 / (now.u.length - 1))) continue
        for (const f of ['n', 'p'] as const) expect(Math.abs(Math.log10(first[f][i] / now[f][i])), `${f} bei ${now.u[i]}`).toBeLessThan(0.2)
        for (const f of ['WL', 'WFn', 'WFp'] as const) expect(Math.abs(first[f][i] - now[f][i]), `${f} bei ${now.u[i]}`).toBeLessThan(0.02)
      }
      // auch dieser Vorgang ist eine reine Funktion der Zeit: n Schritte vor und zurück, dasselbe Bild
      const clock = new Clock()
      clock.t = p2.duration * 0.2
      const here = shownFrame(p2, clock.t)
      for (const dir of [1, -1] as const) for (let i = 0; i < 25; i++) clock.step(dir, 0.05, 0.05 / (p2.duration * 0.07), 1)
      const back = shownFrame(p2, clock.t)
      for (let i = 0; i < here.u.length; i++) expectRel(back.p[i], here.p[i], 1e-6)
    })
  it('bei gleicher Temperatur bleibt der genaue Anfang', () => {
    expect(run(junctionUI as SimUI<unknown>, { U: 0.5 }, null, { U: 0.6 }).start).toBeUndefined()
    const r = run(junctionUI as SimUI<unknown>, { U: 0.5 }, { U: -5 }, { U: -4 }, 0.3)
    expect(r.start).toEqual(transientStart(r.p1, r.t))
  })
  it('ein wartender Auftrag behält seinen Anfang, bis sich die Temperatur ändert', () => {
    const at = (p: Params) => junctionUI.evaluate({ ...junctionUI.initial, ...p }, C)
    const regions = (p: Params) => junctionUI.stored!.regions(at(p))
    const still = makeProcess(junctionUI.frame(at({ U: 0.5 })), junctionUI.frame(at({ U: 0.5 })), 0)
    const start = { snaps: {}, j: 1 }
    expect(nextStart(still, 0, regions({ U: 0.6 }), regions({ U: 0.7 }), { start })).toBe(start)
    const other = nextStart(still, 0, regions({ U: 0.6 }), regions({ U: 0.7, T: 400 }), { start })
    expect(other).not.toBe(start)
    expect(other!.uj).toBeCloseTo(at({ U: 0.5 }).Uj, 9)
  })
  it('aus der Sperrung heraus keine Speicherphase, auch wenn es kälter wird', () => {
    expect(run(junctionUI as SimUI<unknown>, { U: -5, T: 450 }, null, { U: -1, T: 300 }).tr.ts).toBeNaN()
  })
})

describe('Linse und Lesekopf folgen dem gezeigten Bild', () => {
  it('MOSFET: Querschnitt und Abschnürung gleiten mit der Uhr, der Schnitt gilt sofort', () => {
    const on = evaluateMosfet(MOSFET_INITIAL, C)
    const off = evaluateMosfet({ ...MOSFET_INITIAL, UGS: 0.1 }, C)
    const p = makeProcess(mosfetFrame(on), mosfetFrame(off), on.tauMain)
    const psi = (s: typeof on, t: number) => mosfetUI.readout(s, shownFrame(p, t), 0.5, 'cross')[0].v
    // in der Pause am Anfang steht alles noch wie davor
    expect(psi(off, 0)).toBeCloseTo(on.cross!.psis, 9)
    expect(psi(off, p.duration)).toBe(off.cross!.psis)
    const mid = psi(off, on.tauMain * 0.5)
    expect(mid).toBeLessThan(on.cross!.psis)
    expect(mid).toBeGreaterThan(off.cross!.psis)
    expect(shownScalar(p, 'Eox', 0)).toBeCloseTo(on.Eox, 6)
    // am Schnitt wird nur abgelesen
    const moved = evaluateMosfet({ ...MOSFET_INITIAL, UGS: 0.1, cut: 0.9 }, C)
    expect(psi(moved, 0)).toBeCloseTo(evaluateMosfet({ ...MOSFET_INITIAL, cut: 0.9 }, C).cross!.psis, 9)
  })
  it('Bipolar: das Bild trägt die Ströme der Linse', () => {
    for (const o of [{}, { UBE: 0, UCE: -0.65 }, { type: 'pnp' as const }]) {
      const s = evaluateBipolar({ ...BIPOLAR_INITIAL, ...o }, C)
      const { scalars } = bipolarFrame(s)
      for (const k of ['nE', 'nC', 'pE', 'pC', 'rek', 'genBC', 'E', 'C'] as const) expect(scalars[k]).toBe(s.j[k])
      expect([scalars.UjBE, scalars.UjBC]).toEqual([s.UjBE, s.UjBC])
    }
  })
  it('MOSFET: Knotenregel I_S = I_D + I_B, auch mit Substratdioden', () => {
    for (const o of [{}, { UBS: 0.5, T: 400 }, { UGS: -1, UDS: -0.55, T: 400 }, { UDS: -0.5, type: 'pfet' as const }]) {
      const { ID, IB, IS } = mosfetFrame(evaluateMosfet({ ...MOSFET_INITIAL, ...o }, C)).scalars
      expectRel(ID + IB, IS, 1e-6)
    }
  })
})

describe('Teilchen zeigen das Modell', () => {
  const slots = Array.from({ length: 200 }, (_, i) => i)
  const mean = (a: number[]) => a.reduce((x, y) => x + y, 0) / a.length
  it('Halbleiter: Paare rekombinieren auf der Seite, zu der der Überschuss driftet', () => {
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
      // Elektronen laufen zum Pluspol (links bei U > 0)
      expect(Math.sign(mean(slots.map((k) => legs(k)[0].path[1].u - legs(k)[1].path[1].u)))).toBe(-Math.sign(U))
    }
  })
  it('Schottky: keine Löcher im Metall', () => {
    for (const o of [{ U: 0.3 }, { U: 0.6 }, { U: -5 }, { U: -1, light: 0.5 }]) {
      const s = evaluateJunction({ ...JUNCTION_INITIAL, metal: true, ...o }, C)
      const an = reanchor(null, junctionPlan(s, junctionFrame(s)), 0, true)
      for (let i = 0; i < 300; i++) for (const d of layout(an, i * 0.05).dots) if (d.kind === 'h') expect(d.u, `${d.id} ${JSON.stringify(o)}`).toBeGreaterThan(JUNCTION_AT - 0.02)
    }
  })
  it('Bipolar: invers injiziert der Kollektor, ④ nur an einem gesperrten Übergang', () => {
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
      // invers mit gesperrtem Emitter: ④ an der BE-RLZ
      const deep = plan({ type, UBE: -0.1, UCE: -0.75 })
      const z = deep.f.zones[1]
      expect(deep.get('four')!.legs(1)[0].path[0].u).toBeCloseTo((z.u0 + z.u1) / 2, 9)
    }
    // lange Basis, kurze Lebensdauer: fast alles rekombiniert (nC/nE wäre hier 73)
    const long = plan({ WB: 20e-4, tau0: 10e-9, UBE: -0.1, UCE: -0.75 })
    expect(injection(long.s).alpha).toBeLessThan(0.05)
    expect(mean(slots.map((k) => (long.get('run')!.legs(k).length === 2 ? 1 : 0)))).toBeGreaterThan(0.9)
    expect(bipolarUI.lensHint(long.s, 'densities')).toBe(m.rlzStretched)
    expect(bipolarUI.lensHint(plan({}).s, 'densities')).toBe(m.sideExaggerated)
  })
  it('MOSFET: der Sperrstrom am Drain ist Erzeugung, in Durchlass Rekombination', () => {
    for (const type of ['nfet', 'pfet'] as const) {
      const s = evaluateMosfet({ ...MOSFET_INITIAL, type, T: 450, NA: 1e15, UDS: 5 }, C)
      const { streams } = mosfetPlan(s, mosfetFrame(s))
      expect(streams.find((q) => q.id === 'diode')).toBeUndefined()
      const gen = streams.find((q) => q.id === 'diodeGen')!
      expect(gen.genAt).toBe(true)
      const [car, sub] = gen.legs(3)
      expect(car.path[0]).toEqual(sub.path[0])
      expect([car.kind, sub.kind]).toEqual(type === 'nfet' ? ['e', 'h'] : ['h', 'e'])
      // der Ladungsträger der Wanne in den Drain, der andere zum Substratkontakt
      expect(car.path.at(-1)!.u).toBeGreaterThan(1 - WELL)
      expect(sub.path.at(-1)!.v).toBe(1)
      const fwd = evaluateMosfet({ ...MOSFET_INITIAL, type, T: 400, UGS: -1, UDS: -0.55 }, C)
      const ids = mosfetPlan(fwd, mosfetFrame(fwd)).streams.map((q) => q.id)
      expect(ids).toContain('diode')
      expect(ids).not.toContain('diodeGen')
    }
  })
  it('ruhende Teilchen stehen gleichmäßig: keine Lücke wie eine Raumladungszone', () => {
    let sum = 0
    let count = 0
    for (let seed = 1; seed <= 300; seed++)
      for (const n of [6, 9, 12, 16]) {
        const u = Array.from({ length: n }, (_, k) => home(seed * 7919, k).a).sort((x, y) => x - y)
        const gaps = u.map((x, i) => (i ? x - u[i - 1] : x)).concat(1 - u[n - 1])
        sum += Math.max(...gaps) * n
        count++
      }
    // größte Lücke in mittleren Abständen: der reine Zufall gäbe etwa 2,5 bis 3
    expect(sum / count).toBeLessThan(2)
  })
})

describe('Halbleiter an der Eigenleitungsschwelle', () => {
  it('auch wenn die Kompensation den Typ wechselt, verschwindet kein Teilchen sichtbar mitten im Stab', () => {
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
        // die Mengen; Ströme haben ihre eigenen Regeln (oben)
        const jumps = [...prev.filter((d) => !seen(next, d)), ...next.filter((d) => !seen(prev, d))].filter((d) => /^[eh]:/.test(d.id) && d.u > 0.04 && d.u < 0.96)
        for (const d of jumps) expect(d.alpha, `${d.id} bei ${d.u.toFixed(2)}, ${(i / 100).toFixed(2)} s`).toBeLessThan(0.3)
        for (const d of next) {
          const p = prev.find((q) => q.id === d.id)
          if (p) expect(Math.abs(d.alpha - p.alpha), `${d.id} ${(i / 100).toFixed(2)} s`).toBeLessThan(0.35)
        }
        prev = next
      }
    }
  })
  it('die Minoritäten gleiten zu ihren neuen Plätzen, auch beim Ziehen über die Schwelle hin und her', () => {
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

describe('Quasi-Fermi-Niveaus während eines Vorgangs', () => {
  // wie in sim-root; `cut`: bei diesem Anteil des ersten Vorgangs löst der zweite ihn ab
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
  const pn = junctionUI as SimUI<unknown>
  const bar = crystalUI as SimUI<unknown>
  const cases: [string, SimUI<unknown>, Params, Params[], number?][] = [
    ['pn: heiß und schwach dotiert, weiter in Sperrung', pn, { material: 'Ge', T: 450, U: -1 }, [{ U: -2 }]],
    ['pn: heiß in die Sperrung', pn, { material: 'Ge', T: 450, U: 0 }, [{ U: -1 }]],
    ['pn: wärmer und in die Sperrung', pn, { material: 'Ge', U: 0 }, [{ T: 400, U: -0.5 }]],
    ['pn: wird noch wärmer, dann U', pn, { material: 'Ge', U: -1 }, [{ T: 450 }, { U: -1.1 }], 0.3],
    ['Halbleiter: bis in die Eigenleitung, Licht an', bar, {}, [{ T: 800, light: 0.8 }]],
    ['Halbleiter: schwach dotiert, Licht an', bar, { ND: 1e14 }, [{ T: 600, light: 0.8 }]],
    ['Halbleiter: bis ins Ausfrieren, Licht aus', bar, { ND: 1e14, T: 650, tau0: 1e-8, light: 0.3 }, [{ T: 50, light: 0 }]],
    ['Halbleiter: undotiert, wärmer und mehr Licht', bar, { material: 'GaAs', ND: 0, T: 400, light: 0.3 }, [{ T: 800, light: 1 }]],
    ['Halbleiter: undotiert und heiß, Licht an', bar, { ND: 0, T: 700 }, [{ light: 0.3 }]],
    ['Halbleiter: GaN aus dem Ausfrieren, Licht an', bar, { material: 'GaN', ND: 1e14, T: 50, hnu: 3.6 }, [{ T: 650, light: 1 }]],
  ]
  for (const [name, ui, before, changes, cut] of cases)
    it(`bleiben zwischen beiden Zuständen (${name})`, () => {
      const p = chain(ui, before, changes, cut)
      expect(p.transient).not.toBeNull()
      for (const f of ['WFn', 'WFp'] as const) {
        const lo = Math.min(...p.from[f], ...p.to[f])
        const hi = Math.max(...p.from[f], ...p.to[f])
        for (const k of [0, 0.001, 0.01, 0.05, 0.15, 0.3, 0.5, 0.7, 0.9, 0.97]) {
          const shown = shownFrame(p, k * p.duration)[f]
          expect(Math.min(...shown), `${f} bei ${k}`).toBeGreaterThan(lo - 0.5)
          expect(Math.max(...shown), `${f} bei ${k}`).toBeLessThan(hi + 0.5)
        }
      }
    })
})

describe('Steigt die Spannung am Übergang', () => {
  const step = (before: Params, after: Params) => {
    const [a, b] = [before, after].map((p) => junctionUI.evaluate({ ...junctionUI.initial, ...p }, C))
    const tr = computeStored({ sim: 'junction', from: a.params, to: b.params, constants: C })!
    return makeProcess(junctionUI.frame(a), junctionUI.frame(b), junctionUI.tauMain(b), { transient: tr, regions: junctionUI.stored!.regions(b) })
  }
  it('stürzt kein Quasi-Fermi-Niveau aus dem Bereich beider Zustände', () => {
    for (const [before, after] of [[{ U: 0 }, { U: 0.5 }], [{ U: -5 }, { U: 0.6 }], [{ material: 'GaAs', U: 0 }, { material: 'GaAs', U: 1 }], [{ material: 'GaN', U: 0 }, { material: 'GaN', U: 2.6 }]] as Params[][]) {
      const p = step(before, after)
      for (const f of ['WFn', 'WFp'] as const) {
        const lo = Math.min(...p.from[f], ...p.to[f])
        const hi = Math.max(...p.from[f], ...p.to[f])
        for (const k of [0, 0.001, 0.01, 0.05, 0.15, 0.3, 0.5, 0.7, 0.9, 0.97]) {
          const shown = shownFrame(p, k * p.duration)[f]
          expect(Math.min(...shown), `${f} ${JSON.stringify(after)} bei ${k}`).toBeGreaterThan(lo - 0.1)
          expect(Math.max(...shown), `${f} ${JSON.stringify(after)} bei ${k}`).toBeLessThan(hi + 0.1)
        }
      }
    }
  })
  // hinunter zählt: hinauf hielte auch der neue Vorgang die Dichte am gleitenden Bild fest
  it.each([0.6, 0.3, -1])('beginnt ein Vorgang, der ihn ablöst, bei der gezeigten Dichte (dann U = %d V)', (U) => {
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
      for (const f of ['n', 'p'] as const) expect(Math.abs(Math.log10(first[f][i] / now[f][i])), `${f} bei ${now.u[i]}`).toBeLessThan(0.1)
    }
  })
})

describe('Licht', () => {
  it('am pn-Übergang entsteht die Dichte im Lichtkegel, auch wenn der Photostrom U_j um einige mV hebt', () => {
    const [a, b] = [{ U: 0 }, { U: 0, light: 1 }].map((p) => junctionUI.evaluate({ ...junctionUI.initial, ...p }, C))
    expect(b.Uj).toBeGreaterThan(a.Uj + 1e-3)
    const tr = computeStored({ sim: 'junction', from: a.params, to: b.params, constants: C })!
    const p = makeProcess(junctionUI.frame(a), junctionUI.frame(b), junctionUI.tauMain(b), { transient: tr, regions: junctionUI.stored!.regions(b) })
    const f = shownFrame(p, 0.05 * p.duration)
    const i = Math.round(0.9 * f.zones[0].u1 * (f.u.length - 1))
    expect(f.n[i] / p.to.n[i]).toBeGreaterThan(0.1)
  })
  it('Halbleiter: geht es aus, während U noch steigt, fließt j nie rückwärts', () => {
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

describe('Wandert ein Rand, bleibt das Bild an ihm gerade', () => {
  it('neben der RLZ sind Bänder und Potential eben, wie Feld und Ladung', () => {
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
            expect(Math.max(...v) - Math.min(...v), `${key} in ${z.kind} bei ${k}`).toBeLessThan(1e-9)
          }
        }
      }
  })
  it('am Anfang und Ende dasselbe Bild wie davor und danach', () => {
    const [x, y] = [junctionFrame(a), junctionFrame(b)]
    for (const [k, end] of [[1e-9, x], [1 - 1e-9, y]] as const) {
      const f = lerpFrame(x, y, k)
      for (const key of ['WL', 'WFn', 'WFp', 'phi'] as const) f[key].forEach((v, i) => expect(Math.abs(v - end[key][i])).toBeLessThan(1e-6))
    }
  })
})

describe('Bauelement und Linse zeigen denselben Augenblick', () => {
  /** Zeichenfläche, die nur mitschreibt */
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
    it(`zu Beginn alles wie davor (${ui.sim} ${JSON.stringify(before)} → ${JSON.stringify(change)})`, () => {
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
  it('Leuchten: beim Überblenden gleich das des neuen Bauelements, sonst wie im Bild', () => {
    const of = (o: Partial<Params>) => evaluateJunction({ ...JUNCTION_INITIAL, ND: 1e16, U: 1.2, ...o } as typeof JUNCTION_INITIAL, C)
    const [from, to] = [of({ material: 'GaAs' }), of({ material: 'GaN' })]
    const p = makeProcess(junctionFrame(from), junctionFrame(to), 0, { crossfade: true })
    p.duration = 1
    const glows = (frame: ReturnType<typeof junctionFrame>, s: typeof to, fade: number) =>
      record((ctx) => junctionUI.drawDevice({ ctx, pal, W, H, frame, dots: [], flashes: [], readhead: null, fade }, s, {})).some((c) => c.startsWith('createRadialGradient'))
    expect(glows(junctionFrame(from), from, 1)).toBe(true)
    expect(glows(shownFrame(p, 0.3), to, 0.5)).toBe(false)
  })

  it('Teilchen: Majoritäten bleiben im Gebiet des gezeigten Bildes, auch während der Speicherladung', () => {
    const [on, off] = [evaluateJunction({ ...JUNCTION_INITIAL, U: 0.6 }, C), evaluateJunction({ ...JUNCTION_INITIAL, U: -5 }, C)]
    const [from, to] = [junctionFrame(on), junctionFrame(off)]
    const an = reanchor(reanchor(null, junctionPlan(on, from), 0), junctionPlan(off, to), 5)
    for (const k of [0, 0.5, 1]) {
      const { zones } = lerpFrame(from, to, k)
      for (const phase of [5, 5.5, 8])
        for (const d of layout(an, phase, zones).dots) {
          if (d.id.startsWith('nE') && !d.edge) expect(d.u, `${d.id} bei ${k}, ${phase}`).toBeGreaterThan(zones[2].u0 - 0.01)
          if (d.id.startsWith('pH') && !d.edge) expect(d.u, `${d.id} bei ${k}, ${phase}`).toBeLessThan(zones[0].u1 + 0.01)
        }
    }
  })

  it('was ein Punkt bedeutet, gilt für die Punkte, die dastehen', () => {
    const at = (T: number) => {
      const s = evaluateCrystal({ ...CRYSTAL_INITIAL, ND: 1e14, T }, C)
      return crystalPlan(s, crystalFrame(s))
    }
    const an = reanchor(reanchor(null, at(300), 0), at(700), 5)
    const holes = (phase: number) => layout(an, phase).dots.filter((d) => d.id.startsWith('h:')).length
    // in der Pause stehen noch die Punkte von 300 K, später die von 700 K
    for (const phase of [5, 8]) expect(Math.ceil(mostDots(an, 'h', phase)!.count)).toBe(holes(phase))
    expect(holes(8)).toBeGreaterThan(holes(5))
  })

  it('der Titel einer Zeile liegt unter ihrer Kurve: auf dem Telefon verdeckte er die Spitze am Emitter', () => {
    const s = evaluateBipolar(BIPOLAR_INITIAL, C)
    const calls = record((ctx) => bipolarUI.drawLens({ ctx, pal, W: 334, H: 176, lens: 'field', frame: bipolarFrame(s), shadows: [], dots: [], readhead: null }, s))
    const title = calls.findLastIndex((q) => q.startsWith('fillText') && q.includes('E in'))
    expect(title).toBeGreaterThan(0)
    expect(calls.indexOf('strokeStyle=field')).toBeGreaterThan(title)
    // ebenso die Kanalladung längs des Kanals
    const mos = evaluateMosfet(MOSFET_INITIAL, C)
    const along = record((ctx) => mosfetUI.drawLens({ ctx, pal, W: 334, H: 96, lens: 'along', frame: mosfetFrame(mos), shadows: [], dots: [], readhead: null }, mos))
    const charge = along.findLastIndex((q) => q.startsWith('fillText') && q.includes(' in As/cm'))
    expect(charge).toBeGreaterThan(0)
    expect(along.indexOf('strokeStyle=el')).toBeGreaterThan(charge)
  })
})
