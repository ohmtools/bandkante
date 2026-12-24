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
  /** population with whose carriers these are created and recombine as pairs */
  partner?: string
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

/** Partners with the same places stand side by side */
const beside = (p: Population) => (p.enter !== 'pair' ? 0 : p.kind === 'e' ? 0.012 : -0.012)

const smooth = (x: number) => {
  const r = clamp(x, 0, 1)
  return r * r * (3 - 2 * r)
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
  phase: number
  /** what held until then, for steps back across the change */
  before?: Anchored
  anchors: Record<string, Anchor>
  /** streams that are gone: their running passes still finish */
  ghosts: Stream[]
  events: PairEvent[]
  /** state before the change, to glide from */
  pops: Record<string, Before>
}

type Before = {
  phase: number
  pos: number
  rate: number
  from: number
  u0: number
  u1: number
  v0: number
  v1: number
  /** only with a `partner`: a whole number of them, each comes and goes on its own */
  carriers?: Carrier[]
}

type Carrier = {
  id: number
  /** number of its home: those that stay have 0 to n − 1, one that leaves may share it with the next */
  k: number
  /** what keeps it from there: `a` in widths of the area with its laps, `u`, `v` and alpha as drawn */
  glide?: { a: number; u: number; v: number; alpha: number; phase: number; time: number }
  born?: { phase: number; edge: Dot['edge'] }
  /** there since `RUN` before `phase` it runs towards u, v, on the lap it was on */
  gone?: Pt & { phase: number; edge: Dot['edge']; lap: number; alpha: number }
}

/** Where and when both partners are created or meet. `lone`: the number of its dots stays the same (they follow the logarithm), so it leaves to the contact at `u` or comes from there */
type PairEvent = Pt & { kind: Flash['kind']; phase: number; lone?: { kind: Kind; u: number } }

const JITTER = 0.006
const RAMP = 2
/** How long partners run towards each other or apart */
const RUN = RAMP / 2
/** Every flash lasts as long, in seconds of particle time */
export const FLASH = 0.5

function posOf(a: Anchor | undefined, rate: number, phase: number): number {
  const e = a?.epochs[a.epochs.length - 1]
  if (!e) return rate * phase
  return e.pos + e.rate * (phase - e.phase)
}

const heldAt = (an: Anchored, phase: number): Anchored => (an.before && phase < an.phase ? heldAt(an.before, phase) : an)

const recent = (an: Anchored | undefined, phase: number): Anchored | undefined => an && { ...an, before: an.phase > phase - RAMP ? recent(an.before, phase) : undefined }

/** `instant` (reduced motion): the new plan holds at once instead of gliding in */
export function reanchor(last: Anchored | null, plan: Plan, phase: number, instant = false): Anchored {
  const prev = last && heldAt(last, phase)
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
    const glides = prev && before && o && !instant
    const g = glides ? popGeometry(o, before, phase) : p
    const now: Before = { phase, pos, rate: p.drift, from: glides ? shownCount(prev, before, phase) : p.count, u0: g.u0, u1: g.u1, v0: g.v0, v1: g.v1 }
    if (p.partner) now.carriers = glides && o.carriers ? o.carriers.flatMap((c) => carryOver(c, [before, o], [p, now], phase)) : Array.from({ length: Math.ceil(p.count) }, (_, k) => ({ id: k, k }))
    pops[p.id] = now
  }
  const before = instant || !prev ? undefined : recent(prev.phase < phase ? prev : prev.before, phase)
  const an: Anchored = { plan, phase, before, anchors, ghosts, events: [], pops }
  if (prev && !instant) followInPairs(prev, an, phase)
  return an
}

const begun = (x: { phase: number }, rec: boolean, phase: number) => (rec ? x.phase - RUN < phase : x.phase <= phase)
const over = (x: { phase: number }, phase: number) => x.phase + RUN <= phase

/** The carrier under the new plan, where it stands now: what has not begun is off, what is over is forgotten */
function carryOver(c: Carrier, [p, o]: [Population, Before], [q, now]: [Population, Before], phase: number): Carrier[] {
  if ((c.born && !begun(c.born, false, phase)) || (c.gone && over(c.gone, phase))) return []
  const next: Carrier = { id: c.id, k: c.k }
  if (c.born && !over(c.born, phase)) next.born = c.born
  if (c.gone && begun(c.gone, true, phase)) next.gone = c.gone
  if (p.seed === q.seed && p.enter === q.enter) {
    if (c.glide && c.glide.phase + c.glide.time > phase) next.glide = c.glide
    return [next]
  }
  const x = free(p, o, c, phase)
  const y = free(q, now, next, phase)
  next.glide = { a: x.a - y.a, u: x.u - y.u, v: x.v - y.v, alpha: x.alpha - y.alpha, phase, time: RAMP }
  return [next]
}

type Side = { p: Population; o: Before; carriers: Carrier[]; ion: boolean; rec: boolean; n: number; waiting: number[] }

/** The numbers of the partners follow the plan: in pairs as far as both change alike, the rest at impurities (majorities) or with a `lone` partner */
function followInPairs(prev: Anchored, an: Anchored, phase: number) {
  for (const e of an.plan.pops) {
    const h = an.plan.pops.find((q) => q.id === e.partner)
    if (e.kind !== 'e' || !h) continue
    an.events = prev.events.filter((x) => begun(x, x.kind === 'rec', phase) && !over(x, phase))
    const sides = [e, h].map((p): Side => {
      const o = an.pops[p.id]
      const carriers = o.carriers!
      const n = Math.ceil(p.count) - carriers.filter((c) => !c.gone).length
      const rec = n < 0
      const old = (prev.pops[p.id]?.carriers ?? []).flatMap((c) => (rec ? c.gone : c.born) ?? [])
      const waiting = old.filter((x) => !begun(x, rec, phase)).map((x) => x.phase)
      return { p, o, carriers, rec, n: Math.abs(n), waiting, ion: p.enter === 'ion' || prev.plan.pops.some((q) => q.id === p.id && q.enter === 'ion') }
    })
    const [a, b] = sides
    const lastGone = Math.max(...sides.flatMap((s) => s.carriers.flatMap((c) => c.gone?.phase ?? [])))
    const both = a.rec === b.rec ? Math.min(a.n, b.n) : 0
    const more = sides.filter((s) => s.n > both)
    for (const s of more.length > 0 ? more : [a]) {
      times(s, phase, lastGone).forEach((at, i) => {
        const pair = s.rec ? i < both : i >= s.n - both
        comeOrGo(an, pair ? sides : [s], (s === a ? b : a).p, s.rec, at)
      })
    }
  }
}

/** Evenly over the time of a change; new ones take the places of those that leave, so they wait for the last flash. The next one keeps its time, or while a slider is dragged none would ever come or go */
function times({ n, rec, waiting }: Side, phase: number, lastGone: number): number[] {
  const start = rec ? phase + RUN : Math.max(phase, lastGone + FLASH)
  const end = Math.min(start + RAMP - RUN, phase + RAMP)
  const first = Math.min(start + (end - start) / (2 * n), ...waiting)
  return Array.from({ length: n }, (_, i) => first + ((end - first) * i) / n)
}

/** `partner`: of one that comes or goes without another of `who` */
function comeOrGo(an: Anchored, who: Side[], partner: Population, rec: boolean, at: number) {
  const since = rec ? at - RUN / 2 : at
  const dots = who.map(({ p, o, carriers }) => {
    const staying = carriers.filter((x) => !x.gone)
    const c: Carrier = rec ? staying.find((x) => x.k === staying.length - 1)! : { id: Math.max(-1, ...carriers.map((x) => x.id)) + 1, k: staying.length }
    if (!rec) carriers.push(c)
    const g = popGeometry(o, p, since)
    const x = free(p, o, c, since)
    const lap = Math.floor(rec ? free(p, o, c, at - RUN).a : x.a)
    return { c, x, lap, g, u: g.u0 + (g.u1 - g.u0) * clamp(x.a - lap, 0, 1) }
  })
  const mean = (f: (d: (typeof dots)[number]) => number) => dots.reduce((sum, d) => sum + f(d), 0) / dots.length
  const spot: Pt = { u: mean((d) => d.u), v: mean((d) => d.x.v) }
  const ion = who.length === 1 && who[0].ion
  if (!ion) {
    spot.u = clamp(spot.u, 0.04, 0.96)
    const { kind, drift } = partner
    // with its drift, else the nearer one
    const contact = drift === 0 ? Math.round(spot.u) : drift > 0 === rec ? 0 : 1
    an.events.push({ ...spot, kind: rec ? 'rec' : 'gen', phase: at, lone: who.length === 1 ? { kind, u: contact } : undefined })
  }
  for (const { c, x, lap, g, u } of dots) {
    if (rec) c.gone = { ...spot, phase: at, edge: ion ? 'ion' : 'rec', lap, alpha: ion ? 0 : 1 }
    else {
      c.born = { phase: at, edge: ion ? 'ion' : 'pair' }
      c.glide = ion ? { a: 0, u: 0, v: 0, alpha: -1, phase: at, time: RUN } : { a: (spot.u - u) / (g.u1 - g.u0), u: -x.u, v: spot.v - x.v, alpha: 0, phase: at, time: RUN }
    }
  }
}

/** Where a carrier stands or drifts as long as nothing takes it away */
function free(p: Population, o: Before, c: Carrier, phase: number, jitterAmp = JITTER) {
  const seed = p.seed ?? strHash(p.id)
  const h = home(seed, c.k)
  const j = jitter(seed + c.k * 131, phase, jitterAmp)
  const g = popGeometry(o, p, phase)
  const f = c.glide ? 1 - smooth((phase - c.glide.phase) / c.glide.time) : 0
  const { a, u, v, alpha } = c.glide ?? { a: 0, u: 0, v: 0, alpha: 0 }
  return {
    a: h.a + o.pos + o.rate * (phase - o.phase) + f * a,
    u: j.du + beside(p) + f * u,
    v: g.v0 + (g.v1 - g.v0) * h.b + j.dv + f * v,
    alpha: 1 + f * alpha,
  }
}

const isThere = (c: Carrier, phase: number) => !(c.born && phase < c.born.phase) && !(c.gone && phase >= c.gone.phase)

function carrierDot(p: Population, o: Before, c: Carrier, phase: number, jitterAmp: number): Dot | null {
  if (!isThere(c, phase)) return null
  const x = free(p, o, c, phase, jitterAmp)
  const g = popGeometry(o, p, phase)
  const s = c.gone ? smooth((phase - c.gone.phase) / RUN + 1) : 0
  const lap = c.gone && s > 0 ? c.gone.lap : Math.floor(x.a)
  const a = clamp(x.a - lap, 0, 1)
  const to = c.gone ?? { u: 0, v: 0, alpha: 0 }
  const u = g.u0 + (g.u1 - g.u0) * a + x.u
  const edge = c.born && phase - c.born.phase < 0.1 ? c.born.edge : c.gone && c.gone.phase - phase < 0.1 ? c.gone.edge : a < 0.03 || a > 0.97 ? 'contact' : undefined
  return {
    id: `${p.id}:${c.id}:${lap}`,
    kind: p.kind,
    u: clamp(u + (to.u - u) * s, g.u0, g.u1),
    v: clamp(x.v + (to.v - x.v) * s, 0.04, 0.96),
    alpha: x.alpha + (to.alpha - x.alpha) * s,
    edge,
  }
}

/** The `lone` partner on its way between the contact and the place of the event */
function loneDot(x: PairEvent, phase: number): Dot | null {
  const { lone, u, v } = x
  const rec = x.kind === 'rec'
  const way = (phase - x.phase) / RUN + (rec ? 1 : 0)
  if (!lone || !begun(x, rec, phase) || way >= 1) return null
  const away = rec ? 1 - smooth(way) : smooth(way)
  const edge = way < 0.1 ? (rec ? 'contact' : 'pair') : way > 0.9 ? (rec ? 'rec' : 'contact') : undefined
  return { id: `lone:${lone.kind}:${x.kind}:${x.phase}`, kind: lone.kind, u: u + (lone.u - u) * away, v, alpha: 1, edge }
}

function popCount(o: { phase: number; from: number }, count: number, phase: number): number {
  return o.from + (count - o.from) * smooth((phase - o.phase) / RAMP)
}

/** Rounded up, the number of dots on the screen */
function shownCount(an: Anchored, p: Population, phase: number): number {
  const o = an.pops[p.id]
  if (!o.carriers) return popCount(o, p.count, phase)
  const dots = (at: number) => o.carriers!.filter((c) => isThere(c, at)).length
  const rest = popCount({ phase: o.phase, from: dots(o.phase) - o.from }, Math.ceil(p.count) - p.count, phase)
  return dots(phase) - rest
}

function popGeometry(
  o: { phase: number; u0: number; u1: number; v0: number; v1: number },
  p: { u0: number; u1: number; v0: number; v1: number },
  phase: number,
) {
  const e = smooth((phase - o.phase) / RAMP)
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
export function mostDots(last: Anchored, kind: Kind, phase: number): { pop: Population; count: number } | null {
  const an = heldAt(last, phase)
  let best: { pop: Population; count: number } | null = null
  for (const pop of an.plan.pops) {
    if (pop.kind !== kind) continue
    const count = shownCount(an, pop, phase)
    if (count > (best?.count ?? 0)) best = { pop, count }
  }
  return best
}

export function settling(an: Anchored, phase: number): boolean {
  return an.plan.pops.some((p) => an.pops[p.id].from !== p.count && phase - an.pops[p.id].phase < RAMP)
}

/** With the regions of the shown frame (`zones`) the populations follow their edges, or majorities would stand in a depletion zone that is already wider, or leave one that is still narrow (stored charge) */
export function layout(last: Anchored, phase: number, zones?: readonly { u0: number; u1: number }[], jitterAmp = JITTER) {
  const an = heldAt(last, phase)
  const { plan, anchors } = an
  const dots: Dot[] = []
  const flashes: Flash[] = an.events
    .map(({ u, v, kind, phase: at }): Flash => ({ u, v, kind, age: (phase - at) / FLASH }))
    .filter((f) => f.age >= 0 && f.age < 1)
  dots.push(...an.events.flatMap((x) => loneDot(x, phase) ?? []))
  for (const p of plan.pops) {
    const seed = p.seed ?? strHash(p.id)
    const o = an.pops[p.id]
    if (o.carriers) {
      dots.push(...o.carriers.flatMap((c) => carrierDot(p, o, c, phase, jitterAmp) ?? []))
      continue
    }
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
    for (let k = 0; k < n; k++) {
      const pres = Math.min(1, Math.max(0, count - k))
      if (pres <= 0) continue
      const h = home(seed, k)
      const j = jitter(seed + k * 131, phase, jitterAmp)
      const raw = h.a + shift
      const lap = Math.floor(raw)
      const a = raw - lap
      let u = geo.u0 + span * a + j.du
      let v = geo.v0 + (geo.v1 - geo.v0) * h.b + j.dv
      let edge: Dot['edge']
      if (pres < 1) {
        const e = easeInOut(pres)
        const contact = p.from ?? { u: p.enter === 'left' ? geo.u0 : geo.u1, v }
        u = contact.u + (u - contact.u) * e
        v = contact.v + (v - contact.v) * e
        edge = pres < 0.05 ? 'contact' : undefined
      } else {
        if (p.drift !== 0 && (a < 0.03 || a > 0.97)) edge = 'contact'
        u += beside(p)
      }
      const inside = p.from && pres < 1
      dots.push({
        id: `${p.id}:${k}:${lap}`,
        kind: p.kind,
        u: inside ? clamp(u, 0, 1) : clamp(u, geo.u0, geo.u1),
        v: clamp(v, 0.04, 0.96),
        alpha: 1,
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

/** Particles per cm³ that one dot stands for, where most of them are; `null` without any */
export function densityPerDot(last: Anchored, kind: Kind, phase: number, frame: { u: Float64Array; n: Float64Array; p: Float64Array }): number | null {
  const most = mostDots(last, kind, phase)
  if (!most) return null
  const middle = (most.pop.u0 + most.pop.u1) / 2
  return frame[kind === 'e' ? 'n' : 'p'][Math.round(middle * (frame.u.length - 1))] / most.count
}
