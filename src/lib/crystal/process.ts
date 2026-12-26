import type { Line } from "~/lib/chart";
import { clamp } from "~/lib/clamp";
import type { Glide, Process } from "~/lib/device";
import { diffusionAt, evenPlaces, marching, stepAfter } from "~/lib/diffusion";

import { type Equilibrium, equilibriumOf, lnSum } from "./equilibrium";
import { ambipolar } from "./excess";
import { fieldIn, isLit, isVoltage, solve, stateWith } from "./solve";
import type { CrystalState } from "./state";

/** The lens draws as many: a coarser grid shows steps where the light ends. */
const STEPS = 240;
const SHARES = evenPlaces(1, STEPS + 1);

/** From this share of the time on the pairs fade into the steady state, whatever little is still on its way. */
const FADE = 0.85;

const CONTACT = { value: 0 };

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

/** What the places of the grid miss */
const perCount = (exact: number, counted: number) =>
  counted > 0 ? exact / counted : 1;

const meanIn = ({ values }: CrystalState) => values.dnMean ?? 0;

/** Straight between the places of the grid */
const onGrid = (excess: Float64Array, length: number) => (x: number) => {
  const place = clamp((x / length) * STEPS, 0, STEPS);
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
  if (glide.isSteady || (shown.excessMax === 0 && !isLit(end)))
    return { duration, at: (t) => solve(glide.at(t), constants) };

  const barAt = (t: number) => equilibriumOf(glide.at(t), constants);
  const { length, light } = glide.to;
  const places = evenPlaces(length, STEPS + 1);
  const lit = isLit(end) ? end.light : null;
  const pairs = lit && { ...lit, g: light * constants.gmaxCrystal };
  const diffuse = diffusionAt(SHARES);

  const atFirst = {
    at: shown.excess,
    max: shown.excessMax,
    mean: meanIn(shown),
  };
  const sampled = places.map(shown.excess);
  // As many pairs as are shown, though the edges of the light fall between two places
  const perSample = perCount(atFirst.mean, measured(sampled).mean);
  const march = marching<Moment>(
    {
      t: 0,
      bar: barAt(0),
      excess: sampled.map((pairs) => pairs * perSample),
    },
    (last) => {
      const dt = stepAfter(last.t, tau);
      const t = last.t + dt;
      const bar = barAt(t);
      const E = fieldIn(bar.settings);
      const { D, mobility } = ambipolar(bar, E, measured(last.excess).max);
      const step = diffuse(
        {
          width: length,
          D,
          tau: bar.tau,
          v: mobility * E,
          lit: pairs,
          right: CONTACT,
        },
        last.excess,
        dt,
      );
      return { t, bar, excess: step.after(0) };
    },
  );

  const steady = places.map(end.excess);
  const counted = measured(steady);
  const stateOf = ({ t, bar, excess }: Moment) => {
    const k = Math.max(0, (t / duration - FADE) / (1 - FADE));
    const pairs = k > 0 ? faded(bar, excess, steady, k) : excess;
    const { max, mean } = measured(pairs);
    return stateWith(bar, {
      at: onGrid(pairs, length),
      max: max * mix(1, perCount(end.excessMax, counted.max), k),
      mean: mean * mix(1, perCount(meanIn(end), counted.mean), k),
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
      if (!isFlowing) return undefined;
      const moments = () => march.until(duration);
      return (current ??= {
        x: moments().map(({ t }) => t),
        y: moments().map((moment) => stateOf(moment).values.j ?? 0),
      });
    },
  };
}
