// Landkarte der Effekte ohne Oberfläche: Achsen (welche Parameter sie setzen), Reihenfolge der Zellen
// grob zuerst, Rechnen der Fälle. Läuft im Web Worker (oder ersatzweise im Hauptprogramm).
import type { Constants, Material } from '@/lib/constants'
import { MODELS, type Params } from '@/lib/models'
import { limitsOfState } from '@/lib/limits'
import { spec } from '@/lib/params'
import { voltageMap } from '@/lib/sims/common'
import type { Sim } from '@/lib/sims'

export const NX = 48
export const NY = 32

/** Zelle jenseits der Grenzen der Regler (src/lib/limits.ts): dorthin kommt der Punkt nicht */
export const FORBIDDEN = '-'

/** U_BC als Achse des Transistors: U_CE = U_BE − U_BC */
const UBC_MAP = voltageMap(0.9, 1, 10, 2)

export type AxisCore = {
  fromPos: (p: number, c: Constants, mat?: Material) => number
  toPos: (v: number, c: Constants, mat?: Material) => number
  get: (p: Params) => number
  set: (p: Params, v: number) => Params
}

/**
 * Was eine Achse setzt. U_BE neben U_BC hält U_BC fest (U_CE folgt); sonst ändert die Karte nur ihre
 * zwei Parameter, U_CE gehört dann zum Schlüssel der Karte.
 */
export function axisCore(sim: Sim, key: string, other = ''): AxisCore {
  if (sim === 'bipolar' && key === 'UBC') {
    return {
      fromPos: (p) => UBC_MAP.toU(2 * p - 1),
      toPos: (v) => (UBC_MAP.toS(v) + 1) / 2,
      get: (p) => (p.UBE as number) - (p.UCE as number),
      set: (p, v) => ({ ...p, UCE: (p.UBE as number) - v }),
    }
  }
  const sp = spec(sim, key)
  return {
    fromPos: (p, c, mat) => sp.fromPos(p, c, mat),
    toPos: (v, c, mat) => sp.toPos(v, c, mat),
    get: (p) => p[key] as number,
    set: (p, v) => (sim === 'bipolar' && key === 'UBE' && other === 'UBC' ? { ...p, UBE: v, UCE: v - ((p.UBE as number) - (p.UCE as number)) } : { ...p, [key]: v }),
  }
}

/** Die Partner einer Achse unter den Paaren der Simulation, in der Reihenfolge der Auswahl */
export function partners(ui: { mapAxes: readonly string[]; mapPairs: readonly (readonly [string, string])[] }, a: string): string[] {
  const set = new Set(ui.mapPairs.flatMap(([x, y]) => (x === a ? [y] : y === a ? [x] : [])))
  return ui.mapAxes.filter((k) => set.has(k))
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
