import { decades, ticks } from "~/components/canvas/ticks";
import type { Axis } from "~/lib/chart";
import { powerOfTen, trimmed } from "~/lib/numbers";

/** Which values an axis holds and where they stand: 0 at its beginning, 1 at its end */
export interface Scale {
  /** Below 0 or above 1 outside the axis; NaN is nowhere. */
  shareOf(value: number): number;
  ticks: readonly { share: number; text: string }[];
}

const MOST_DECADES = 16;
const MARGIN = 0.06;
const HAIR = 1e-9;

export const isInside = (share: number) => share > -HAIR && share < 1 + HAIR;

type Ends = Pick<Axis, "from" | "to">;

/** From the lowest to the highest value, or to the given ends; the operating point always lies inside. */
function extentOf(
  values: readonly number[],
  point: number,
  { from, to }: Ends,
): [low: number, high: number] {
  const real = values.filter(Number.isFinite);
  const least = real.length ? real.reduce((a, b) => Math.min(a, b)) : 0;
  const most = real.length ? real.reduce((a, b) => Math.max(a, b)) : 0;
  const [low, high] = [from ?? least, to ?? most];
  return Number.isFinite(point)
    ? [Math.min(low, point), Math.max(high, point)]
    : [low, high];
}

function linearEnds(
  ends: Ends,
  values: readonly number[],
  point: number,
  isUpright: boolean,
): [from: number, to: number] {
  let [low, high] = extentOf(values, point, ends);
  // Relative: currents of 10⁻²⁰ have an extent, too.
  const isFlat = high - low <= HAIR * Math.max(Math.abs(low), Math.abs(high));
  const margin = isUpright && !isFlat ? MARGIN * (high - low) : 0;
  if (isFlat) high += Math.abs(low) || 1;
  if (ends.from === undefined && isUpright) low = low < 0 ? low - margin : 0;
  if (ends.to === undefined) high += margin;
  return [low, high];
}

/** Exponents; upright whole ones */
function logarithmicEnds(
  { from, to }: Ends,
  values: readonly number[],
  point: number,
  isUpright: boolean,
): [from: number, to: number] {
  const [low, high] = extentOf(values.map(Math.log10), Math.log10(point), {
    from: from && Math.log10(from),
    to: to && Math.log10(to),
  });
  const begin = isUpright ? Math.floor(low + HAIR) : low;
  const end = isUpright ? Math.ceil(high - HAIR) : high;
  if (end - begin < HAIR) return [begin, begin + 1];
  return [Math.max(begin, end - MOST_DECADES), end];
}

const stepOfDecades = (span: number) => (span <= 6 ? 1 : span <= 12 ? 2 : 4);

const linearNumbers = (values: readonly number[]) =>
  values.map((at) => ({ at, text: trimmed(at) }));

function numbersOf(from: number, to: number, isLog: boolean | undefined) {
  if (!isLog) return linearNumbers(ticks(from, to));
  const powers = decades(from, to, stepOfDecades(to - from));
  if (powers.length > 1)
    return powers.map((exponent) => ({
      at: 10 ** exponent,
      text: powerOfTen(exponent),
    }));
  // One number alone is no scale: 1, 2 and 5 times the powers, and where that is too rough even steps.
  const [low, high] = [10 ** from, 10 ** to];
  const between = decades(Math.floor(from), to, 1)
    .flatMap((exponent) => [1, 2, 5].map((by) => by * 10 ** exponent))
    .filter((at) => at >= low * (1 - HAIR) && at <= high * (1 + HAIR));
  return linearNumbers(between.length > 1 ? between : ticks(low, high));
}

/** `values` are those of the curves, `point` that of the operating point or NaN. */
export function scaleOf(
  axis: Axis,
  values: readonly number[],
  point: number,
  { isUpright = false } = {},
): Scale {
  const placeOf = axis.log ? Math.log10 : (axis.scale ?? ((value) => value));
  const [from, to] = axis.log
    ? logarithmicEnds(axis, values, point, isUpright)
    : linearEnds(axis, values, point, isUpright);
  const [first, last] = axis.log ? [from, to] : [placeOf(from), placeOf(to)];

  const hair = HAIR * (to - from);
  /** The scale of a slider ends with its track. */
  const isBeyond = (value: number) =>
    axis.scale !== undefined && (value < from - hair || value > to + hair);
  const shareOf = (value: number) => {
    const place = placeOf(value);
    return Number.isFinite(place) && !isBeyond(value)
      ? (place - first) / (last - first)
      : NaN;
  };
  return {
    shareOf,
    ticks: (axis.ticks ?? numbersOf(from, to, axis.log))
      .map(({ at, text }) => ({ share: shareOf(at), text }))
      .filter(({ share }) => isInside(share)),
  };
}
