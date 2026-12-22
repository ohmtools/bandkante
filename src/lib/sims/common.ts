import type { Constants } from '@/lib/constants'

/** x in cm from the left contact, n and p in cm⁻³, energies in eV */
export type Profiles = {
  x: Float64Array
  n: Float64Array
  p: Float64Array
  WL: Float64Array
  WV: Float64Array
  WFn: Float64Array
  WFp: Float64Array
  /** E in V/cm, phi in V, rho in A·s/cm³ */
  E: Float64Array
  phi: Float64Array
  rho: Float64Array
  /** Space charge per section of the depletion zones, ϱ uniform, E linear from E0 to E1: the highly doped side is often
   * a thousand times narrower than the other and would fall between two points of x */
  blocks?: ChargeBlock[]
}

export type ChargeBlock = { x0: number; x1: number; rho: number; E0: number; E1: number }

export type Zone = {
  from: number
  to: number
  kind: 'p' | 'n' | 'rlz' | 'metal' | 'i'
  /** width on screen; all shares add up to 1 */
  share: number
}

export type Detected = { case: string; hints: string[] }

export type Model<P, S> = {
  initial: P
  evaluate: (p: P, c: Constants, opts?: { profiles?: boolean }) => S
  detect: (s: S, c: Constants) => Detected
}

export function emptyProfiles(n: number): Profiles {
  const f = () => new Float64Array(n)
  return { x: f(), n: f(), p: f(), WL: f(), WV: f(), WFn: f(), WFp: f(), E: f(), phi: f(), rho: f() }
}

export type VoltageMap = {
  toU: (s: number) => number
  toS: (U: number) => number
  /** like toS, but goes on beyond the ends of the slider */
  toAxis: (U: number) => number
  min: number
  max: number
}

/** Slider position s from −1 to 1, 0 V in the middle: a·s^ka above, −b·|s|^kb below */
export function voltageMap(a: number, ka: number, b: number, kb: number): VoltageMap {
  const toAxis = (U: number) => (U >= 0 ? (U / a) ** (1 / ka) : -((-U / b) ** (1 / kb)))
  return {
    toU: (s) => (s >= 0 ? a * s ** ka : -b * (-s) ** kb),
    toS: (U) => Math.max(-1, Math.min(1, toAxis(U))),
    toAxis,
    min: -b,
    max: a,
  }
}

export function junctionUmax(Wg: number): number {
  return Wg <= 1.2 ? 1 : 1.05 * Wg
}

export const CRYSTAL_U = voltageMap(20, 2, 20, 2)
export const junctionU = (Wg: number) => voltageMap(junctionUmax(Wg), 1, 16, 2)
export const BIPOLAR_UBE = voltageMap(0.9, 1, 5, 2)
export const BIPOLAR_UCE = voltageMap(10, 2, 2, 2)
export const MOS_UGS = voltageMap(3, 1, 3, 1)
export const MOS_UDS = voltageMap(5, 2, 1, 2)
export const MOS_UBS = voltageMap(0.5, 1, 3, 2)
