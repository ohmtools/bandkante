export type Kind = 'e' | 'h'

/** u over the width, v over the height (0 at the top), both 0 to 1 */
export type Pt = { u: number; v: number }

/** Carriers that jitter in place and may drift. New ones come by `enter`, a falling number leaves the same way */
export type Population = {
  id: string
  kind: Kind
  u0: number
  u1: number
  v0: number
  v1: number
  /** region of the frame between whose shown edges the population stays (`layout`) */
  zone?: number
  /** fractional during a change */
  count: number
  /** widths per second of particle time */
  drift: number
  enter: 'left' | 'right' | 'pair' | 'ion'
  /** contact where new ones enter, instead of the edge of the area */
  from?: Pt
  /** both sides of a pair share it, so they have the same places */
  seed?: number
}

export type Leg = { kind: Kind; path: Pt[]; wiggle: number }

/** Particles that walk a path from start to end: created there as a pair (`genAt`), ending in recombination (`recAt`) */
export type Stream = {
  id: string
  count: number
  /** passes per second of particle time */
  rate: number
  legs: (slot: number) => Leg[]
  genAt?: boolean
  /** as a function where only some passes end in recombination */
  recAt?: boolean | ((slot: number) => boolean)
}

export type Plan = { pops: Population[]; streams: Stream[] }

export type Dot = {
  id: string
  kind: Kind
  u: number
  v: number
  alpha: number
  edge?: 'contact' | 'pair' | 'ion' | 'rec'
}

export type Flash = { u: number; v: number; kind: 'gen' | 'rec'; age: number }

function hash(n: number): number {
  let x = Math.imul(n ^ 0x9e3779b9, 0x85ebca6b)
  x = Math.imul(x ^ (x >>> 13), 0xc2b2ae35)
  x ^= x >>> 16
  return (x >>> 0) / 4294967296
}

function strHash(s: string): number {
  let h = 2166136261
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619)
  return h >>> 0
}

/** Evenly spread places with some scatter: the golden ratio sequence over the width (the bands show only that), a second one out of step with it over the height */
export function home(seed: number, k: number): { a: number; b: number } {
  const a = (hash(seed) + k * 0.6180339887 + 0.04 * hash(seed + k * 7919)) % 1
  const b = 0.05 + 0.9 * ((hash(seed + 1) + k * 0.569840291 + 0.04 * hash(seed + k * 104729 + 1)) % 1)
  return { a, b }
}

function jitter(seed: number, t: number, amp: number): { du: number; dv: number } {
  const p1 = 1.9 + 1.5 * hash(seed + 11)
  const p2 = 1.9 + 1.5 * hash(seed + 23)
  const f1 = hash(seed + 31) * Math.PI * 2
  const f2 = hash(seed + 47) * Math.PI * 2
  const w1 = (Math.PI * 2) / p1
  const w2 = (Math.PI * 2) / p2
  return {
    du: amp * (0.6 * Math.sin(w1 * t + f1) + 0.4 * Math.sin(w2 * 1.37 * t + f2)),
    dv: amp * 1.6 * (0.6 * Math.cos(w2 * t + f2) + 0.4 * Math.sin(w1 * 1.21 * t + f1)),
  }
}

const easeInOut = (x: number) => (x < 0.5 ? 2 * x * x : 1 - (-2 * x + 2) ** 2 / 2)

function along(path: Pt[], s: number): Pt {
  if (path.length === 1) return path[0]
  const lens: number[] = []
  let total = 0
  for (let i = 1; i < path.length; i++) {
    const d = Math.hypot(path[i].u - path[i - 1].u, (path[i].v - path[i - 1].v) * 0.3)
    lens.push(d)
    total += d
  }
  let target = Math.min(1, Math.max(0, s)) * total
  for (let i = 0; i < lens.length; i++) {
    if (target <= lens[i] || i === lens.length - 1) {
      const f = lens[i] > 0 ? target / lens[i] : 0
      return { u: path[i].u + (path[i + 1].u - path[i].u) * f, v: path[i].v + (path[i + 1].v - path[i].v) * f }
    }
    target -= lens[i]
  }
  return path[path.length - 1]
}

/** Fixed number, path and rate from `pos` on: passes that began in an epoch finish in it */
export type Epoch = { phase: number; pos: number; rate: number; count: number; stream: Stream | null }

export type Anchor = { epochs: Epoch[] }

export type Anchored = {
  plan: Plan
  anchors: Record<string, Anchor>
  /** streams that are gone: their running passes still finish */
  ghosts: Stream[]
  /** pairs that came or left before the last change: their flashes still finish */
  events: PairEvent[]
  /** state before the change, to glide from; `seedFrom` and `enterFrom` (since `seedPhase`): places and way of entering */
  pops: Record<
    string,
    {
      phase: number
      pos: number
      rate: number
      from: number
      u0: number
      u1: number
      v0: number
      v1: number
      seedFrom?: number
      enterFrom?: Population['enter']
      seedPhase?: number
    }
  >
}

type PairEvent = Pt & { kind: Flash['kind']; phase: number }

const RAMP = 2
/** Every flash lasts as long, in seconds of particle time */
export const FLASH = 0.5

function posOf(a: Anchor | undefined, rate: number, phase: number): number {
  const e = a?.epochs[a.epochs.length - 1]
  if (!e) return rate * phase
  return e.pos + e.rate * (phase - e.phase)
}

/** `instant` (reduced motion): the new plan holds at once instead of gliding in */
export function reanchor(prev: Anchored | null, plan: Plan, phase: number, instant = false): Anchored {
  const anchors: Record<string, Anchor> = {}
  const old = prev?.anchors ?? {}
  const ghosts: Stream[] = []
  const add = (id: string, st: Stream | null, count: number, rate: number) => {
    const a = instant ? undefined : old[id]
    const pos = posOf(old[id], rate, phase)
    const keep = (a?.epochs ?? []).filter((_e, i, arr) => i === arr.length - 1 || (arr[i + 1]?.pos ?? pos) > pos - 1.01)
    while (keep.length > 0 && Math.abs(keep[keep.length - 1].pos - pos) < 1e-9) keep.pop()
    const start: Epoch[] = a ? keep : [{ phase, pos: pos - 2, rate, count: instant ? count : 0, stream: st }]
    anchors[id] = { epochs: [...start, { phase, pos, rate, count, stream: st }] }
  }
  for (const s of plan.streams) add(s.id, s, s.count, s.rate)
  if (prev && !instant) {
    for (const st of [...prev.plan.streams, ...prev.ghosts]) {
      if (plan.streams.some((s) => s.id === st.id) || ghosts.some((g) => g.id === st.id)) continue
      const a = old[st.id]
      const last = a?.epochs[a.epochs.length - 1]
      if (!a || !last) continue
      if (posOf(a, last.rate, phase) - last.pos > 1.01 && last.count === 0) continue
      add(st.id, st, 0, last.rate)
      ghosts.push({ ...st, count: 0 })
    }
  }
  const pops: Anchored['pops'] = {}
  for (const p of plan.pops) {
    const o = prev?.pops[p.id]
    const before = prev?.plan.pops.find((q) => q.id === p.id)
    const pos = o ? o.pos + o.rate * (phase - o.phase) : p.drift * phase
    const g = before && o && !instant ? popGeometry(o, before, phase) : p
    const from = before && o && !instant ? popCount(o, before.count, phase) : p.count
    const seed = p.seed ?? strHash(p.id)
    const cfg = { seed, enter: p.enter }
    const cfgBefore = before ? { seed: before.seed ?? strHash(before.id), enter: before.enter } : cfg
    const same = (x: { seed?: number; enter?: Population['enter'] }, y: { seed?: number; enter?: Population['enter'] }) => x.seed === y.seed && x.enter === y.enter
    let seedFrom: number | undefined
    let enterFrom: Population['enter'] | undefined
    let seedPhase: number | undefined
    if (o && before && !instant) {
      const r = o.seedPhase !== undefined ? Math.min(1, Math.max(0, (phase - o.seedPhase) / RAMP)) : 1
      const was = { seed: o.seedFrom, enter: o.enterFrom }
      if (!same(cfgBefore, cfg) && o.seedFrom !== undefined && same(was, cfg) && r < 1) {
        // back before the glide was done: smoothstep is symmetric, 1 − e(r) = e(1 − r)
        seedFrom = cfgBefore.seed
        enterFrom = cfgBefore.enter
        seedPhase = phase - (1 - r) * RAMP
      } else if (!same(cfgBefore, cfg)) {
        seedFrom = cfgBefore.seed
        enterFrom = cfgBefore.enter
        seedPhase = phase
      } else if (o.seedFrom !== undefined && o.seedPhase !== undefined && !same(was, cfg) && r < 1) {
        seedFrom = o.seedFrom
        enterFrom = o.enterFrom
        seedPhase = o.seedPhase
      }
    }
    pops[p.id] = { phase, pos, rate: p.drift, from, u0: g.u0, u1: g.u1, v0: g.v0, v1: g.v1, seedFrom, enterFrom, seedPhase }
  }
  const events = prev && !instant ? pairEvents(prev).filter((x) => x.phase <= phase && phase - x.phase < FLASH) : []
  return { plan, anchors, ghosts, events, pops }
}

function popCount(o: { phase: number; from: number }, count: number, phase: number): number {
  const r = Math.min(1, Math.max(0, (phase - o.phase) / RAMP))
  const e = r * r * (3 - 2 * r)
  return o.from + (count - o.from) * e
}

/** When the changing number passes particle `k`, which then comes or is gone; null if it does not */
function passedAt(o: { phase: number; from: number }, count: number, k: number): number | null {
  if (k < Math.min(o.from, count) || k >= Math.max(o.from, count)) return null
  const e = (k - o.from) / (count - o.from)
  return o.phase + RAMP * (0.5 - Math.sin(Math.asin(1 - 2 * e) / 3))
}

/** Where and when the pairs of the populations are created or meet as their number changes */
function pairEvents(an: Anchored): PairEvent[] {
  const out = [...an.events]
  const pairs = an.plan.pops.filter((p) => p.enter === 'pair' && an.pops[p.id].seedFrom === undefined)
  for (const p of pairs) {
    const partner = pairs.find((q) => q.kind === 'h' && q.seed === p.seed)
    if (p.kind !== 'e' || p.seed === undefined || !partner) continue
    const o = an.pops[p.id]
    const kind = p.count > o.from ? 'gen' : 'rec'
    for (let k = Math.ceil(Math.min(o.from, p.count)); k < Math.max(o.from, p.count); k++) {
      const own = passedAt(o, p.count, k)
      const other = passedAt(an.pops[partner.id], partner.count, k)
      if (own === null || other === null) continue
      const phase = kind === 'gen' ? Math.min(own, other) : Math.max(own, other)
      const h = home(p.seed, k)
      const g = popGeometry(o, p, phase)
      const a = h.a + o.pos + o.rate * (phase - o.phase)
      out.push({ u: g.u0 + (g.u1 - g.u0) * (a - Math.floor(a)), v: g.v0 + (g.v1 - g.v0) * h.b, kind, phase })
    }
  }
  return out
}

function popGeometry(
  o: { phase: number; u0: number; u1: number; v0: number; v1: number },
  p: { u0: number; u1: number; v0: number; v1: number },
  phase: number,
) {
  const r = Math.min(1, Math.max(0, (phase - o.phase) / RAMP))
  const e = r * r * (3 - 2 * r)
  return {
    u0: o.u0 + (p.u0 - o.u0) * e,
    u1: o.u1 + (p.u1 - o.u1) * e,
    v0: o.v0 + (p.v0 - o.v0) * e,
    v1: o.v1 + (p.v1 - o.v1) * e,
  }
}

function epochAt(a: Anchor | undefined, pos: number): Epoch | undefined {
  if (!a) return undefined
  let found = a.epochs[0]
  for (const e of a.epochs) if (e.pos <= pos + 1e-12) found = e
  return found
}

/** as it stands at the particle time `phase` */
export function mostDots(an: Anchored, kind: Kind, phase: number): { pop: Population; count: number } | null {
  let best: { pop: Population; count: number } | null = null
  for (const pop of an.plan.pops) {
    if (pop.kind !== kind) continue
    const count = popCount(an.pops[pop.id], pop.count, phase)
    if (count > (best?.count ?? 0)) best = { pop, count }
  }
  return best
}

export function settling(an: Anchored, phase: number): boolean {
  return an.plan.pops.some((p) => an.pops[p.id].from !== p.count && phase - an.pops[p.id].phase < RAMP)
}

/** With the regions of the shown frame (`zones`) the populations follow their edges, or majorities would stand in a depletion zone that is already wider, or leave one that is still narrow (stored charge) */
export function layout(an: Anchored, phase: number, zones?: readonly { u0: number; u1: number }[], jitterAmp = 0.006) {
  const { plan, anchors } = an
  const dots: Dot[] = []
  const flashes: Flash[] = pairEvents(an)
    .map(({ u, v, kind, phase: at }): Flash => ({ u, v, kind, age: (phase - at) / FLASH }))
    .filter((f) => f.age >= 0 && f.age < 1)
  for (const p of plan.pops) {
    const seed = p.seed ?? strHash(p.id)
    const o = an.pops[p.id]
    const count = o ? popCount(o, p.count, phase) : p.count
    const n = Math.ceil(count)
    const shift = o ? o.pos + o.rate * (phase - o.phase) : p.drift * phase
    const geo = o ? popGeometry(o, p, phase) : { ...p }
    const zone = p.zone !== undefined ? zones?.[p.zone] : undefined
    if (zone) {
      // at the contacts, the margin of the plan
      geo.u0 = Math.max(0.01, zone.u0)
      geo.u1 = Math.min(0.99, zone.u1)
    }
    const span = geo.u1 - geo.u0
    const sr = o?.seedFrom !== undefined && o.seedPhase !== undefined ? Math.min(1, Math.max(0, (phase - o.seedPhase) / RAMP)) : 1
    const se = sr * sr * (3 - 2 * sr)
    for (let k = 0; k < n; k++) {
      const pres = Math.min(1, Math.max(0, count - k))
      if (pres <= 0) continue
      const h = home(seed, k)
      const j = jitter(seed + k * 131, phase, jitterAmp)
      if (se < 1 && o?.seedFrom !== undefined) {
        const h0 = home(o.seedFrom, k)
        const j0 = jitter(o.seedFrom + k * 131, phase, jitterAmp)
        h.a = h0.a + (h.a - h0.a) * se
        h.b = h0.b + (h.b - h0.b) * se
        j.du = j0.du + (j.du - j0.du) * se
        j.dv = j0.dv + (j.dv - j0.dv) * se
      }
      const raw = h.a + shift
      const lap = Math.floor(raw)
      const a = raw - lap
      const hu = geo.u0 + span * a
      const hv = geo.v0 + (geo.v1 - geo.v0) * h.b
      const place = (enter: Population['enter']) => {
        let u = hu + j.du
        let v = hv + j.dv
        let edge: Dot['edge']
        let alpha = 1
        if (pres < 1) {
          const e = easeInOut(pres)
          if (p.from) {
            u = p.from.u + (u - p.from.u) * e
            v = p.from.v + (v - p.from.v) * e
            edge = pres < 0.05 ? 'contact' : undefined
          } else if (enter === 'left' || enter === 'right') {
            const cu = enter === 'left' ? geo.u0 : geo.u1
            u = cu + (u - cu) * e
            edge = pres < 0.05 ? 'contact' : undefined
          } else if (enter === 'pair') {
            const off = (p.kind === 'e' ? 1 : -1) * 0.012 * e
            u = hu + off + j.du * e
            v = hv + j.dv * e
            edge = 'pair'
          } else {
            u = hu + j.du * e
            v = hv + j.dv * e
            alpha = e
            edge = 'ion'
          }
        } else if (p.drift !== 0) {
          if (a < 0.03 || a > 0.97) edge = 'contact'
        }
        if (enter === 'pair' && pres >= 1) u += (p.kind === 'e' ? 1 : -1) * 0.012
        return { u, v, edge, alpha }
      }
      const here = place(p.enter)
      let { u, v, alpha } = here
      const edge = here.edge
      if (se < 1 && o?.enterFrom !== undefined && o.enterFrom !== p.enter) {
        const was = place(o.enterFrom)
        u = was.u + (u - was.u) * se
        v = was.v + (v - was.v) * se
        // whoever leaves or comes meanwhile stands between both places, often in the middle of the picture: it fades with its presence
        const mid = Math.min(1, sr / 0.1, (1 - sr) / 0.1)
        alpha = (was.alpha + (alpha - was.alpha) * se) * (1 - mid * (1 - Math.min(1, pres / 0.25)))
      }
      const inside = p.from && pres < 1
      dots.push({
        id: `${p.id}:${k}:${lap}`,
        kind: p.kind,
        u: inside ? clamp(u, 0, 1) : clamp(u, geo.u0, geo.u1),
        v: clamp(v, 0.04, 0.96),
        alpha,
        edge,
      })
    }
  }
  for (const s of [...plan.streams, ...an.ghosts]) {
    const anc = anchors[s.id]
    const pos = posOf(anc, s.rate, phase)
    const maxCount = Math.max(s.count, ...(anc?.epochs.map((e) => e.count) ?? [0]))
    const n = Math.ceil(maxCount)
    for (let m = 0; m < n; m++) {
      const off = hash(strHash(s.id) + m * 977)
      const x = pos + off
      const cycle = Math.floor(x)
      const t = x - cycle
      const ep = epochAt(anc, cycle - off)
      const count = ep ? ep.count : s.count
      const stream = ep?.stream ?? s
      const pres = Math.min(1, Math.max(0, count - m))
      if (pres <= 0) continue
      if (pres < 1 && hash(cycle * 31 + m) > pres) continue
      const slot = m * 1000 + (((cycle % 1000) + 1000) % 1000)
      const legs = stream.legs(slot)
      const recombines = typeof stream.recAt === 'function' ? stream.recAt(slot) : stream.recAt
      const flash = FLASH * s.rate
      // the partners meet early enough for the flash to end with the pass
      const way = recombines ? t / (1 - flash) : t
      for (let li = 0; li < legs.length && way < 1; li++) {
        const leg = legs[li]
        const p = along(leg.path, way)
        const w = leg.wiggle ? jitter(strHash(s.id) + m * 17 + li, phase * 3, leg.wiggle) : { du: 0, dv: 0 }
        const edge: Dot['edge'] =
          way < 0.04 ? (stream.genAt ? 'pair' : 'contact') : way > 0.96 ? (recombines ? 'rec' : 'contact') : undefined
        dots.push({
          id: `${s.id}:${m}:${cycle}:${li}`,
          kind: leg.kind,
          u: p.u + w.du * Math.sin(Math.PI * way),
          v: clamp(p.v + w.dv * Math.sin(Math.PI * way), 0.04, 0.96),
          alpha: 1,
          edge,
        })
      }
      const first = legs[0]?.path
      if (stream.genAt && first && t < flash) flashes.push({ ...first[0], kind: 'gen', age: t / flash })
      if (recombines && first && way >= 1) flashes.push({ ...first[first.length - 1], kind: 'rec', age: 1 - (1 - t) / flash })
    }
  }
  return { dots, flashes }
}

function clamp(x: number, a: number, b: number): number {
  return x < a ? a : x > b ? b : x
}

/** Logarithmic, because majorities and minorities differ by up to 10¹²: 10¹⁰ → 3, 10¹⁶ → 13, 10¹⁹ → 18 per unit of area */
export function dotsFor(density: number, area: number, minimum = 1): number {
  if (!(density > 0)) return 0
  const lg = Math.log10(density)
  const n = Math.max(minimum, Math.min(40, (lg - 8) * 1.6)) * area
  return Math.max(minimum, n)
}
