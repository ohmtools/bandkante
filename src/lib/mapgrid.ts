// Landkarte der Effekte ohne Oberfläche: Achsen (welche Parameter sie setzen), Reihenfolge der Zellen
// grob zuerst, Rechnen der Fälle. Läuft im Web Worker (oder ersatzweise im Hauptprogramm).
import type { Constants, Material } from '@/lib/constants'
import { MODELS, type Params } from '@/lib/models'
import { limitsOfState } from '@/lib/limits'
import { signedPos, spec } from '@/lib/params'
import { voltageMap } from '@/lib/sims/common'
import type { Sim } from '@/lib/sims'

export const NX = 48
export const NY = 32

/** Zelle jenseits der Grenzen der Regler (src/lib/limits.ts): dorthin kommt der Punkt nicht */
export const FORBIDDEN = '-'

/** U_BC als Achse des Transistors: U_CE = U_BE − U_BC */
const UBC_MAP = voltageMap(0.9, 1, 10, 2)

/** Aus Differenzen gerechnet bleibt um 0 V ein Rest (1,1·10⁻¹⁶ V), den Feld und Link zeigten */
const settle = (U: number): number => (Math.abs(U) < 1e-9 ? 0 : U)

export type AxisCore = {
  fromPos: (p: number, c: Constants, mat?: Material) => number
  toPos: (v: number, c: Constants, mat?: Material) => number
  get: (p: Params) => number
  set: (p: Params, v: number) => Params
  /** Position des kleinsten Werts außer „ohne“ (0), bei Achsen, die damit beginnen */
  off?: number
}

/**
 * Was eine Achse setzt. U_BE neben U_BC hält U_BC fest (U_CE folgt); sonst ändert die Karte nur ihre
 * zwei Parameter, U_CE gehört dann zum Schlüssel der Karte.
 */
export function axisCore(sim: Sim, key: string, other = ''): AxisCore {
  if (sim === 'bipolar' && key === 'UBC') {
    return {
      fromPos: (p) => UBC_MAP.toU(signedPos(p)),
      toPos: (v) => (UBC_MAP.toS(v) + 1) / 2,
      get: (p) => settle((p.UBE as number) - (p.UCE as number)),
      set: (p, v) => ({ ...p, UCE: settle((p.UBE as number) - v) }),
    }
  }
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
 * Ein Schritt der Pfeiltasten auf einer Achse, `d` als Anteil ihrer Länge. Nur diese Achse wird
 * gesetzt: über die Position gerundet, läge der Wert der anderen knapp daneben (und bei N_E = N_B schon
 * jenseits der Grenze). „Ohne“ ist breiter als ein Schritt, also in einem Zug hinaus und hinein.
 */
export function stepAxis(axis: AxisCore, p: Params, d: number, c: Constants, mat?: Material): Params {
  const pos = axis.toPos(axis.get(p), c, mat)
  const off = axis.off ?? 0
  let next = pos + d
  if (d > 0 ? pos < off : pos > off) next = Math.max(next, off)
  return axis.set({ ...p }, axis.fromPos(Math.min(1, Math.max(0, next)), c, mat))
}

export type LabelSpot = { key: string; x: number; y: number; vertical: boolean; tw: number }

/**
 * Wo die Namen der Gebiete stehen: je zusammenhängendem Gebiet (ein Fall kann mehrere haben) an der
 * Zelle mit dem meisten Platz um den Text, waagrecht, wenn er hineinpasst, sonst senkrecht, sonst
 * gar nicht. Der Schwerpunkt taugt nicht: bei einem Band oder zwei Ecken läge er außerhalb.
 * Zellen von unten gezählt, `x`/`y` in Pixeln von links unten; die größten Gebiete zuerst.
 */
export function labelSpots(cells: string[], nx: number, ny: number, cw: number, ch: number, width: (key: string) => number, halfH: number): LabelSpot[] {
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
  // Läufe im eigenen Gebiet (die Zelle mitgezählt): links, rechts, unten, oben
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
    let best: { k: number; vertical: boolean; score: number; d: number } | null = null
    for (const vertical of [false, true]) {
      // quer zum Text: so viele Nachbarreihen, wie der Text hoch ist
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
        const score = Math.min(room, side)
        const d = (ix - cx) ** 2 + (iy - cy) ** 2
        if (!best || score > best.score + 1e-9 || (Math.abs(score - best.score) <= 1e-9 && d < best.d)) best = { k, vertical, score, d }
      }
      if (best) break
    }
    if (best) out.push({ key, x: ((best.k % nx) + 0.5) * cw, y: (Math.floor(best.k / nx) + 0.5) * ch, vertical: best.vertical, tw })
  }
  return out
}

/** Reihenfolge der Zellen: erst jede 8., dann jede 4., 2. und zuletzt jede Zelle */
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

/** Noch nicht gerechnete Zellen nehmen den Fall der nächsten groben Zelle links unten */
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

/** Rechnet die Karte, grob zuerst; `report` bekommt Zwischenstände, `stop` bricht ab */
export async function computeMap(job: MapJob, report: (cells: string[], done: boolean) => void, stop: () => boolean, slice = 12): Promise<void> {
  const { sim, axes, params, constants } = job
  const ax = axisCore(sim, axes[0], axes[1])
  const ay = axisCore(sim, axes[1], axes[0])
  const mat = params.material as Material | undefined
  const model = MODELS[sim]
  const cells: string[] = new Array(NX * NY).fill('')
  const known = new Uint8Array(NX * NY)
  const order = mapOrder(NX, NY)
  let i = 0
  while (i < order.length) {
    const t0 = performance.now()
    while (i < order.length && performance.now() - t0 < slice) {
      const k = order[i]
      let p: Params = { ...params }
      p = ax.set(p, ax.fromPos(((k % NX) + 0.5) / NX, constants, mat))
      p = ay.set(p, ay.fromPos((Math.floor(k / NX) + 0.5) / NY, constants, mat))
      try {
        const st = model.evaluate(p, constants, { quick: true })
        cells[k] = limitsOfState(sim, p, st, constants).length ? FORBIDDEN : model.detect(st, constants).case
      } catch {
        cells[k] = ''
      }
      known[k] = 1
      i++
    }
    report(fillFromCoarse(cells, known, NX), i >= order.length)
    // Nachrichten durchlassen (ein neuer Auftrag bricht diesen ab)
    await new Promise((r) => setTimeout(r, 0))
    if (stop()) return
  }
}
