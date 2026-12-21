// Die Parameter jeder Simulation (Abschnitt 4): Bereich, Art des Reglers, Ort auf der Werkbank.
// Ein Regler arbeitet mit einer Position von 0 bis 1; Spannungsregler gehen in beide Richtungen,
// 0 V liegt genau in der Mitte. Die Bereiche sind fest und stehen nicht in den Einstellungen.
import { cv, DEFAULTS, type Constants, type Material } from '@/lib/constants'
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
  /** „ohne“, dann logarithmisch: der kleinste Wert außer 0 */
  low?: number
  choices?: readonly string[]
  /** Position 0…1 zum Wert; bei Spannungen hängt der Bereich vom Material ab (U_max) */
  fromPos: (pos: number, c?: Constants, material?: Material) => number
  toPos: (v: number, c?: Constants, material?: Material) => number
  /** Schrittweite der Pfeiltasten als Anteil der Bahn */
  step: number
}

/** „ohne“ liegt auf den ersten 4 % der Bahn */
const OFF = 0.04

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

/** „ohne“, dann logarithmisch */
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
    fromPos: (p) => (p < OFF ? 0 : 10 ** (a + ((b - a) * (clamp01(p) - OFF)) / (1 - OFF))),
    toPos: (v) => (v <= 0 ? 0 : OFF + (1 - OFF) * clamp01((Math.log10(v) - a) / (b - a))),
  }
}

/**
 * Position 0…1 zur Stelle −1…1 um die 0 V in der Mitte. Pfeilschritte treffen die Mitte nur bis auf
 * Rundung (0,49999999999999994); ohne das Einrasten stünde dort −7,89·10⁻²⁵ µV statt 0 V.
 */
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

/** Auch der Anfang rastet ein: zehn Pfeilschritte ab 10 % Licht endeten sonst bei 10⁻¹⁷, die Lampe bliebe an */
function clamp01(p: number): number {
  return p < 1e-9 ? 0 : p > 1 ? 1 : p
}

/**
 * Derselbe Wert einer Einstellung? Zahlen bis auf den Rundungsrest der Regler: ein Pfeilschritt hin und
 * zurück macht aus 0,65 V 0,6500000000000001 V. Der feste Anteil gilt um 0 V.
 */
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
    // eine Basis über 10¹⁸ cm⁻³ wäre entartet (N_V ≈ 10¹⁹ cm⁻³, S. 38), kein Transistor des Skripts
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
  if (!s) throw new Error(`Parameter ${key} fehlt in ${sim}`)
  return s
}

/** Liegt der Wert im Bereich des Reglers? Eine Marke darüber hinaus stünde an seinem Ende, also falsch. */
export function onTrack(sp: ParamSpec, v: number, c?: Constants, material?: Material): boolean {
  return v >= sp.fromPos(0, c, material) - 1e-9 && v <= sp.fromPos(1, c, material) + 1e-9
}

/** Einheit eines Parameters im Eingabefeld und im Titel einer Achse der Landkarte */
export function fieldUnit(sp: ParamSpec): { unit: string; factor: number } {
  if (sp.key === 'light') return { unit: '%', factor: 0.01 }
  const units = QUANTITIES[sp.quantity].units
  if (sp.quantity === 'tau0') return { unit: 'µs', factor: 1e-6 }
  if (units[0].label === 'nm' && sp.key === 'dox') return { unit: 'nm', factor: 1e-7 }
  if (units[0].label === 'nm') return { unit: 'µm', factor: 1e-4 }
  const u = units.find((x) => x.factor === 1) ?? units[0]
  return { unit: u.label, factor: u.factor }
}
