import { clamp } from "~/lib/clamp";
import { clean } from "~/lib/numbers";

const MOST_STEPS = 4;

/** …, 0.5, 1, 2, 5, 10, …: 1 for 0 */
const roundStep = (i: number) =>
  [1, 2, 5][((i % 3) + 3) % 3] * 10 ** Math.floor(i / 3);

/** Multiples of the smallest 1, 2 or 5 · 10ⁿ that leaves at most four steps, and `least` px between two lines on a `length` of px; but at least two of them: one number alone is no scale. */
export function ticks(
  from: number,
  to: number,
  { length = Infinity, least = 14 } = {},
): number[] {
  const span = to - from;
  if (!(span > 0 && span < Infinity)) return [];
  const steps = clamp(length / least, 1, MOST_STEPS);
  const smallest = (span / steps) * (1 - 1e-9);
  let i = 3 * Math.floor(Math.log10(smallest));
  while (roundStep(i) < smallest) i++;
  while (multiples(from, to, roundStep(i)).length < 2) i--;
  const step = roundStep(i);
  return multiples(from, to, step).map((at) => clean(at * step));
}

function multiples(from: number, to: number, step: number) {
  const first = Math.ceil(from / step - 1e-9);
  const last = Math.floor(to / step + 1e-9);
  return Array.from(
    { length: Math.max(0, last - first + 1) },
    (_, i) => first + i,
  );
}

/** Exponents of powers of ten; the step doubles until there are `least` px between two lines, as long as at least two of them are left. */
export function decades(
  from: number,
  to: number,
  step: number,
  { length = Infinity, least = 14 } = {},
): number[] {
  let wide = step;
  while (
    (wide / (to - from)) * length < least &&
    multiples(from, to, 2 * wide).length > 1
  )
    wide *= 2;
  return multiples(from, to, wide).map((at) => at * wide);
}
