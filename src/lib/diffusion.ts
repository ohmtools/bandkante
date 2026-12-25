/**
 * Excess carriers in a neutral region: ∂c/∂t = −∂F/∂x − c/τ + g(x) with F = v·c − D·∂c/∂x.
 * Each place stands for the cell up to the middles between it and its neighbours.
 */
export interface Diffusion {
  D: number;
  tau: number;
  /** Drift towards +x, cm/s */
  v?: number;
  /** Generation in each cell, on average over it */
  g?: ArrayLike<number> | null;
  left: Edge;
  right: Edge;
}

/** What is given at an end: the density or the flux towards +x */
export type Edge = { value: number } | { flux: number };

export interface Solution {
  c: Float64Array;
  /** Towards +x, from the balance of the cells at the ends: so storage, recombination and flux add up */
  fluxLeft: number;
  fluxRight: number;
}

export const evenPlaces = (width: number, count: number) =>
  Float64Array.from({ length: count }, (_, i) => (width * i) / (count - 1));

/** `count` places from 0 to `width`, `first` apart at 0, each step longer than the last by the same factor */
export function growingPlaces(
  width: number,
  first: number,
  count: number,
): Float64Array {
  const steps = count - 1;
  if (first * steps >= width) return evenPlaces(width, count);
  let [least, most] = [0, Math.log(width / first) * 4];
  for (let i = 0; i < 60; i++) {
    const growth = (least + most) / 2;
    if (Math.expm1(growth / steps) / Math.expm1(growth) > first / width)
      least = growth;
    else most = growth;
  }
  return Float64Array.from({ length: count }, (_, i) =>
    i === steps
      ? width
      : (width * Math.expm1((least * i) / steps)) / Math.expm1(least),
  );
}

/** How much of each cell lies between `from` and `to`, 0 to 1 */
export const sharesWithin = (x: Float64Array, from: number, to: number) =>
  x.map((place, i) => {
    const start = i === 0 ? place : (x[i - 1] + place) / 2;
    const end = i === x.length - 1 ? place : (place + x[i + 1]) / 2;
    const inside = Math.min(end, to) - Math.max(start, from);
    return Math.max(0, inside) / (end - start);
  });

/** z/(e^z − 1) */
const bernoulli = (z: number) => (z === 0 ? 1 : z / Math.expm1(z));

/**
 * One implicit step: `dt` after the densities `before`, with the equation as it is at its end. Stable for any
 * length, and with fluxes by Scharfetter and Gummel nothing oscillates however strong the drift.
 */
export function diffuse(
  x: ArrayLike<number>,
  { D, tau, v = 0, g, left, right }: Diffusion,
  before: ArrayLike<number>,
  dt: number,
): Solution {
  const last = x.length - 1;
  const loss = 1 / dt + 1 / tau;
  const isGivenLeft = "value" in left;
  const isGivenRight = "value" in right;

  // The flux from i to i + 1 is forth[i]·c[i] − back[i]·c[i + 1].
  const forth = new Float64Array(last);
  const back = new Float64Array(last);
  const cell = new Float64Array(last + 1);
  let previous = 0;
  for (let i = 0; i < last; i++) {
    const h = x[i + 1] - x[i];
    const isAsBefore = i > 0 && Math.abs(h - previous) < 1e-9 * h;
    back[i] = isAsBefore ? back[i - 1] : (D / h) * bernoulli((v * h) / D);
    forth[i] = isAsBefore ? forth[i - 1] : (D / h) * bernoulli((-v * h) / D);
    cell[i] += h / 2;
    cell[i + 1] = h / 2;
    previous = h;
  }
  const gain = new Float64Array(last + 1);
  for (let i = 0; i <= last; i++)
    gain[i] = cell[i] * ((g ? g[i] : 0) + before[i] / dt);

  // Elimination from the left without a single difference, so nothing is lost in cells of any size
  const c = new Float64Array(last + 1);
  const pivot = new Float64Array(last + 1);
  let kept = 1;
  if (isGivenLeft) [c[0], pivot[0]] = [left.value, 1];
  else {
    pivot[0] = cell[0] * loss + forth[0];
    c[0] = gain[0] + left.flux;
    kept = (cell[0] * loss) / pivot[0];
  }
  for (let i = 1; i <= last; i++) {
    const rest = cell[i] * loss + back[i - 1] * kept;
    pivot[i] = i < last ? rest + forth[i] : rest;
    c[i] = gain[i] + (forth[i - 1] / pivot[i - 1]) * c[i - 1];
    kept = rest / pivot[i];
  }
  c[last] = isGivenRight ? right.value : (c[last] - right.flux) / pivot[last];
  for (let i = last - 1; i >= (isGivenLeft ? 1 : 0); i--)
    c[i] = (c[i] + back[i] * c[i + 1]) / pivot[i];

  const flux = (i: number) => forth[i] * c[i] - back[i] * c[i + 1];
  const balance = (i: number) => cell[i] * loss * c[i] - gain[i];
  return {
    c,
    fluxLeft: isGivenLeft ? flux(0) + balance(0) : left.flux,
    fluxRight: isGivenRight ? flux(last - 1) - balance(last) : right.flux,
  };
}

/** Where all comes to rest: a step without end */
export const steady = (x: ArrayLike<number>, equation: Diffusion) =>
  diffuse(x, equation, x, Infinity);

/** Length of the step after a time `passed` since the last cause, for the shortest lifetime and that of the process */
export const stepAfter = (passed: number, shortest: number, tau: number) =>
  Math.min(Math.max(1e-5 * shortest, 0.02 * passed), tau / 100);

/** Moments one after the other, each from the last one and only as far as somebody asks */
export function marching<Moment extends { t: number }>(
  first: Moment,
  next: (last: Moment) => Moment,
) {
  const moments = [first];
  return {
    /** The two moments around `t`, and how far it is from one to the other, 0 to 1 */
    around(t: number) {
      while (moments.at(-1)!.t < t) moments.push(next(moments.at(-1)!));
      let [before, after] = [0, moments.length - 1];
      while (after - before > 1) {
        const middle = (before + after) >> 1;
        if (moments[middle].t < t) before = middle;
        else after = middle;
      }
      const [from, to] = [moments[before], moments[after]];
      const share = after === before ? 0 : (t - from.t) / (to.t - from.t);
      return { from, to, share: Math.min(1, Math.max(0, share)) };
    },
    /** All up to `end` */
    until(end: number): readonly Moment[] {
      this.around(end);
      return moments.filter(({ t }) => t <= end);
    },
  };
}
