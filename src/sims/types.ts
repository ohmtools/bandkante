import type { Constants } from '@/lib/constants'
import type { Palette } from '@/lib/draw/common'
import type { Frame } from '@/lib/frame'
import type { Dot, Flash, Plan } from '@/lib/particles'
import type { Region } from '@/lib/process'
import type { QuantityKey } from '@/lib/quantities'
import type { ShadowColor } from '@/lib/shadows'
import type { Detected } from '@/lib/sims/common'
import type { Sim } from '@/lib/sims'

export type Params = Record<string, unknown>

/** Ein Schatten, wie ihn Linse und Messung zeigen: Einstellungen, gerechneter Zustand, Bild */
export type ShownShadow = { id: string; params: Params; constants: Constants; color: ShadowColor; state: unknown; frame: Frame }

/** Ein Element der Kopfleiste über dem Bauelement */
export type HeadItem =
  /** swatch: Farbfeld des Gebiets (n blau, p orange) vor dem Titel */
  | { kind: 'slider'; key: string; label: () => string; swatch?: (p: Params) => 'n' | 'p' }
  | { kind: 'lamp' }
  | { kind: 'gate' }

/** Eine Kachel unter dem Thermometer */
export type TileItem =
  | { kind: 'material' }
  | { kind: 'lifetime' }
  | { kind: 'toggle'; key: string; label: () => string; text: (v: string) => string }
  | { kind: 'channel' }

/** Ein Griff an einer Grenze eines Gebiets: welche Weite, an welcher Grenze (Index in den Zonen) */
/** Griff an einer Gebietsgrenze; `hidden`: ohne das Gebiet (Metall statt p-Gebiet) kein Griff */
export type HandleItem = { key: string; edge: number; side: 'left' | 'right'; strong?: boolean; label: () => string; hidden?: (p: Params) => boolean }

/** Eine Quelle im Stromkreis */
export type SourceItem = { key: string; at: 'center' | 'left' | 'right'; label: () => string }

/** Eine Plakette auf einem Draht */
export type BadgeItem<S = unknown> = {
  scalar: string
  quantity: QuantityKey
  /** Schlüssel in FORMULAS, oder je nach Parametern (pFET, vertauschte Anschlüsse) und Zustand (ohne B) */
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
  /** Schatten: Bild, Zustand der Simulation und Farbe (Canvas) */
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
}

export type SimUI<S = unknown> = {
  sim: Sim
  initial: Params
  evaluate: (p: Params, c: Constants, opts?: { profiles?: boolean; quick?: boolean }) => S
  detect: (s: S, c: Constants) => Detected
  frame: (s: S) => Frame
  plan: (s: S, f: Frame) => Plan
  tauMain: (s: S) => number
  /** Werte für Formeln, Lesekopf und Messung */
  values: (s: S, c: Constants) => Record<string, number>
  lenses: readonly string[]
  charts: readonly string[]
  /** Diagramme, die linear beginnen (sonst logarithmisch, wo umschaltbar) */
  linearCharts?: readonly string[]
  head: readonly HeadItem[]
  tiles: readonly TileItem[]
  handles: readonly HandleItem[]
  sources: readonly SourceItem[]
  badges: readonly BadgeItem<S>[]
  /** Hinweis neben den Linsen-Tabs */
  lensHint: (s: S, lens: string) => string | null
  drawDevice: (d: DeviceCtx, s: S, p: Params) => void
  drawLens: (l: LensCtx, s: S) => void
  /**
   * Vorgänge mit gespeicherter Lösung (zeitabhängige Diffusion): ob ein Wechsel einen braucht (billig,
   * im Hauptprogramm) und wo seine Gebiete im Bild liegen. Gerechnet wird im Worker (lib/stored.ts).
   */
  stored?: { needed: (from: S, to: S) => boolean; regions: (to: S) => Region[] }
  /** ein anderes Bauelement (Überblenden) */
  newDevice: (a: Params, b: Params) => boolean
  /** Messwerte: drei Zeilen */
  rows: (s: S) => ValueRow[]
  /** Marken am Regler `key` als Wert des Parameters */
  marks: (s: S, c: Constants, key: string) => MarkSpec[]
  /** Wo das Licht hinfällt / der Schnitt liegt (Parameter, der im Bild gezogen wird) */
  drag?: { key: 'lamp' | 'cut'; zone: (f: Frame) => [number, number] }
  /** Lage der Effekt-Plakette im Bauelement (u, oben oder unten) */
  badgeAt: (f: Frame) => { u: number; bottom: boolean }
  /** Lesekopf: was an der Stelle u gilt */
  readout: (s: S, f: Frame, u: number, lens: string) => { q: QuantityKey | string; v: number; unit?: string }[]
  /** Messwerte fürs Lesen der Lupe: wie viele Teilchen je cm³ ein Punkt bedeutet */
  scale?: (s: S, f: Frame, dots: Dot[]) => { e: number; h: number } | null
  /** Ein Diagramm der Messung */
  chart: (key: string, s: S, p: Params, c: Constants, opts: { log: boolean }) => ChartSpec
  /**
   * Die Paare, die sich lohnen: die Grenzen der Fälle hängen von beiden ab und das Skript bespricht
   * diesen Zusammenhang. Andere Paare zeigten meist nur einen Fall. Je Paar [x, y], in dieser
   * Reihenfolge im Menü der Landkarte.
   */
  mapPairs: readonly (readonly [string, string])[]
  /** eins der Paare, in derselben Richtung */
  mapDefault: [string, string]
}

/** Ein Diagramm der Messung: Achsen, Kurven, Punkte, Marken */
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
  /** Werte für die Beschriftung; Text je Wert */
  ticks?: { v: number; text: string }[]
  min?: number
  max?: number
}

export type ChartSpec = {
  x: Axis
  y: Axis
  series: Series[]
  /** Arbeitspunkt (rot, mit gestrichelter Linie zur Achse) */
  point?: { x: number; y: number }
  /** weitere graue Punkte (Schatten) */
  ghostPoint?: { x: number; y: number } | null
  /** Balken (Bandlücken) */
  bars?: { label: string; v: number; color: Series['color']; highlight?: boolean }[]
  /** senkrechte oder waagrechte Hilfslinien mit Text; `bottom`: er steht unten, wo unter einer fallenden Kurve Platz ist */
  guides?: { x?: number; y?: number; text: string; bottom?: boolean }[]
  /** Text unter dem Diagramm (Erklärung, Werte) */
  note?: string
  /** Textbeschreibung mit den aktuellen Werten */
  description: string
  /** linear/log umschaltbar */
  scaleToggle?: boolean
}
