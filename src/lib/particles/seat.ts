import { clamp } from "~/lib/clamp";
import type { Span } from "~/lib/places";

import { mix, smooth } from "~/lib/mix";
import { chance } from "./random";
import type { Group, Spread } from "./standing";

/** Steps that spread every number of places evenly and do not beat with each other */
const STEP_U = 0.618034;
const STEP_V = 0.56984;
/** The first place, so that none comes near a contact */
const START = 0.2295;
/** Of the height: less of it, and many dots would stand in rows. */
const SCATTER = 0.2;

const MARGIN = 0.01;
const JITTER_U = 0.006;
export const JITTER_V = 0.01;

/** Softly between −1 and 1, with two periods of its own between 1 s and 3.5 s */
export function swayAt(
  time: number,
  group: number,
  slot: number,
  what: number,
) {
  const wave = (which: number) => {
    const period = 1 + 2.5 * chance(group, slot, which);
    return Math.sin(2 * Math.PI * (time / period + chance(slot, which, group)));
  };
  return (wave(4 * what) + wave(4 * what + 1)) / 2;
}

/**
 * How far the group had drifted when the last leg of a carrier began and ended. Whoever would meanwhile have come to
 * the contact leaves there after the leg, and comes in at the other one within a second.
 */
interface OnLeg {
  from: number;
  /** Not while it is still under way; `since`: s after its end */
  over?: { to: number; since: number };
}

/** Where the carrier with a number belongs in its group, without the sway; it drifts from one contact to the other. */
export function seatOf(
  { from, to, top, bottom, aside }: Group,
  index: number,
  slot: number,
  { u0, u1 }: Span,
  drifted: number,
  leg?: OnLeg,
  spread?: Spread,
) {
  const width = (u1 - u0) * (to - from);
  const margin = Math.min(MARGIN, width / 4);
  const inner = width - 2 * margin;
  // Partners in the bar have the same seat, side by side.
  const series = aside === undefined ? index : 0;
  const beside = aside === undefined ? 0 : aside / inner;
  const first = START + 0.37 * series + slot * STEP_U + beside;
  const lapAt = (drifted: number) => Math.floor(first + drifted);
  const lap = lapAt(leg && !leg.over ? leg.from : drifted);
  let share = clamp(first + drifted - lap);
  if (leg?.over && lap === lapAt(leg.over.to)) {
    const come = smooth(leg.over.since);
    if (lap > lapAt(leg.from)) share *= come;
    else if (lap < lapAt(leg.from)) share = 1 - (1 - share) * come;
  }
  if (spread) share = spread(share);
  const height =
    0.05 +
    0.9 * ((0.3 + 0.21 * series + slot * STEP_V) % 1) +
    SCATTER * (chance(series, slot, 9) - 0.5);
  return {
    u: mix(u0, u1, from) + margin + inner * share,
    v: mix(top, bottom, height),
    /** So often it has come in again. */
    lap,
    sway: Math.min(JITTER_U, 0.6 * margin),
  };
}

export const DEVICE: Span = { u0: 0, u1: 1 };
