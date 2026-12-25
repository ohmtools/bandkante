/** A chart as data: real values, finished texts, no pixels. */
export interface Chart {
  x: Axis;
  y: Axis;
  curves: readonly Curve[];
  /** The operating point */
  point: { x: number; y: number } | null;
  guides: readonly Guide[];
  /** Instead of curves, side by side */
  bars?: readonly Bar[];
  /** What is read out, for the chart's name: "U = 450 mV, j = 0,00309 A/cm²" */
  values: string;
  /** Below the chart */
  note?: string;
}

export interface Axis {
  /** Quantity, symbol and unit; `_` lowers what follows it */
  title: string;
  log?: boolean;
  /** An end that is not given comes from the curves. */
  from?: number;
  to?: number;
  ticks?: readonly { at: number; text: string }[];
  /** For voltages as on their slider: where a value stands, rising */
  scale?: (value: number) => number;
}

/** Points in their order; NaN is a gap. */
export interface Line {
  x: ArrayLike<number>;
  y: ArrayLike<number>;
}

export interface Curve extends Line {
  colour: Colour;
  /** 2 if not said */
  width?: number;
  dashed?: boolean;
  /** For the legend */
  name?: string;
}

export interface Guide {
  axis: "x" | "y";
  at: number;
  text: string;
  /** Where the curve falls: its text stands at the bottom. */
  isLow?: boolean;
}

export interface Bar {
  name: string;
  value: number;
  colour: Colour;
  isCurrent: boolean;
}

/** Tokens of `colors.css` */
export type Colour =
  | "foreground"
  | "ring"
  | "warning"
  | "accent-red"
  | "kind-ue-border"
  | "kind-pr-border"
  | "kind-s-border"
  | "kind-tu-border"
  | "kind-wf-border";
