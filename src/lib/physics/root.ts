import { clamp } from "~/lib/clamp";

/**
 * The place between `from` and `to` where `f` changes its sign, within `tolerance`; without a
 * change the end where it is nearer to 0. Chandrupatla's method: a handful of steps for smooth
 * functions, halving for all others, infinite values included.
 */
export function root(
  f: (x: number) => number,
  from: number,
  to: number,
  tolerance: number,
): number {
  let x1 = from;
  let x2 = to;
  let f1 = f(x1);
  let f2 = f(x2);
  if (f1 === 0) return x1;
  if (f1 > 0 === f2 > 0) return Math.abs(f2) < Math.abs(f1) ? x2 : x1;

  let share = 0.5;
  for (;;) {
    const x = x1 + share * (x2 - x1);
    const value = f(x);
    let x3 = x1;
    let f3 = f1;
    if (value > 0 !== f1 > 0) {
      x3 = x2;
      f3 = f2;
      x2 = x1;
      f2 = f1;
    }
    x1 = x;
    f1 = value;

    const best = Math.abs(f2) < Math.abs(f1) ? x2 : x1;
    const least =
      (tolerance + 2 * Number.EPSILON * Math.abs(best)) / Math.abs(x2 - x1);
    if (least > 0.5 || f1 === 0) return best;

    const place = (x1 - x2) / (x3 - x2);
    const height = (f1 - f2) / (f3 - f2);
    const isSmooth = height ** 2 < place && (1 - height) ** 2 < 1 - place;
    share = isSmooth
      ? (f1 / (f2 - f1)) * (f3 / (f2 - f3)) +
        ((x3 - x1) / (x2 - x1)) * (f1 / (f3 - f1)) * (f2 / (f3 - f2))
      : 0.5;
    share = clamp(share, least, 1 - least);
  }
}
