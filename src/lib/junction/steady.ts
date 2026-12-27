import type { Constants } from "~/lib/constants";
import { root } from "~/lib/physics";
import type { SettingsOf } from "~/lib/settings";

import {
  type Doped,
  type Junction,
  junctionAt,
  type Neutral,
  type Point,
  pointAt,
  thermalCurrent,
} from "./model";

/** The junction in its circuit */
export interface Operation {
  junction: Junction;
  /** With the currents that flow, whatever keeps them up */
  point: Point;
  /** Bulk resistance, Ω·cm² */
  R: number;
  /** dj/dU at the terminals, S/cm² */
  gd: number;
  /** No temperature is stable: it is the highest that is looked at. */
  isRunaway: boolean;
}

/** Where a function that rises is 0, sought from `guess` in steps that double from the first */
export function rootFrom(
  rising: (x: number) => number,
  guess: number,
  first: number,
  tolerance = 1e-18,
): number {
  const value = rising(guess);
  if (value === 0) return guess;
  // Smaller ones would not change the guess.
  const least = Math.max(first, Number.EPSILON * Math.abs(guess));
  const step = value > 0 ? -least : least;
  let near = guess;
  for (let k = 1; k < 2 ** 60; k *= 2) {
    const far = guess + k * step;
    if (rising(far) > 0 !== value > 0)
      return root(rising, near, far, tolerance);
    near = far;
  }
  return NaN;
}

const slopeOf = (f: (x: number) => number, at: number, step: number) =>
  (f(at + step) - f(at - step)) / (2 * step);

function resistance({ material: { q }, p, n }: Junction, point: Point) {
  const of = ({ majority, minority, L, mobility }: Doped, part: Neutral) => {
    const { width, excess } = part;
    const mean = p ? (Math.max(0, excess) * Math.min(1, L / width)) / 2 : 0;
    return (
      width /
      (q *
        ((majority + mean) * mobility.majority +
          (minority + mean) * mobility.minority))
    );
  };
  return of(n, point.n) + (p && point.p ? of(p, point.p) : 0);
}

/** The bulk of a pn junction is that of the voltage at the terminals, strong injection included. */
export const bulkResistance = (junction: Junction, U: number) =>
  resistance(junction, pointAt(junction, Math.min(U, 0.9 * junction.UD)));

const LEAST_ACROSS_BULK = 1e-6;

/** In the avalanche U_j sticks to −U_BR: only the voltage that is left for the bulk tells the current. */
export function withBreakdown(point: Point, U: number, R: number): Point {
  if (point.Uj >= 0 || point.Uj - U < LEAST_ACROSS_BULK) return point;
  const j = (U - point.Uj) / R;
  if (Math.abs(j - point.j) <= 1e-6 * Math.abs(j)) return point;
  const others = thermalCurrent(point) + point.jT + point.jph;
  return { ...point, j, jBR: j - others };
}

/** The junction and its bulk at the voltage U, at a temperature that is known */
export function operate(junction: Junction, U: number) {
  const ofBulk = junction.p ? bulkResistance(junction, U) : null;
  const resistanceAt = (point: Point) => ofBulk ?? resistance(junction, point);
  const left = (Uj: number) => {
    const point = pointAt(junction, Uj);
    return Uj - U + resistanceAt(point) * point.j;
  };
  const Uj = rootFrom(left, U, Math.min(Math.abs(left(U)), Math.abs(U) + 1));
  const point = pointAt(junction, Uj);
  const R = resistanceAt(point);
  return { point: withBreakdown(point, U, R), R };
}

/** dj/dU_j. One part after the other: a constant photocurrent would swallow the changes of all others. */
function slopeOfCurrent(junction: Junction, Uj: number, step: number) {
  const [before, after] = [-step, step].map((by) => {
    const { p, n, jTh, jRLZ, jT, jph, jBR } = pointAt(junction, Uj + by);
    return [p?.j ?? 0, n.j, jTh, jRLZ, jT, jph, jBR];
  });
  const change = after.reduce((sum, j, part) => sum + (j - before[part]), 0);
  return change / (2 * step);
}

/** dj/dU at the terminals, for the junction as it is and its bulk */
export function conductance(
  junction: Junction,
  { Uj, j }: Point,
  U: number,
  R: number,
) {
  const { UBR, isAvalanche } = junction.breakdown;
  const untilEndless = Uj < 0 && isAvalanche ? UBR + Uj : Infinity;
  const step = Math.min(1e-5, untilEndless / 1000);
  const g = step > 1e-12 ? slopeOfCurrent(junction, Uj, step) : Infinity;
  if (junction.p) {
    const change = slopeOf((x) => bulkResistance(junction, x), U, 1e-5);
    return (1 - j * change) / (1 / g + R);
  }
  const change = slopeOf(
    (x) => resistance(junction, pointAt(junction, x)),
    Uj,
    1e-5,
  );
  return 1 / ((1 + j * change) / g + R);
}

const STEPS_OF_HEAT = 60;

/** Self-heating in reverse: the lowest temperature that the current keeps up */
export function operateAt(
  settings: SettingsOf["junction"],
  constants: Constants,
): Operation {
  const { T, U } = settings;
  const { Rth, dTmax } = constants;
  const at = (Tj: number, isRunaway = false): Operation => {
    const junction = junctionAt(settings, constants, Tj);
    const { point, R } = operate(junction, U);
    const gd = conductance(junction, point, U, R);
    return { junction, point, R, gd, isRunaway };
  };
  if (U >= 0) return at(T);

  const heatAt = (Tj: number) => {
    const { point } = operate(junctionAt(settings, constants, Tj), U);
    return Rth * Math.abs(U * thermalCurrent(point));
  };
  // Most junctions hardly get warm: there the heat of the heated one is already the answer.
  const heat = heatAt(T);
  const next = heatAt(T + Math.min(heat, dTmax));
  if (Math.abs(next - heat) <= 1e-9) return at(T + next);

  const missing = (Tj: number) => Tj - T - heatAt(Tj);
  for (let k = 1; k <= STEPS_OF_HEAT; k++) {
    const [from, to] = [k - 1, k].map((i) => T + (i * dTmax) / STEPS_OF_HEAT);
    if (missing(to) >= 0) return at(root(missing, from, to, 1e-9));
  }
  return at(T + dTmax, true);
}
