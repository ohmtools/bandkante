import type { Colour as ShadowColour } from "~/lib/shadows";

/** Lengths of lines and gaps, px. No gap is wider than this, or short pieces of a curve would be missing. */
export type Dash = readonly number[];
const GAP = 3;

const dashOf = (long: number, dots = 0): Dash => [
  long,
  GAP,
  ...Array.from({ length: dots }, () => [2, GAP]).flat(),
];

/** Of the curves of the state: the first one is solid. */
export const CURVE_DASHES: readonly Dash[] = [[], dashOf(8), dashOf(2)];

/** Each shadow has one: only what is there now is solid. */
export const SHADOW_DASHES: Readonly<Record<ShadowColour, Dash>> = {
  grey: dashOf(8),
  teal: dashOf(2),
  lime: dashOf(8, 1),
  amber: dashOf(18),
  violet: dashOf(8, 2),
  blue: dashOf(18, 1),
  orange: dashOf(18, 2),
};

/** As SVG has it, for lines and curves */
export const written = (dash: Dash) => dash.join(" ") || undefined;
