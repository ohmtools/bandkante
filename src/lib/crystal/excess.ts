import { clamp } from "~/lib/clamp";
import type { LitPart } from "~/lib/light";
import { root, velocity } from "~/lib/physics";

import type { Equilibrium } from "./equilibrium";

/** Pairs beyond equilibrium along the bar, cm⁻³ */
export interface Excess {
  at(x: number): number;
  max: number;
  mean: number;
}

const NO_EXCESS: Excess = { at: () => 0, max: 0, mean: 0 };

/** Velocities in the field E: electrons move against it, holes along it */
export const velocities = ({ material, mun, mup }: Equilibrium, E: number) => ({
  vn: velocity(material.electrons, mun, -E),
  vp: velocity(material.holes, mup, E),
});

/** How an excess of the greatest value `max` diffuses and drifts in the field E: for a weak one like the minorities */
export function ambipolar(equilibrium: Equilibrium, E: number, max: number) {
  const { n, p, mun, mup, material } = equilibrium;
  const { vn, vp } = velocities(equilibrium, E);
  // Saturation holds for the excess, too: else it would outrun the carriers it consists of.
  const [inFieldN, inFieldP] = E === 0 ? [mun, mup] : [-vn / E, vp / E];
  // Shares of the total, for both may lie below the smallest number
  const all = n + p + 2 * max;
  const electrons = all > 0 ? (n + max) / all : 0.5;
  const holes = 1 - electrons;
  return {
    D: material.UT / (electrons / mup + holes / mun),
    mobility:
      all > 0 ? (n - p) / all / (electrons / inFieldP + holes / inFieldN) : 0,
  };
}

interface Steady {
  D: number;
  v: number;
  tau: number;
  g: number;
  from: number;
  to: number;
  length: number;
}

/**
 * The steady excess of D·c″ − v·c′ − c/τ + g = 0 with g between `from` and `to` and c = 0 at both ends:
 * what the light would give in an endless bar less two e-functions from the contacts. No exponent is above 0.
 */
function steadyExcess({ D, v, tau, g, from, to, length }: Steady): Excess {
  const spread = Math.sqrt(v * v + (4 * D) / tau);
  const large = (Math.abs(v) + spread) / (2 * D);
  const small = 1 / (D * tau * large);
  // e^(−right·x) decays to the right, e^(left·x) to the left.
  const [left, right] = v > 0 ? [large, small] : [small, large];
  const toRight = (x: number) => Math.exp(-right * Math.max(0, x));
  const toLeft = (x: number) => Math.exp(left * Math.min(0, x));

  const [partRight, partLeft] = [g / (spread * right), g / (spread * left)];
  const endless = (x: number) =>
    partRight * (toRight(x - to) - toRight(x - from)) +
    partLeft * (toLeft(x - from) - toLeft(x - to));
  const [atStart, atEnd] = [endless(0), endless(length)];
  const across = -Math.expm1(-(left + right) * length);
  const fromStart = (atStart - atEnd * toLeft(-length)) / across;
  const fromEnd = (atEnd - atStart * toRight(length)) / across;
  const at = (x: number) =>
    x <= 0 || x >= length
      ? 0
      : Math.max(
          0,
          endless(x) - fromStart * toRight(x) - fromEnd * toLeft(x - length),
        );

  // Under the light c = g·τ − a·e^(−right·(x − from)) − b·e^(left·(x − to)).
  const a = partRight + fromStart * toRight(from);
  const b = partLeft + fromEnd * toLeft(to - length);
  const highest =
    (Math.log((a * right) / (b * left)) + left * to + right * from) /
    (left + right);

  // The time that each pair of the light stays, not c, is added up: where strong drift sweeps the pairs out,
  // the terms of c cancel to rounding noise.
  const lit = to - from;
  const share = (rate: number, width: number) => -Math.expm1(-rate * width);
  const leaving =
    (share(right, length) * toLeft(-from) * share(left, lit)) / left +
    (share(left, length) * toRight(length - to) * share(right, lit)) / right;
  return {
    at,
    max: at(clamp(highest, from, to)),
    mean: (g * tau * Math.max(0, lit - leaving / across)) / length,
  };
}

/** The steady excess of the light. How it moves depends on its greatest value and that on how it moves. */
export function excessOfLight(
  equilibrium: Equilibrium,
  E: number,
  light: LitPart | null,
): Excess {
  const { settings, constants, tau } = equilibrium;
  const g = constants.gmaxCrystal * settings.light;
  if (!light?.isStrongEnough || light.to <= light.from) return NO_EXCESS;
  const moving = (max: number) => {
    const { D, mobility } = ambipolar(equilibrium, E, max);
    const { from, to } = light;
    const v = mobility * E;
    return steadyExcess({ D, v, tau, g, from, to, length: settings.length });
  };
  // Too small a guess comes out greater, too great a one smaller: there is one that agrees.
  const lnMost = Math.log(g * tau);
  const lnMax = root(
    (ln) => Math.log(moving(Math.exp(ln)).max) - ln,
    lnMost - 40,
    lnMost,
    1e-9,
  );
  return moving(Math.exp(lnMax));
}
