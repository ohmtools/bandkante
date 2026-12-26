import { clamp } from "~/lib/clamp";

/**
 * Carriers in a neutral region: ∂c/∂t = −∂F/∂x − c/τ + g with F = v·c − D·∂c/∂x. What is given at the left
 * end comes last, see `Step`.
 */
export interface Diffusion {
  /** Of the region, cm */
  width: number;
  D: number;
  tau: number;
  /** Drift towards +x, cm/s */
  v?: number;
  /** Generation everywhere, and what the light adds between two places, cm from the left */
  g?: number;
  lit?: { g: number; from: number; to: number } | null;
  /** The density at the right end, or the flux out of it */
  right: { value: number } | { flux: number };
}

/** Where a step leads, for any density at the left end: a circuit may tell it only then. */
export interface Step {
  /** Into the region at its left end, from the balance of the first cell: so storage, recombination and flux add up */
  flux(left: number): number;
  after(left: number): Float64Array;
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

/** B(z) = z/(e^z − 1), where B(−z) = B(z) + z */
const bernoulli = (z: number) => (z === 0 ? 1 : z / Math.expm1(z));

/**
 * Steps in time at places given as shares of the width, 0 to 1. Each place stands for the cell up to the
 * middles between it and its neighbours. A step is implicit, so stable for any length, and with fluxes by
 * Scharfetter and Gummel nothing oscillates however strong the drift. What it returns holds until the next
 * step: all of them compute in the same memory.
 */
export function diffusionAt(places: Float64Array) {
  const last = places.length - 1;
  const memory = () => new Float64Array(last + 1);
  const ends = places.map(
    (place, i) => (place + places[Math.min(i + 1, last)]) / 2,
  );
  const cells = ends.map((end, i) => end - (i > 0 ? ends[i - 1] : 0));
  const [forth, back, gain, sum, share] = Array.from({ length: 5 }, memory);

  return (
    { width, D, tau, v = 0, g = 0, lit, right }: Diffusion,
    before: Float64Array,
    dt: number,
  ): Step => {
    // The flux from i to i + 1 is forth[i]·c[i] − back[i]·c[i + 1].
    for (let i = 0; i < last; i++) {
      const h = width * (places[i + 1] - places[i]);
      const z = (v * h) / D;
      const against = bernoulli(Math.abs(z));
      forth[i] = (D / h) * (against + Math.max(0, z));
      back[i] = (D / h) * (against + Math.max(0, -z));
    }
    for (let i = 0; i <= last; i++) {
      gain[i] = width * cells[i] * (g + before[i] / dt);
      if (!lit) continue;
      const from = Math.max(lit.from, i > 0 ? width * ends[i - 1] : 0);
      gain[i] += lit.g * Math.max(0, Math.min(lit.to, width * ends[i]) - from);
    }

    // Elimination from the right without a single difference, so nothing is lost in cells of any size:
    // c[i] = (sum[i] + forth[i − 1]·c[i − 1])·share[i]
    const loss = width * (1 / dt + 1 / tau);
    const isGiven = "value" in right;
    let kept = isGiven ? 1 : cells[last] * loss;
    share[last] = isGiven ? 1 : 1 / (kept + back[last - 1]);
    sum[last] = isGiven ? right.value : gain[last] - right.flux;
    kept *= share[last];
    for (let i = last - 1; i > 0; i--) {
      const rest = cells[i] * loss + forth[i] * kept;
      share[i] = 1 / (rest + back[i - 1]);
      sum[i] = gain[i] + back[i] * sum[i + 1] * share[i + 1];
      kept = rest * share[i];
    }
    const perDensity = cells[0] * loss + forth[0] * kept;
    const without = gain[0] + back[0] * sum[1] * share[1];
    return {
      flux: (left) => perDensity * left - without,
      after(left) {
        const c = memory();
        c[0] = left;
        for (let i = 1; i <= last; i++)
          c[i] = (sum[i] + forth[i - 1] * c[i - 1]) * share[i];
        if (isGiven) c[last] = right.value;
        return c;
      },
    };
  };
}

/** Shares of the main time: at a cause, after it, and the longest */
const [AT_ONCE, FIRST, LONGEST] = [1e-5, 1 / 200, 1 / 30];

/**
 * Length of the step after a time `passed` since the last cause: what that changes at once is there at once,
 * the first frame of a process takes some ten steps, each later one a few.
 */
export const stepAfter = (passed: number, tau: number) =>
  tau * (passed > 0 ? clamp(passed / tau / 3, FIRST, LONGEST) : AT_ONCE);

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
      return { from, to, share: clamp(share) };
    },
    /** All up to `end` */
    until(end: number): readonly Moment[] {
      this.around(end);
      return moments.filter(({ t }) => t <= end);
    },
  };
}
