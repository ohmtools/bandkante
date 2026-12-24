import { shownScalar, type Process } from '@/lib/process'
import type { Sim } from '@/lib/sims'

/** The bench in px: its size, upper and lower edge of the device and of the row of sources, and the room `under` the device */
export type WireRoom = { W: number; H: number; dev: [number, number]; src: [number, number]; under: number }

/** `flow`: the scalar whose current runs in the wire, `main` that of the last badge */
export type WirePath = { d: string; flow: string }

/** `base`: where the wire of the base ends in the device, 0 to 1 */
export function wirePaths({ W, dev, src, under }: WireRoom, sim: Sim, sources: number, base: number): WirePath[] {
  const yDev = (dev[0] + dev[1]) / 2
  const ySrc = (src[0] + src[1]) / 2
  const x0 = 6
  const x1 = W - 6
  if (sources === 1) {
    const sw = Math.min(420, W - 32)
    const sl = (W - sw) / 2
    return [
      { d: `M${sl} ${ySrc}H${x0}V${yDev}H16`, flow: 'main' },
      { d: `M${W - 16} ${yDev}H${x1}V${ySrc}H${sl + sw}`, flow: 'main' },
    ]
  }
  // Each wire runs the way its current flows in the npn (nFET): into base and collector, out of the
  // emitter and split at the node between the two sources (j_E = j_B + j_C).
  const sw = Math.min(360, (W - 48) / 2)
  const below = src[1] + 6
  const node = W / 2
  const bip = sim === 'bipolar'
  const bx = bip ? 16 + base * (W - 32) : W / 2
  const [out, into, main] = bip ? ['jE', 'jB', 'jC'] : ['IS', 'IB', 'ID']
  const paths = [
    { d: `M16 ${yDev}H${x0}V${below}H${node}V${ySrc}`, flow: out },
    { d: `M${node} ${ySrc}H${16 + sw}`, flow: into },
    { d: `M${node} ${ySrc}H${W - 16 - sw}`, flow: main },
    { d: `M16 ${ySrc}H${x0 + 7}V${dev[1] + under}H${bx}V${dev[1]}`, flow: into },
    { d: `M${W - 16} ${ySrc}H${x1}V${yDev}H${W - 16}`, flow: main },
  ]
  if (sim === 'mosfet') paths.push({ d: `M${W / 2} ${dev[0] - 12}V${dev[0] + 24}`, flow: 'none' })
  return paths
}

/** px between two dots on a wire */
export const DOT_DISTANCE = 24

const flows = (j: number) => Math.abs(j) > 1e-12

/** px per second of the particle clock, by the logarithm of the current */
export const flowVelocity = (j: number) => (flows(j) ? -Math.sign(j) * (6 + 14 * Math.min(1, Math.log10(Math.abs(j) / 1e-12) / 13)) : 0)

/**
 * How far the dots on the wires have run, as a function of the particle clock: summed up, they would drift when
 * stepping back and forth. A new process sets a new anchor.
 */
export function wireFlow() {
  const wires = new Map<string, { process: Process; phase0: number; off0: number; v: number }>()
  return (wire: string, scalar: string, process: Process, t: number, phase: number): { flowing: boolean; offset: number } => {
    const last = wires.get(wire)
    const at = (w: { phase0: number; off0: number; v: number }) => (w.off0 + w.v * (phase - w.phase0)) % DOT_DISTANCE
    let now = last
    if (!now || now.process !== process) {
      now = { process, phase0: phase, off0: last ? at(last) : 0, v: flowVelocity(shownScalar(process, scalar, Math.max(process.duration, 0))) }
      wires.set(wire, now)
    }
    return { flowing: flows(shownScalar(process, scalar, t)), offset: at(now) }
  }
}
