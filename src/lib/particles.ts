// Teilchen (Abschnitt 5, „Das Bauelement“): Sie zeigen die berechneten Dichten und Ströme an und
// sind keine eigene Rechnung. Kein Teilchen kommt aus dem Nichts: Es tritt durch einen Kontakt ein,
// entsteht als Paar oder löst sich von einer Störstelle, und es endet an einem Kontakt, durch
// Rekombination mit einem Partner, der sichtbar auf es zuläuft, oder an einer Störstelle. Der Ort
// jedes Teilchens ist eine reine Funktion der Uhr (fester Startwert für den Zufall, keine
// Aufsummierung von Bild zu Bild), damit ein Schritt vor und einer zurück dasselbe Bild ergeben.

export type Kind = 'e' | 'h'

/** Ein Ort im Bauelement: u über die Breite, v über die Höhe (0 oben, 1 unten) */
export type Pt = { u: number; v: number }

/**
 * Eine Menge am Ort: zittert thermisch, driftet optional. Neue Teilchen kommen nach `enter`:
 * durch den linken oder rechten Kontakt, als Paar mit dem Teilchen gleicher Nummer der Menge mit
 * demselben `seed`, oder von einer Störstelle. Fällt die Zahl, gehen sie denselben Weg zurück.
 */
export type Population = {
  id: string
  kind: Kind
  u0: number
  u1: number
  v0: number
  v1: number
  /** Nummer des Gebiets im Bild: die Menge bleibt zwischen seinen gezeigten Rändern (`layout`) */
  zone?: number
  /** gezeigte Zahl, gebrochene Werte für den Übergang */
  count: number
  /** Drift in Breiten je Sekunde Teilchenzeit (Vorzeichen: Richtung) */
  drift: number
  enter: 'left' | 'right' | 'pair' | 'ion'
  /** Kontakt, durch den neue Teilchen eintreten (statt des Randes des Gebiets) */
  from?: Pt
  /** Startwert des Zufalls, damit Paare dieselben Plätze haben */
  seed?: number
}

/** Ein Weg mit Stationen, s von 0 bis 1 gleichmäßig über die Länge */
export type Leg = { kind: Kind; path: Pt[]; wiggle: number }

/**
 * Ein Strom von Teilchen, die einen Weg von Anfang bis Ende gehen: Paarerzeugung am Anfang
 * (`genAt`), Rekombination am Ende (`recAt`), oder von Kontakt zu Kontakt.
 */
export type Stream = {
  id: string
  /** wie viele gleichzeitig unterwegs sind */
  count: number
  /** Durchläufe je Sekunde Teilchenzeit */
  rate: number
  legs: (slot: number) => Leg[]
  genAt?: boolean
  recAt?: boolean
}

export type Plan = { pops: Population[]; streams: Stream[] }

export type Dot = {
  id: string
  kind: Kind
  u: number
  v: number
  /** Deckkraft (Überblenden beim Wechsel des Bauelements) */
  alpha: number
  /** wie es gerade entstanden ist oder endet (für die Prüfung „aus dem Nichts“) */
  edge?: 'contact' | 'pair' | 'ion' | 'rec'
}

export type Flash = { u: number; v: number; kind: 'gen' | 'rec'; age: number }

// --- Zufall mit festem Startwert -------------------------------------------------------------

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

/**
 * Gleichmäßig verteilte Plätze, leicht gestreut: über die Breite die Folge mit dem goldenen Schnitt
 * (die Bänder zeigen nur sie), über die Höhe eine zweite, die nicht mit ihr im Takt läuft. Der Anfang
 * beider Folgen hängt am Startwert.
 */
export function home(seed: number, k: number): { a: number; b: number } {
  const a = (hash(seed) + k * 0.6180339887 + 0.04 * hash(seed + k * 7919)) % 1
  const b = 0.05 + 0.9 * ((hash(seed + 1) + k * 0.569840291 + 0.04 * hash(seed + k * 104729 + 1)) % 1)
  return { a, b }
}

/** thermisches Zittern, glatt und periodisch (Perioden 1,9 bis 3,4 s je Durchgang) */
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

/**
 * Die Uhr der Teilchen: `phase` in Sekunden Teilchenzeit (Bildschirmzeit mal Faktor). Bei jedem
 * Wechsel (neue Zahlen, Wege oder Geschwindigkeiten) hält ein Anker je Strom und Menge den Stand:
 * Durchläufe, die vorher begonnen haben, laufen auf ihrem alten Weg mit der alten Zahl zu Ende; neue
 * beginnen am Anfang des Wegs. Neue Zahlen von Mengen gleiten in einer Sekunde.
 */
/** Ein Abschnitt mit fester Zahl, festem Weg und festem Tempo, ab `pos` (Stand des Stroms) */
export type Epoch = { phase: number; pos: number; rate: number; count: number; stream: Stream | null }

export type Anchor = { epochs: Epoch[] }

export type Anchored = {
  plan: Plan
  anchors: Record<string, Anchor>
  /** Ströme, die es nicht mehr gibt: ihre laufenden Durchläufe enden noch */
  ghosts: Stream[]
  /**
   * Mengen: Zahl vor dem Wechsel und Zeitpunkt, für das Gleiten; mit `seedFrom` und `enterFrom` gleiten
   * die Punkte von den Plätzen eines anderen Samens und der anderen Art des Hereinkommens (seit
   * `seedPhase`) zu ihren neuen
   */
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

const RAMP = 2

function posOf(a: Anchor | undefined, rate: number, phase: number): number {
  const e = a?.epochs[a.epochs.length - 1]
  if (!e) return rate * phase
  return e.pos + e.rate * (phase - e.phase)
}

/**
 * Neue Anker beim Wechsel: der gezeigte Stand bleibt, nur Zahl, Weg und Tempo ändern sich. Mit
 * `instant` (reduzierte Bewegung, die Teilchenzeit steht) gilt der neue Plan sofort: neue Ströme
 * laufen schon, Mengen haben gleich ihre neue Zahl und ihren Platz, alte Ströme sind weg.
 */
export function reanchor(prev: Anchored | null, plan: Plan, phase: number, instant = false): Anchored {
  const anchors: Record<string, Anchor> = {}
  const old = prev?.anchors ?? {}
  const ghosts: Stream[] = []
  const add = (id: string, st: Stream | null, count: number, rate: number) => {
    const a = instant ? undefined : old[id]
    const pos = posOf(old[id], rate, phase)
    // ältere Abschnitte, in denen kein laufender Durchlauf mehr begonnen haben kann, fallen weg
    const keep = (a?.epochs ?? []).filter((_e, i, arr) => i === arr.length - 1 || (arr[i + 1]?.pos ?? pos) > pos - 1.01)
    // ein Abschnitt ohne Länge (beim selben Stand ersetzt) erreicht kein Durchlauf: Ohne das wüchse die
    // Liste bei stehender Teilchenzeit mit jedem Wechsel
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
      // ein Geist lebt, solange noch ein Durchlauf aus seiner Zeit läuft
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
    // auch der Platz der Menge gleitet, wenn sich das Bild ändert
    const g = before && o && !instant ? popGeometry(o, before, phase) : p
    const from = before && o && !instant ? popCount(o, before.count, phase) : p.count
    // Wechseln Same und Art des Hereinkommens (Halbleiter an der Eigenleitungsschwelle), gleiten die
    // Punkte zu ihren neuen Plätzen statt zu springen; ein Wechsel während des Gleitens setzt es fort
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
        // zurück, bevor das Gleiten fertig war: vom gezeigten Stand aus zurück (smoothstep ist
        // symmetrisch, 1 − e(r) = e(1 − r))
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
  return { plan, anchors, ghosts, pops }
}

function popCount(o: { phase: number; from: number }, count: number, phase: number): number {
  const r = Math.min(1, Math.max(0, (phase - o.phase) / RAMP))
  const e = r * r * (3 - 2 * r)
  return o.from + (count - o.from) * e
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

/** Der Abschnitt, in dem ein Durchlauf begonnen hat (sein Anfang liegt bei `pos`) */
function epochAt(a: Anchor | undefined, pos: number): Epoch | undefined {
  if (!a) return undefined
  let found = a.epochs[0]
  for (const e of a.epochs) if (e.pos <= pos + 1e-12) found = e
  return found
}

/** Die Menge mit den meisten Punkten einer Art, wie sie zur Teilchenzeit `phase` dasteht */
export function mostDots(an: Anchored, kind: Kind, phase: number): { pop: Population; count: number } | null {
  let best: { pop: Population; count: number } | null = null
  for (const pop of an.plan.pops) {
    if (pop.kind !== kind) continue
    const count = popCount(an.pops[pop.id], pop.count, phase)
    if (count > (best?.count ?? 0)) best = { pop, count }
  }
  return best
}

/** Gleitet noch eine Zahl von Punkten? */
export function settling(an: Anchored, phase: number): boolean {
  return an.plan.pops.some((p) => an.pops[p.id].from !== p.count && phase - an.pops[p.id].phase < RAMP)
}

/**
 * Alle Teilchen zur Teilchenzeit `phase`. Mit den Gebieten des gezeigten Bildes (`zones`) folgen die
 * Mengen deren Rändern: sonst ständen Majoritäten in einer RLZ, die schon breiter ist, oder gingen,
 * solange sie noch schmal ist (Speicherladung).
 */
export function layout(an: Anchored, phase: number, zones?: readonly { u0: number; u1: number }[], jitterAmp = 0.006) {
  const { plan, anchors } = an
  const dots: Dot[] = []
  const flashes: Flash[] = []
  // Mengen am Ort
  for (const p of plan.pops) {
    const seed = p.seed ?? strHash(p.id)
    const o = an.pops[p.id]
    const count = o ? popCount(o, p.count, phase) : p.count
    const n = Math.ceil(count)
    const shift = o ? o.pos + o.rate * (phase - o.phase) : p.drift * phase
    const geo = o ? popGeometry(o, p, phase) : { ...p }
    const zone = p.zone !== undefined ? zones?.[p.zone] : undefined
    if (zone) {
      // an den Kontakten mit dem Abstand des Plans
      geo.u0 = Math.max(0.01, zone.u0)
      geo.u1 = Math.min(0.99, zone.u1)
    }
    const span = geo.u1 - geo.u0
    // Gleiten von den Plätzen des vorigen Samens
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
      // Ort nach der Art des Hereinkommens (ein Teilchen mit pres < 1 ist noch unterwegs)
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
            // Paar: beide Partner entstehen am selben Ort und laufen dort wieder zusammen
            const off = (p.kind === 'e' ? 1 : -1) * 0.012 * e
            u = hu + off + j.du * e
            v = hv + j.dv * e
            edge = 'pair'
          } else {
            // löst sich von einer Störstelle: blendet dort ein und zittert erst allmählich (sprang sonst
            // voll sichtbar ins Bild und beim Ende um die Zitterweite)
            u = hu + j.du * e
            v = hv + j.dv * e
            alpha = e
            edge = 'ion'
          }
        } else if (p.drift !== 0) {
          // beim Durchtreten der Kontakte: hinein oder hinaus
          if (a < 0.03 || a > 0.97) edge = 'contact'
        }
        if (enter === 'pair' && pres >= 1) u += (p.kind === 'e' ? 1 : -1) * 0.012
        return { u, v, edge, alpha }
      }
      const here = place(p.enter)
      let { u, v, alpha } = here
      const edge = here.edge
      // eine andere Art des Hereinkommens (an der Eigenleitungsschwelle): vom alten Ort her gleiten
      if (se < 1 && o?.enterFrom !== undefined && o.enterFrom !== p.enter) {
        const was = place(o.enterFrom)
        u = was.u + (u - was.u) * se
        v = was.v + (v - was.v) * se
        // wer dabei geht oder kommt, steht zwischen beiden Orten, oft mitten im Bild: er blendet mit
        // seiner Präsenz aus oder ein (am Anfang und Ende des Gleitens nicht, dort gilt je eine Art)
        const mid = Math.min(1, sr / 0.1, (1 - sr) / 0.1)
        alpha = (was.alpha + (alpha - was.alpha) * se) * (1 - mid * (1 - Math.min(1, pres / 0.25)))
      }
      if (p.enter === 'pair' && pres < 0.25 && p.kind === 'e' && !p.from) flashes.push({ u: hu, v: hv, kind: 'gen', age: pres / 0.25 })
      const inside = p.from && pres < 1
      dots.push({
        // wer an einem Kontakt hinausgeht, ist ein anderes Teilchen als das, das am anderen hereinkommt
        id: `${p.id}:${k}:${lap}`,
        kind: p.kind,
        u: inside ? clamp(u, 0, 1) : clamp(u, geo.u0, geo.u1),
        v: clamp(v, 0.04, 0.96),
        alpha,
        edge,
      })
    }
  }
  // Ströme (und Geister vergangener Ströme)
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
      // Zahl und Weg aus dem Abschnitt, in dem dieser Durchlauf begonnen hat
      const ep = epochAt(anc, cycle - off)
      const count = ep ? ep.count : s.count
      const stream = ep?.stream ?? s
      const pres = Math.min(1, Math.max(0, count - m))
      if (pres <= 0) continue
      // ein Teilchen mit Bruchteil-Präsenz läuft nur in einem Teil der Durchläufe
      if (pres < 1 && hash(cycle * 31 + m) > pres) continue
      const legs = stream.legs(m * 1000 + (((cycle % 1000) + 1000) % 1000))
      for (let li = 0; li < legs.length; li++) {
        const leg = legs[li]
        const p = along(leg.path, t)
        const w = leg.wiggle ? jitter(strHash(s.id) + m * 17 + li, phase * 3, leg.wiggle) : { du: 0, dv: 0 }
        const edge: Dot['edge'] =
          t < 0.04 ? (stream.genAt ? 'pair' : 'contact') : t > 0.96 ? (stream.recAt ? 'rec' : 'contact') : undefined
        dots.push({
          id: `${s.id}:${m}:${cycle}:${li}`,
          kind: leg.kind,
          u: p.u + w.du * Math.sin(Math.PI * t),
          v: clamp(p.v + w.dv * Math.sin(Math.PI * t), 0.04, 0.96),
          alpha: 1,
          edge,
        })
      }
      const first = legs[0]?.path
      if (stream.genAt && first && t < 0.12) flashes.push({ ...first[0], kind: 'gen', age: t / 0.12 })
      if (stream.recAt && first && t > 0.9) flashes.push({ ...first[first.length - 1], kind: 'rec', age: (t - 0.9) / 0.1 })
    }
  }
  return { dots, flashes }
}

function clamp(x: number, a: number, b: number): number {
  return x < a ? a : x > b ? b : x
}

/**
 * Lupe: Majoritäten und Minoritäten unterscheiden sich um bis zu 10¹². Die Zahl der Punkte folgt dem
 * Logarithmus der Dichte; Minoritäten sind immer mit ein bis zwei Punkten sichtbar.
 */
export function dotsFor(density: number, area: number, minimum = 1): number {
  if (!(density > 0)) return 0
  const lg = Math.log10(density)
  // 10¹⁰ → 1 bis 2, 10¹⁶ → 12, 10¹⁹ → 18 Punkte je Fläche 1
  const n = Math.max(minimum, Math.min(40, (lg - 8) * 1.6)) * area
  return Math.max(minimum, n)
}
