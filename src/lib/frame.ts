// u is the position on screen from 0 (left) to 1 (right), x the real position in cm.
import type { Profiles } from '@/lib/sims/common'

export type DrawnZone = {
  kind: 'p' | 'n' | 'rlz' | 'metal' | 'i' | 'oxide'
  x0: number
  x1: number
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
  /** space charge as blocks with a linear field, over u: the grid misses the narrow side of the depletion zone and cuts off the peak of E */
  blocks?: FrameBlock[]
  /** values that glide with the process: currents, edges. What a lens draws from the state and glides with T, τ or U comes
   * from here: the state it gets is already the final one */
  scalars: Record<string, number>
}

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
/** cached: a process needs it in every frame */
function logOf(a: Float64Array): Float64Array {
  let l = logCache.get(a)
  if (!l) {
    l = a.map((v) => Math.log(Math.max(v, 1e-300)))
    logCache.set(a, l)
  }
  return l
}

export function lerpFrame(a: Frame, b: Frame, k: number): Frame {
  if (k <= 0) return a
  if (k >= 1) return b
  const N = a.u.length
  const zones = lerpZones(a.zones, b.zones, k)
  const out = { zones, u: b.u, scalars: {} as Record<string, number> } as Frame
  // While an edge moves, the place in the region counts, not on screen: otherwise bands and potential bend beside the edge where field and charge end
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

/** grid point before and share of the way to the next */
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

/** The places of a frame with the regions `zones` that match the places `us` (ascending) of the shown frame: same place in the same region.
 * Beside a depletion zone only grid points inside the region count, or its density, decades lower, mixes in. */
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

/** if the number differs (metal, punch-through) the new ones hold */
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

/** drawn width of the depletion zone, ~ √(U_D − U) */
export function dilatedWidth(barrier: number, base = 0.11, ref = 0.75): number {
  return Math.min(0.34, Math.max(0.012, base * Math.sqrt(Math.max(barrier, 0) / ref)))
}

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

/** Frames keep densities as logarithms, 0 as 10⁻³⁰⁰: insulator, metal, or less than the smallest number */
export const hasCarriers = (density: number): boolean => density > 1e-299

export function shownDensity(fr: Frame, field: 'n' | 'p', u: number): number {
  const v = frameAt(fr, field, u)
  return hasCarriers(v) ? v : 0
}

/** like `frameAt` for a frame that stays (start and end of a process), with cached logarithms */
export function densityAt(fr: Frame, field: 'n' | 'p', u: number): number {
  const log = logOf(fr[field])
  const N = log.length
  const pos = Math.min(N - 1, Math.max(0, u * (N - 1)))
  const i = Math.min(N - 2, Math.floor(pos))
  const t = pos - i
  return Math.exp(log[i] * (1 - t) + log[i + 1] * t)
}

/** without current and light: one Fermi level for both carriers */
export const oneFermiLevel = (f: Frame) => f.WFn.every((v, i) => Math.abs(v - f.WFp[i]) < 1e-3)

export function fermiDistance(f: Frame, u: number): { q: string; v: number } {
  return { q: oneFermiLevel(f) ? 'W_L\u00a0−\u00a0W_F' : 'W_L\u00a0−\u00a0W_Fn', v: frameAt(f, 'WL', u) - frameAt(f, 'WFn', u) }
}
