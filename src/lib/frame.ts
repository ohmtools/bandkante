// Was Bauelement und Linse zeigen, als Bild über der Bildschirm-Position u (0 links, 1 rechts):
// die Profile eines Zustands, abgetastet über u. Die Gebiete haben feste Plätze, die RLZ ist
// gedehnt; die Abbildung von x auf u ist stückweise linear. Ein Vorgang interpoliert zwischen zwei
// Bildern; Dichten im Logarithmus.
import type { Profiles } from '@/lib/sims/common'

export type DrawnZone = {
  kind: 'p' | 'n' | 'rlz' | 'metal' | 'i' | 'oxide'
  /** echte Lage in cm */
  x0: number
  x1: number
  /** Platz im Bild */
  u0: number
  u1: number
}

export type FrameBlock = { u0: number; u1: number; rho: number; E0: number; E1: number }

export const FRAME_POINTS = 241

export type Frame = {
  zones: DrawnZone[]
  u: Float64Array
  n: Float64Array
  p: Float64Array
  WL: Float64Array
  WV: Float64Array
  WFn: Float64Array
  WFp: Float64Array
  E: Float64Array
  phi: Float64Array
  rho: Float64Array
  /**
   * Raumladung der Übergänge als Kästen mit geradem Feld (`Profiles.blocks`), über u: das Raster
   * trifft die schmale Seite der RLZ nicht und schneidet die Spitze von E ab
   */
  blocks?: FrameBlock[]
  /** Werte, die mit der Zeit gleiten: Ströme, Grenzen … */
  scalars: Record<string, number>
}

/** x → u über die Gebiete */
export function xToU(zones: DrawnZone[], x: number): number {
  if (zones.length === 0) return 0
  if (x <= zones[0].x0) return zones[0].u0
  for (const z of zones) {
    if (x <= z.x1) {
      const span = z.x1 - z.x0
      return span > 0 ? z.u0 + ((x - z.x0) / span) * (z.u1 - z.u0) : z.u0
    }
  }
  return zones[zones.length - 1].u1
}

/** u → x über die Gebiete */
export function uToX(zones: DrawnZone[], u: number): number {
  if (zones.length === 0) return 0
  if (u <= zones[0].u0) return zones[0].x0
  for (const z of zones) {
    if (u <= z.u1) {
      const span = z.u1 - z.u0
      return span > 0 ? z.x0 + ((u - z.u0) / span) * (z.x1 - z.x0) : z.x0
    }
  }
  return zones[zones.length - 1].x1
}

function sampleAt(xs: Float64Array, ys: Float64Array, x: number): number {
  const n = xs.length
  if (x <= xs[0]) return ys[0]
  if (x >= xs[n - 1]) return ys[n - 1]
  let lo = 0
  let hi = n - 1
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1
    if (xs[mid] <= x) lo = mid
    else hi = mid
  }
  const span = xs[hi] - xs[lo]
  const t = span > 0 ? (x - xs[lo]) / span : 0
  return ys[lo] + t * (ys[hi] - ys[lo])
}

const FIELDS = ['n', 'p', 'WL', 'WV', 'WFn', 'WFp', 'E', 'phi', 'rho'] as const
type Field = (typeof FIELDS)[number]
const LOG: ReadonlySet<Field> = new Set(['n', 'p'])

/** Profile über x auf das feste Raster über u legen */
export function makeFrame(zones: DrawnZone[], pr: Profiles | null, scalars: Record<string, number> = {}): Frame {
  const N = FRAME_POINTS
  const u = new Float64Array(N)
  const f = Object.fromEntries(FIELDS.map((k) => [k, new Float64Array(N)])) as Record<Field, Float64Array>
  for (let i = 0; i < N; i++) {
    u[i] = i / (N - 1)
    if (!pr) continue
    const x = uToX(zones, u[i])
    for (const k of FIELDS) {
      if (LOG.has(k)) f[k][i] = Math.exp(sampleAt(pr.x, logOf(pr[k]), x))
      else f[k][i] = sampleAt(pr.x, pr[k], x)
    }
  }
  const blocks = pr?.blocks?.map((b) => ({ u0: xToU(zones, b.x0), u1: xToU(zones, b.x1), rho: b.rho, E0: b.E0, E1: b.E1 }))
  return { zones, u, ...f, blocks, scalars }
}

const logCache = new WeakMap<Float64Array, Float64Array>()
/** Der Logarithmus einer Dichte, einmal gerechnet: ein Vorgang braucht ihn in jedem Bild */
function logOf(a: Float64Array): Float64Array {
  let l = logCache.get(a)
  if (!l) {
    l = a.map((v) => Math.log(Math.max(v, 1e-300)))
    logCache.set(a, l)
  }
  return l
}

/** Zwischen zwei Bildern: k = 0 ist a, k = 1 ist b */
export function lerpFrame(a: Frame, b: Frame, k: number): Frame {
  if (k <= 0) return a
  if (k >= 1) return b
  const N = a.u.length
  const zones = lerpZones(a.zones, b.zones, k)
  const out = { zones, u: b.u, scalars: {} as Record<string, number> } as Frame
  // Wandert ein Rand, zählt die Lage im Gebiet, nicht die im Bild: sonst krümmten sich Bänder und
  // Potential neben dem Rand, an dem Feld und Ladung gerade enden
  const moves = zones !== b.zones && a.zones.some((z, i) => z.u0 !== b.zones[i].u0 || z.u1 !== b.zones[i].u1)
  const pa = moves ? stencil(samePlaces(a.zones, zones, b.u)) : null
  const pb = moves ? stencil(samePlaces(b.zones, zones, b.u)) : null
  for (const f of FIELDS) {
    const log = LOG.has(f)
    const A = log ? logOf(a[f]) : a[f]
    const B = log ? logOf(b[f]) : b[f]
    const arr = new Float64Array(N)
    for (let i = 0; i < N; i++) {
      const va = pa ? between(A, pa, i) : A[i]
      const vb = pb ? between(B, pb, i) : B[i]
      const v = va + (vb - va) * k
      arr[i] = log ? Math.exp(v) : v
    }
    out[f] = arr
  }
  out.blocks = lerpBlocks(a.blocks, b.blocks, k)
  for (const key of Object.keys(b.scalars)) {
    const va = a.scalars[key]
    const vb = b.scalars[key]
    out.scalars[key] = va === undefined || !Number.isFinite(va) ? vb : va + (vb - va) * k
  }
  return out
}

/** Stützstelle davor und Anteil bis zur nächsten, für alle Felder nur einmal gerechnet */
type Stencil = { at: Int32Array; part: Float64Array }

function stencil(us: Float64Array): Stencil {
  const N = us.length
  const at = new Int32Array(N)
  const part = new Float64Array(N)
  for (let i = 0; i < N; i++) {
    const pos = us[i] * (N - 1)
    at[i] = Math.min(N - 2, Math.floor(pos))
    part[i] = pos - at[i]
  }
  return { at, part }
}

function between(a: Float64Array, s: Stencil, i: number): number {
  const k = s.at[i]
  return a[k] + (a[k + 1] - a[k]) * s.part[i]
}

/**
 * Welche Stellen eines Bilds mit den Gebieten `zones` den Stellen `us` (aufsteigend) im gezeigten Bild
 * entsprechen: dieselbe Lage im selben Gebiet. Neben einer RLZ zählen nur Stützstellen im Gebiet selbst
 * (dazwischen mischte sich die Dichte der RLZ hinein, die um Dutzende Dekaden abfällt).
 */
export function samePlaces(zones: readonly DrawnZone[], shown: readonly DrawnZone[], us: Float64Array): Float64Array {
  if (zones.length !== shown.length) return us
  const out = new Float64Array(us.length)
  const N = FRAME_POINTS - 1
  let k = 0
  for (let i = 0; i < shown.length; i++) {
    const { u0, u1 } = shown[i]
    const span = u1 - u0
    const z = zones[i]
    const lo = z.kind === 'rlz' ? 0 : Math.ceil(z.u0 * N - 1e-9) / N
    const hi = z.kind === 'rlz' ? -1 : Math.floor(z.u1 * N + 1e-9) / N
    for (; k < us.length && (us[k] <= u1 || i === shown.length - 1); k++) {
      const at = z.u0 + (span > 0 ? Math.min(1, Math.max(0, (us[k] - u0) / span)) : 0) * (z.u1 - z.u0)
      out[k] = lo <= hi ? Math.min(hi, Math.max(lo, at)) : at
    }
  }
  return out
}

function lerpZones(a: DrawnZone[], b: DrawnZone[], k: number): DrawnZone[] {
  if (a.length !== b.length || a.some((z, i) => z.kind !== b[i].kind)) return b
  return b.map((z, i) => ({
    ...z,
    u0: a[i].u0 + (z.u0 - a[i].u0) * k,
    u1: a[i].u1 + (z.u1 - a[i].u1) * k,
    x0: a[i].x0 + (z.x0 - a[i].x0) * k,
    x1: a[i].x1 + (z.x1 - a[i].x1) * k,
  }))
}

/** Kästen gleiten einzeln; sind es verschieden viele (Metall, Durchgriff), gelten die neuen */
function lerpBlocks(a: FrameBlock[] | undefined, b: FrameBlock[] | undefined, k: number): FrameBlock[] | undefined {
  if (!a || !b || a.length !== b.length) return b
  const mix = (p: number, q: number) => p + (q - p) * k
  return b.map((z, i) => ({
    u0: mix(a[i].u0, z.u0),
    u1: mix(a[i].u1, z.u1),
    rho: mix(a[i].rho, z.rho),
    E0: mix(a[i].E0, z.E0),
    E1: mix(a[i].E1, z.E1),
  }))
}

/** Gedehnte RLZ: die gezeichnete Breite wächst mit √(U_D − U) */
export function dilatedWidth(barrier: number, base = 0.11, ref = 0.75): number {
  return Math.min(0.34, Math.max(0.012, base * Math.sqrt(Math.max(barrier, 0) / ref)))
}

/** Wert eines Feldes an der Stelle u */
export function frameAt(fr: Frame, field: Field, u: number): number {
  const N = fr.u.length
  const pos = Math.min(N - 1, Math.max(0, u * (N - 1)))
  const i = Math.min(N - 2, Math.floor(pos))
  const t = pos - i
  const a = fr[field][i]
  const b = fr[field][i + 1]
  if (LOG.has(field)) return Math.exp(Math.log(Math.max(a, 1e-300)) * (1 - t) + Math.log(Math.max(b, 1e-300)) * t)
  return a + (b - a) * t
}

/** Wie `frameAt` für eine Dichte eines Bilds, das bleibt (Anfang und Ende eines Vorgangs): die Logarithmen sind gemerkt */
export function densityAt(fr: Frame, field: 'n' | 'p', u: number): number {
  const log = logOf(fr[field])
  const N = log.length
  const pos = Math.min(N - 1, Math.max(0, u * (N - 1)))
  const i = Math.min(N - 2, Math.floor(pos))
  const t = pos - i
  return Math.exp(log[i] * (1 - t) + log[i + 1] * t)
}
