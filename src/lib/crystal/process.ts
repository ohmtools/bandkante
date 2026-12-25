import type { Line } from "~/lib/chart";
import type { Glide, Process } from "~/lib/device";
import {
  diffuse,
  evenPlaces,
  marching,
  sharesWithin,
  stepAfter,
} from "~/lib/diffusion";

import { type Equilibrium, equilibriumOf, lnSum } from "./equilibrium";
import { ambipolar } from "./excess";
import { fieldIn, isLit, isVoltage, solve, stateWith } from "./solve";
import type { CrystalState } from "./state";

/** The lens draws as many: a coarser grid shows steps where the light ends. */
const STEPS = 240;

/** From this share of the time on the pairs fade into the steady state, whatever little is still on its way. */
const FADE = 0.85;

const CONTACTS = { left: { value: 0 }, right: { value: 0 } };

const mix = (a: number, b: number, k: number) => a + (b - a) * k;

/** A loop, for this is most of the time of a process if a function is called for each place. */
function measured(excess: Float64Array): { max: number; mean: number } {
  let [max, sum] = [0, 0];
  for (const pairs of excess) {
    if (pairs > max) max = pairs;
    sum += pairs;
  }
  return { max, mean: sum / STEPS };
}

const meanIn = ({ values }: CrystalState) => values.dnMean ?? 0;

/** Straight between the places of the grid */
const onGrid = (excess: Float64Array, length: number) => (x: number) => {
  const place = Math.min(Math.max((x / length) * STEPS, 0), STEPS);
  const i = Math.min(Math.floor(place), STEPS - 1);
  return mix(excess[i], excess[i + 1], place - i);
};

/** From one excess to the other by the logarithm of the minorities */
function faded(
  { n, p, lnN, lnP }: Equilibrium,
  from: Float64Array,
  to: Float64Array,
  k: number,
) {
  const lnFewest = Math.min(lnN, lnP);
  const ln = (excess: number) => lnSum(lnFewest, Math.log(excess));
  return from.map((excess, i) =>
    Math.max(0, Math.exp(mix(ln(excess), ln(to[i]), k)) - Math.min(n, p)),
  );
}

/** Another light, before or after with pairs of its own */
function isOtherLight(before: CrystalState, after: CrystalState) {
  const names = ["light", "hnu", "lamp"] as const;
  return (
    (isLit(before) || isLit(after)) &&
    names.some((name) => before.settings[name] !== after.settings[name])
  );
}

interface Moment {
  t: number;
  bar: Equilibrium;
  /** At the places of the grid */
  excess: Float64Array;
}

/** The pairs of the light on their way from those that are shown to the steady state of the new settings */
export function begin(
  shown: CrystalState,
  glide: Glide<"crystal">,
): Process<"crystal"> {
  const { constants } = shown;
  const { tau } = glide;
  const duration = 6 * tau;
  const end = solve(glide.to, constants);
  if (shown.excessMax === 0 && !isLit(end))
    return { duration, at: (t) => solve(glide.at(t), constants) };

  const barAt = (t: number) => equilibriumOf(glide.at(t), constants);
  const { length, light } = glide.to;
  const places = evenPlaces(length, STEPS + 1);
  const lit = isLit(end) ? end.light : null;
  const g =
    lit &&
    sharesWithin(places, lit.from, lit.to).map(
      (share) => share * light * constants.gmaxCrystal,
    );

  const atFirst = {
    at: shown.excess,
    max: shown.excessMax,
    mean: meanIn(shown),
  };
  const sampled = places.map(shown.excess);
  // As many pairs as are shown, though the edges of the light fall between two places
  const { mean } = measured(sampled);
  const perSample = mean > 0 ? atFirst.mean / mean : 1;
  const march = marching<Moment>(
    {
      t: 0,
      bar: barAt(0),
      excess: sampled.map((pairs) => pairs * perSample),
    },
    (last) => {
      const dt = stepAfter(last.t, Math.min(shown.tau, end.tau), tau);
      const t = last.t + dt;
      const bar = barAt(t);
      const E = fieldIn(bar.settings);
      const { D, mobility } = ambipolar(bar, E, measured(last.excess).max);
      const equation = { D, tau: bar.tau, v: mobility * E, g, ...CONTACTS };
      return { t, bar, excess: diffuse(places, equation, last.excess, dt).c };
    },
  );

  const steady = places.map(end.excess);
  const stateOf = ({ t, bar, excess }: Moment) => {
    const k = Math.max(0, (t / duration - FADE) / (1 - FADE));
    const { max, mean } = measured(excess);
    return stateWith(bar, {
      at: onGrid(k > 0 ? faded(bar, excess, steady, k) : excess, length),
      max: mix(max, end.excessMax, k),
      mean: mix(mean, meanIn(end), k),
    });
  };
  const at = (t: number): CrystalState => {
    if (t >= duration) return end;
    if (t <= 0) return stateWith(barAt(0), atFirst);
    const { from, to, share } = march.around(t);
    const excess = from.excess.map((pairs, i) =>
      mix(pairs, to.excess[i], share),
    );
    return stateOf({ t, bar: barAt(t), excess });
  };

  const isFlowing = isVoltage(shown.settings.U) || isVoltage(glide.to.U);
  let current: Line | undefined;
  return {
    duration,
    at,
    get current() {
      if (!isFlowing || !isOtherLight(shown, end)) return undefined;
      const moments = () => march.until(duration);
      return (current ??= {
        x: moments().map(({ t }) => t),
        y: moments().map((moment) => stateOf(moment).values.j ?? 0),
      });
    },
  };
}
