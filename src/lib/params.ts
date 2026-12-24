import { cv, DEFAULTS, type Constants, type Material } from '@/lib/constants'
import { formatTrim } from '@/lib/format'
import {
  BIPOLAR_UBE,
  BIPOLAR_UCE,
  CRYSTAL_U,
  junctionU,
  MOS_UBS,
  MOS_UDS,
  MOS_UGS,
  type VoltageMap,
} from '@/lib/sims/common'
import type { Sim } from '@/lib/sims'
import { QUANTITIES, type QuantityKey } from '@/lib/quantities'

export type Place =
  | 'thermo'
  | 'tile'
  | 'head'
  | 'lamp'
  | 'handle'
  | 'source'
  | 'gate'
  | 'menu'
  | 'popover'
  | 'drag'

export type ParamSpec = {
  key: string
  quantity: QuantityKey
  kind: 'lin' | 'log' | 'logOff' | 'voltage' | 'choice'
  place: Place
  min: number
  max: number
  /** 'logOff': the smallest value besides 0 */
  low?: number
  choices?: readonly string[]
  /** pos from 0 to 1; the range of a voltage depends on the material */
  fromPos: (pos: number, c?: Constants, material?: Material) => number
  toPos: (v: number, c?: Constants, material?: Material) => number
  step: number
}

const OFF_SHARE = 0.04

function lin(key: string, quantity: QuantityKey, place: Place, min: number, max: number, step = 0.01): ParamSpec {
  return {
    key,
    quantity,
    kind: 'lin',
    place,
    min,
    max,
    step,
    fromPos: (p) => min + (max - min) * clamp01(p),
    toPos: (v) => clamp01((v - min) / (max - min)),
  }
}

function log(key: string, quantity: QuantityKey, place: Place, min: number, max: number): ParamSpec {
  const a = Math.log10(min)
  const b = Math.log10(max)
  return {
    key,
    quantity,
    kind: 'log',
    place,
    min,
    max,
    step: 0.01,
    fromPos: (p) => 10 ** (a + (b - a) * clamp01(p)),
    toPos: (v) => clamp01((Math.log10(v) - a) / (b - a)),
  }
}

function logOff(key: string, quantity: QuantityKey, place: Place, min: number, max: number): ParamSpec {
  const a = Math.log10(min)
  const b = Math.log10(max)
  return {
    key,
    quantity,
    kind: 'logOff',
    place,
    min: 0,
    max,
    low: min,
    step: 0.01,
    fromPos: (p) => (p < OFF_SHARE ? 0 : 10 ** (a + ((b - a) * (clamp01(p) - OFF_SHARE)) / (1 - OFF_SHARE))),
    toPos: (v) => (v <= 0 ? 0 : OFF_SHARE + (1 - OFF_SHARE) * clamp01((Math.log10(v) - a) / (b - a))),
  }
}

/** −1…1 with 0 V in the middle, which arrow steps reach only up to rounding (0.49999999999999994, shown as −7.89·10⁻²⁵ µV) */
export function signedPos(p: number): number {
  const s = 2 * clamp01(p) - 1
  return Math.abs(s) < 1e-9 ? 0 : s
}

function voltage(key: string, quantity: QuantityKey, place: Place, map: (c: Constants, m?: Material) => VoltageMap): ParamSpec {
  const m0 = map(DEFAULTS)
  return {
    key,
    quantity,
    kind: 'voltage',
    place,
    min: m0.min,
    max: m0.max,
    step: 0.005,
    fromPos: (p, c = DEFAULTS, mat) => map(c, mat).toU(signedPos(p)),
    toPos: (v, c = DEFAULTS, mat) => (map(c, mat).toS(v) + 1) / 2,
  }
}

function choice(key: string, quantity: QuantityKey, place: Place, choices: readonly string[]): ParamSpec {
  return {
    key,
    quantity,
    kind: 'choice',
    place,
    min: 0,
    max: choices.length - 1,
    choices,
    step: 1,
    fromPos: (p) => Math.round(clamp01(p) * (choices.length - 1)),
    toPos: (v) => v / Math.max(1, choices.length - 1),
  }
}

/** Arrow steps reach 0, too, only up to rounding (10⁻¹⁷) */
function clamp01(p: number): number {
  return p < 1e-9 ? 0 : p > 1 ? 1 : p
}

/** Up to rounding: an arrow step there and back turns 0.65 V into 0.6500000000000001 V. The absolute part is for values around 0 V */
export function sameValue(a: unknown, b: unknown): boolean {
  if (typeof a !== 'number' || typeof b !== 'number') return a === b
  return Math.abs(a - b) <= Math.max(1e-9 * Math.max(Math.abs(a), Math.abs(b)), 1e-14)
}

const T = lin('T', 'T', 'thermo', 250, 450, 0.005)
const tau0 = log('tau0', 'tau0', 'popover', 10e-9, 100e-6)
const light = lin('light', 'light', 'lamp', 0, 1)
const hnu = lin('hnu', 'hnu', 'popover', 0.5, 3.5)

export const PARAMS: { [K in Sim]: readonly ParamSpec[] } = {
  crystal: [
    choice('material', 'Wg', 'menu', ['Si', 'Ge', 'GaAs', 'GaN', 'AlN', 'SiO2']),
    logOff('ND', 'ND', 'head', 1e13, 1e19),
    logOff('NA', 'NA', 'head', 1e13, 1e19),
    log('length', 'length', 'handle', 1e-4, 1000e-4),
    tau0,
    lin('T', 'T', 'thermo', 50, 800, 0.002),
    voltage('U', 'U', 'source', () => CRYSTAL_U),
    light,
    hnu,
  ],
  junction: [
    choice('material', 'Wg', 'menu', ['Si', 'Ge', 'GaAs', 'GaN']),
    log('NA', 'NA', 'head', 1e14, 1e19),
    log('ND', 'ND', 'head', 1e14, 1e19),
    log('Wp', 'Wp', 'handle', 0.1e-4, 300e-4),
    log('Wn', 'Wn', 'handle', 0.1e-4, 300e-4),
    tau0,
    choice('metal', 'NA', 'menu', ['p', 'metal']),
    T,
    voltage('U', 'U', 'source', (c, m) => junctionU(cv(c, 'Wg', m ?? 'Si'))),
    light,
    hnu,
  ],
  bipolar: [
    choice('type', 'NB', 'tile', ['npn', 'pnp']),
    log('NE', 'NE', 'head', 1e17, 1e20),
    log('WE', 'WE', 'handle', 0.1e-4, 300e-4),
    // more would make the base degenerate (N_V ≈ 10¹⁹ cm⁻³, p. 38)
    log('NB', 'NB', 'head', 1e15, 1e18),
    log('WB', 'WB', 'handle', 0.05e-4, 20e-4),
    log('NC', 'NC', 'head', 1e14, 1e18),
    log('WC', 'WC', 'handle', 0.1e-4, 300e-4),
    tau0,
    T,
    voltage('UBE', 'UBE', 'source', () => BIPOLAR_UBE),
    voltage('UCE', 'UCE', 'source', () => BIPOLAR_UCE),
  ],
  mosfet: [
    choice('type', 'NSub', 'tile', ['nfet', 'pfet']),
    log('NA', 'NSub', 'head', 1e15, 1e18),
    logOff('NK', 'NK', 'popover', 1e15, 1e18),
    lin('dox', 'dox', 'head', 2e-7, 20e-7),
    log('L', 'L', 'handle', 0.05e-4, 10e-4),
    T,
    voltage('UGS', 'UGS', 'gate', () => MOS_UGS),
    voltage('UDS', 'UDS', 'source', () => MOS_UDS),
    voltage('UBS', 'UBS', 'source', () => MOS_UBS),
  ],
}

export function spec(sim: Sim, key: string): ParamSpec {
  const s = PARAMS[sim].find((p) => p.key === key)
  if (!s) throw new Error(`Parameter ${key} is missing in ${sim}`)
  return s
}

/** `toPos` clamps, so a mark beyond the range would stand at the end of the track, at a wrong value */
export function onTrack(sp: ParamSpec, v: number, c?: Constants, material?: Material): boolean {
  return v >= sp.fromPos(0, c, material) - 1e-9 && v <= sp.fromPos(1, c, material) + 1e-9
}

export function fieldUnit(sp: ParamSpec): { unit: string; factor: number } {
  if (sp.key === 'light') return { unit: '%', factor: 0.01 }
  const units = QUANTITIES[sp.quantity].units
  if (sp.quantity === 'tau0') return { unit: 'µs', factor: 1e-6 }
  if (units[0].label === 'nm' && sp.key === 'dox') return { unit: 'nm', factor: 1e-7 }
  if (units[0].label === 'nm') return { unit: 'µm', factor: 1e-4 }
  const u = units.find((x) => x.factor === 1) ?? units[0]
  return { unit: u.label, factor: u.factor }
}

/** Both ends and the middle of a voltage slider. `sign` −1: the mirrored device (pnp, pFET) */
export function voltageEnds(sim: Sim, key: string, sign: number, c: Constants, material?: Material): [string, string, string] {
  const sp = spec(sim, key)
  const [low, high] = [formatTrim(-sp.fromPos(0, c, material)), formatTrim(sp.fromPos(1, c, material))]
  return sign < 0 ? [`+${low} V`, '0', `−${high} V`] : [`−${low} V`, '0', `+${high} V`]
}
