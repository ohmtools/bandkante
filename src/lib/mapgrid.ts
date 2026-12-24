import type { Constants, Material } from '@/lib/constants'
import { MODELS, type Params } from '@/lib/models'
import { limitsOfState } from '@/lib/limits'
import { signedPos, spec } from '@/lib/params'
import { voltageMap } from '@/lib/sims/common'
import type { Sim } from '@/lib/sims'

/** Odd: the middle cell is computed at 0 V, where the point stands without a voltage */
export const NX = 51
export const NY = 33

export const FORBIDDEN = '-'

type Hue = 'breakdown' | 'lime' | 'teal' | 'violet' | 'blue'
export type MapColor = 'neutral' | Hue | `strong ${Hue}`

/** Neutral is the normal case of each simulation; cases that meet in a map differ, for the red-green blind too unless they hardly ever meet (tests) */
export const CASE_COLORS: Record<Sim, Record<string, MapColor>> = {
  crystal: {
    exhaustion: 'neutral',
    photonWeak: 'lime',
    insulator: 'lime',
    weakInjection: 'strong lime',
    saturation: 'teal',
    intrinsic: 'strong teal',
    freezeout: 'violet',
    strongInjection: 'strong violet',
    ohm: 'strong violet',
    fieldLight: 'blue',
    compensation: 'strong blue',
  },
  junction: {
    equilibrium: 'neutral',
    zener: 'breakdown',
    avalanche: 'breakdown',
    zenerAvalanche: 'strong breakdown',
    thermal: 'strong breakdown',
    vanish: 'lime',
    solar: 'strong lime',
    ideal: 'strong teal',
    photodiode: 'violet',
    recombination: 'strong violet',
    strong: 'blue',
    schottky: 'blue',
    tunnel: 'blue',
    reverse: 'strong blue',
  },
  bipolar: {
    active: 'neutral',
    avalanche: 'breakdown',
    punch: 'breakdown',
    inverse: 'lime',
    equilibrium: 'strong teal',
    cutoff: 'violet',
    saturation: 'strong blue',
  },
  mosfet: {
    saturation: 'neutral',
    subDiode: 'breakdown',
    pinch: 'lime',
    swapped: 'teal',
    cutoff: 'violet',
    triode: 'strong blue',
  },
}

/** Cases with avalanche are hatched as well */
export const HATCHED: ReadonlySet<string> = new Set(['avalanche', 'zenerAvalanche'])

const UBC_MAP = voltageMap(0.9, 1, 10, 2)

/** Differences leave a remainder around 0 V (1.1·10⁻¹⁶ V), which the field and the link would show */
const settle = (U: number): number => (Math.abs(U) < 1e-9 ? 0 : U)

export type AxisCore = {
  fromPos: (p: number, c: Constants, mat?: Material) => number
  toPos: (v: number, c: Constants, mat?: Material) => number
  get: (p: Params) => number
  set: (p: Params, v: number) => Params
  /** position of the smallest value besides 0 */
  off?: number
}

/** Strip of "no light" at the start of the axis, so that the point at 0 lies in cells computed at 0 */
const DARK_SHARE = 1 / 16
const LIGHT_LOW = 0.01

const LIGHT_AXIS: AxisCore = {
  fromPos: (p) => (p < DARK_SHARE - 1e-9 ? 0 : LIGHT_LOW + ((1 - LIGHT_LOW) * (Math.min(1, p) - DARK_SHARE)) / (1 - DARK_SHARE)),
  toPos: (v) => (v <= 0 ? 0 : DARK_SHARE + ((1 - DARK_SHARE) * Math.max(0, v - LIGHT_LOW)) / (1 - LIGHT_LOW)),
  get: (p) => p.light as number,
  set: (p, v) => ({ ...p, light: v }),
  off: DARK_SHARE,
}

export function axisCore(sim: Sim, key: string, other = ''): AxisCore {
  if (sim === 'bipolar' && key === 'UBC') {
    return {
      fromPos: (p) => UBC_MAP.toU(signedPos(p)),
      toPos: (v) => (UBC_MAP.toS(v) + 1) / 2,
      get: (p) => settle((p.UBE as number) - (p.UCE as number)),
      set: (p, v) => ({ ...p, UCE: settle((p.UBE as number) - v) }),
    }
  }
  if (key === 'light') return LIGHT_AXIS
  const sp = spec(sim, key)
  return {
    fromPos: (p, c, mat) => sp.fromPos(p, c, mat),
    toPos: (v, c, mat) => sp.toPos(v, c, mat),
    get: (p) => p[key] as number,
    off: sp.low === undefined ? undefined : sp.toPos(sp.low),
    set: (p, v) => (sim === 'bipolar' && key === 'UBE' && other === 'UBC' ? { ...p, UBE: v, UCE: settle(v - ((p.UBE as number) - (p.UCE as number))) } : { ...p, [key]: v }),
  }
}

/**
 * `d`: share of the axis. The other axis is not touched, since rounding through its position would move it (at N_E = N_B
 * beyond the limit). The part of the track for 0 is wider than a step, so one step crosses all of it.
 */
export function stepAxis(axis: AxisCore, p: Params, d: number, c: Constants, mat?: Material): Params {
  const pos = axis.toPos(axis.get(p), c, mat)
  const off = axis.off ?? 0
  let next = pos + d
  if (d > 0 ? pos < off : pos > off) next = Math.max(next, off)
  return axis.set({ ...p }, axis.fromPos(Math.min(1, Math.max(0, next)), c, mat))
}

/** `n + 1` edges on whole device pixels: translucent cells must neither overlap nor leave a gap */
export const cellEdges = (n: number, pixels: number): number[] => Array.from({ length: n + 1 }, (_, i) => Math.round((i * pixels) / n))

export type LabelSpot = { key: string; x: number; y: number; vertical: boolean; tw: number }

export type Dot = { x: number; y: number; r: number }

function gapToDot(s: LabelSpot, halfH: number, dot: Dot): number {
  const [w, h] = s.vertical ? [halfH, s.tw / 2] : [s.tw / 2, halfH]
  return Math.hypot(Math.max(0, Math.abs(dot.x - s.x) - w), Math.max(0, Math.abs(dot.y - s.y) - h)) - dot.r
}

/** px a moved name keeps from the point where there is room, or dragging on would push it cell by cell */
const DODGE = 24

/**
 * Cells count from the bottom left, `x` and `y` are px from there; the largest areas come first. A name keeps its place
 * from `before` (same cells, same size) until `dot` covers it, and also then if its area has no other room.
 */
export function labelSpots(cells: string[], nx: number, ny: number, cw: number, ch: number, width: (key: string) => number, halfH: number, dot?: Dot, before: LabelSpot[] = []): LabelSpot[] {
  const comp = new Int32Array(nx * ny).fill(-1)
  const groups: number[][] = []
  for (let s = 0; s < cells.length; s++) {
    if (!cells[s] || comp[s] >= 0) continue
    const g = [s]
    comp[s] = groups.length
    for (let j = 0; j < g.length; j++) {
      const k = g[j]
      const ix = k % nx
      for (const n of [ix > 0 ? k - 1 : -1, ix < nx - 1 ? k + 1 : -1, k - nx, k + nx]) {
        if (n >= 0 && n < cells.length && comp[n] < 0 && cells[n] === cells[s]) {
          comp[n] = groups.length
          g.push(n)
        }
      }
    }
    groups.push(g)
  }
  const run = (k: number, dx: number, dy: number) => {
    let ix = k % nx
    let iy = Math.floor(k / nx)
    let n = 0
    while (ix >= 0 && ix < nx && iy >= 0 && iy < ny && comp[iy * nx + ix] === comp[k]) {
      n++
      ix += dx
      iy += dy
    }
    return n
  }
  const half = (k: number, horizontal: boolean) => (horizontal ? Math.min(run(k, -1, 0), run(k, 1, 0)) : Math.min(run(k, 0, -1), run(k, 0, 1)))
  const out: LabelSpot[] = []
  for (const g of groups.sort((a, b) => b.length - a.length)) {
    if (g.length < 6) continue
    const key = cells[g[0]]
    const tw = width(key)
    const cx = g.reduce((a, k) => a + (k % nx), 0) / g.length
    const cy = g.reduce((a, k) => a + Math.floor(k / nx), 0) / g.length
    const options = (vertical: boolean) => {
      const found: { spot: LabelSpot; score: number; d: number }[] = []
      const across = Math.ceil(halfH / (vertical ? cw : ch) - 0.5)
      for (const k of g) {
        const ix = k % nx
        const iy = Math.floor(k / nx)
        let along = Infinity
        for (let o = -across; o <= across; o++) {
          const r = vertical ? iy * nx + ix + o : (iy + o) * nx + ix
          const inside = vertical ? ix + o >= 0 && ix + o < nx : iy + o >= 0 && iy + o < ny
          if (!inside || comp[r] !== comp[k]) {
            along = -Infinity
            break
          }
          along = Math.min(along, half(r, !vertical))
        }
        const room = (along - 0.5) * (vertical ? ch : cw) - tw / 2 - 4
        const side = (half(k, vertical) - 0.5) * (vertical ? cw : ch) - halfH
        if (room < 0 || side < 0) continue
        found.push({ spot: { key, x: (ix + 0.5) * cw, y: (iy + 0.5) * ch, vertical, tw }, score: Math.min(room, side), d: (ix - cx) ** 2 + (iy - cy) ** 2 })
      }
      return found.sort((p, q) => (Math.abs(p.score - q.score) > 1e-9 ? q.score - p.score : p.d - q.d))
    }
    const covered = (s: LabelSpot) => dot !== undefined && gapToDot(s, halfH, dot) < 0
    const kept = before.find((s) => s.key === key && comp[Math.floor(s.y / ch) * nx + Math.floor(s.x / cw)] === comp[g[0]])
    if (kept && !covered(kept)) {
      out.push(kept)
      continue
    }
    const all = [options(false), options(true)]
    const best = kept ?? (all[0][0] ?? all[1][0])?.spot
    if (!best) continue
    const free = (gap: number) => (o: { spot: LabelSpot }) => dot !== undefined && gapToDot(o.spot, halfH, dot) >= gap
    const moved = covered(best) ? all.map((o) => o.find(free(DODGE)) ?? o.find(free(0))).find((o) => o !== undefined) : undefined
    out.push(moved?.spot ?? best)
  }
  return out
}

export function mapOrder(nx: number, ny: number): number[] {
  const out: number[] = []
  const seen = new Uint8Array(nx * ny)
  for (const step of [8, 4, 2, 1]) {
    for (let iy = 0; iy < ny; iy += step) {
      for (let ix = 0; ix < nx; ix += step) {
        const k = iy * nx + ix
        if (!seen[k]) {
          seen[k] = 1
          out.push(k)
        }
      }
    }
  }
  return out
}

export function fillFromCoarse(cells: string[], known: Uint8Array, nx: number): string[] {
  const out = cells.slice()
  for (let k = 0; k < out.length; k++) {
    if (known[k]) continue
    const ix = k % nx
    const iy = Math.floor(k / nx)
    for (const step of [2, 4, 8]) {
      const c = (iy - (iy % step)) * nx + (ix - (ix % step))
      if (known[c]) {
        out[k] = cells[c]
        break
      }
    }
  }
  return out
}

export type MapJob = { sim: Sim; axes: [string, string]; params: Params; constants: Constants }

/** The same job wherever the point stands in the map: the values of both axes, which every cell sets anew, are those of the lower left corner */
export function mapJob({ sim, axes, params, constants }: MapJob): MapJob {
  const [x, y] = axes
  const mat = params.material as Material | undefined
  const [ax, ay] = [axisCore(sim, x, y), axisCore(sim, y, x)]
  const corner = ay.set(ax.set(params, ax.fromPos(0, constants, mat)), ay.fromPos(0, constants, mat))
  return { sim, axes, params: corner, constants }
}

/** Cells count from the bottom left; one without a result is empty */
export function mapCell({ sim, axes, params, constants }: MapJob): (k: number) => string {
  const ax = axisCore(sim, axes[0], axes[1])
  const ay = axisCore(sim, axes[1], axes[0])
  const mat = params.material as Material | undefined
  const model = MODELS[sim]
  return (k) => {
    let p: Params = { ...params }
    p = ax.set(p, ax.fromPos(((k % NX) + 0.5) / NX, constants, mat))
    p = ay.set(p, ay.fromPos((Math.floor(k / NX) + 0.5) / NY, constants, mat))
    try {
      const st = model.evaluate(p, constants, { quick: true })
      return limitsOfState(sim, p, st, constants).length ? FORBIDDEN : model.detect(st, constants).case
    } catch {
      return ''
    }
  }
}

/** Reports intermediate states, coarse cells first */
export async function computeMap(job: MapJob, report: (cells: string[], done: boolean) => void, stop: () => boolean, slice = 12): Promise<void> {
  const cell = mapCell(job)
  const cells: string[] = new Array(NX * NY).fill('')
  const known = new Uint8Array(NX * NY)
  const order = mapOrder(NX, NY)
  let i = 0
  while (i < order.length) {
    const t0 = performance.now()
    while (i < order.length && performance.now() - t0 < slice) {
      const k = order[i]
      cells[k] = cell(k)
      known[k] = 1
      i++
    }
    report(fillFromCoarse(cells, known, NX), i >= order.length)
    // lets messages in: a new job stops this one
    await new Promise((r) => setTimeout(r, 0))
    if (stop()) return
  }
}
