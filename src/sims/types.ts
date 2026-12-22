import type { Constants } from '@/lib/constants'
import type { Palette } from '@/lib/draw/common'
import type { Frame } from '@/lib/frame'
import type { Dot, Flash, Plan } from '@/lib/particles'
import type { Region } from '@/lib/process'
import type { QuantityKey } from '@/lib/quantities'
import type { ShadowColor } from '@/lib/shadows'
import type { Detected, VoltageMap } from '@/lib/sims/common'
import type { Sim } from '@/lib/sims'

export type Params = Record<string, unknown>

export type ShownShadow = { id: string; params: Params; constants: Constants; color: ShadowColor; state: unknown; frame: Frame }

export type HeadItem =
  | { kind: 'slider'; key: string; label: () => string; swatch?: (p: Params) => 'n' | 'p' }
  | { kind: 'lamp' }
  | { kind: 'gate' }

export type TileItem =
  | { kind: 'material' }
  | { kind: 'lifetime' }
  | { kind: 'toggle'; key: string; label: () => string; text: (v: string) => string }
  | { kind: 'channel' }

export type HandleItem = { key: string; zone: number; side: 'left' | 'right'; strong?: boolean; label: () => string; hidden?: (p: Params) => boolean }

export type SourceItem = { key: string; at: 'center' | 'left' | 'right'; label: () => string }

export type BadgeItem<S = unknown> = {
  scalar: string
  quantity: QuantityKey
  // A key of FORMULAS; may depend on the parameters (pFET, swapped terminals) and the state (no B).
  formula: string | ((p: Params, s: S) => string)
  at: 'left' | 'right' | 'center' | 'base'
  prefix: string
}

export function badgeFormula<S>(b: BadgeItem<S>, p: Params, s: S): string {
  return typeof b.formula === 'function' ? b.formula(p, s) : b.formula
}

export type ValueRow = { quantity: QuantityKey; formula: string; value: number; label?: string }

export type MarkSpec = { key: string; at: number; label: string }

export type LensCtx = {
  ctx: CanvasRenderingContext2D
  pal: Palette
  W: number
  H: number
  lens: string
  frame: Frame
  shadows: readonly { frame: Frame; state: unknown; color: string }[]
  dots: Dot[]
  readhead: number | null
}

export type DeviceCtx = {
  ctx: CanvasRenderingContext2D
  pal: Palette
  W: number
  H: number
  frame: Frame
  dots: Dot[]
  flashes: Flash[]
  readhead: number | null
  fade: number
  // Lower edge of the effect's name over the picture, in px.
  nameBottom?: number
}

export type SimUI<S = unknown> = {
  sim: Sim
  initial: Params
  evaluate: (p: Params, c: Constants, opts?: { profiles?: boolean; quick?: boolean }) => S
  detect: (s: S, c: Constants) => Detected
  frame: (s: S) => Frame
  plan: (s: S, f: Frame) => Plan
  tauMain: (s: S) => number
  values: (s: S, c: Constants) => Record<string, number>
  lenses: readonly string[]
  charts: readonly string[]
  // The others start logarithmic where they have the toggle.
  linearCharts?: readonly string[]
  head: readonly HeadItem[]
  tiles: readonly TileItem[]
  handles: readonly HandleItem[]
  sources: readonly SourceItem[]
  badges: readonly BadgeItem<S>[]
  lensHint: (s: S, lens: string) => string | null
  drawDevice: (d: DeviceCtx, s: S, p: Params) => void
  drawLens: (l: LensCtx, s: S) => void
  // Decided on the main thread, so `needed` must stay cheap; the worker computes (lib/stored.ts).
  stored?: { needed: (from: S, to: S) => boolean; regions: (to: S) => Region[] }
  newDevice: (a: Params, b: Params) => boolean
  rows: (s: S) => ValueRow[]
  marks: (s: S, c: Constants, key: string) => MarkSpec[]
  drag?: { key: 'lamp' | 'cut'; zone: (f: Frame) => [number, number] }
  badgeAt: (f: Frame) => { u: number; bottom: boolean }
  readout: (s: S, f: Frame, u: number, lens: string) => { q: QuantityKey | string; v: number; unit?: string }[]
  // Particles per cm³ that one dot stands for.
  scale?: (s: S, f: Frame, dots: Dot[]) => { e: number; h: number } | null
  chart: (key: string, s: S, p: Params, c: Constants, opts: { log: boolean }) => ChartSpec
  // [x, y], in the order of the menu. Only pairs whose borders depend on both: the others mostly show
  // a single case.
  mapPairs: readonly (readonly [string, string])[]
  mapDefault: [string, string]
}

export type Series = {
  x: number[]
  y: number[]
  color: 'fg' | 'el' | 'ho' | 'fermi' | 'field' | 'lime' | 'ring' | 'red'
  width?: number
  dashed?: boolean
  label?: string
}

export type Axis = {
  label: string
  log?: boolean
  ticks?: { v: number; text: string }[]
  min?: number
  max?: number
  // Where the scale depends on the material: a shadow of another one is moved to the same voltages.
  map?: VoltageMap
}

export type ChartSpec = {
  x: Axis
  y: Axis
  series: Series[]
  point?: { x: number; y: number }
  ghostPoint?: { x: number; y: number } | null
  bars?: { label: string; v: number; color: Series['color']; highlight?: boolean }[]
  // `bottom`: the text stands below, where a falling curve leaves room.
  guides?: { x?: number; y?: number; text: string; bottom?: boolean }[]
  note?: string
  description: string
  scaleToggle?: boolean
}
