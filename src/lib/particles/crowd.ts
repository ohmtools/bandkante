import type { State } from "~/lib/device";

import { mix, smooth } from "~/lib/mix";
import type { Span } from "~/lib/places";

import { numberOf } from "./finer";
import { DEVICE, JITTER_V, seatOf, swayAt } from "./seat";
import { type Carrier, FLASH, type Flash, type Spot, uOf } from "./spot";
import { type Group, groupsBetween, type Spread } from "./standing";

/** All that is known of the standing carriers, now and a while ago: any moment is looked up in it. */
export interface Crowd {
  groups: readonly Group[];
  carriers: readonly Standing[];
  /** For each group */
  drifts: readonly Drift[];
  /** For each group, how its carriers spread */
  spreads: readonly Spreading[];
  nextId: number;
  /** Until this particle time it is settled which minorities come and go. */
  followed: number;
}

/** Where a carrier comes from or ends */
export type Gate =
  | { by: "contact"; at: Spot }
  /** It appears at its place, or fades there. */
  | { by: "impurity" }
  | { by: "pair"; at: Spot };

export interface Standing {
  id: number;
  group: number;
  /** It has a place of its own for each number; null: the partner of a pair, which only passes. */
  slot: number | null;
  /** null: it has been there all along. */
  origin: Gate | null;
  legs: readonly Leg[];
}

/** One second on its way from wherever it is at `since`: to its place (null) or to its end */
export interface Leg {
  since: number;
  to: Gate | null;
}

/** The way a group has drifted at the particle time t: at + rate·t, each from its `since` on */
export type Drift = readonly { since: number; at: number; rate: number }[];

/** How a group spreads: each one comes `from` another within `EVERY`, from its `since` on. */
export type Spreading = readonly {
  since: number;
  from?: Spread;
  spread?: Spread;
}[];

/** Stored minorities follow the device this often, s of particle time. */
export const EVERY = 0.1;

/** How long a leg lasts, s of particle time */
export const LEG = 1;

export function lastSince<T extends { since: number }>(
  entries: readonly T[],
  time: number,
) {
  let i = entries.length - 1;
  while (i >= 0 && entries[i].since >= time) i--;
  return i;
}

export function driftedAt(drift: Drift, time: number) {
  const { at, rate } = drift[Math.max(0, lastSince(drift, time))];
  return at + rate * time;
}

export function spreadAt(spreading: Spreading, time: number) {
  const { since, from, spread } =
    spreading[Math.max(0, lastSince(spreading, time))];
  const come = (time - since) / EVERY;
  if (!spread || !from || come >= 1) return spread;
  return (share: number) => mix(from(share), spread(share), come);
}

interface Point {
  u: number;
  v: number;
  opacity: number;
  lap: number;
}

export function carriersIn(
  { groups, carriers, drifts, spreads }: Crowd,
  time: number,
  regions: readonly Span[],
): Carrier[] {
  const drifted = (index: number, time: number) =>
    driftedAt(drifts[index], time);
  const spreadOf = (index: number, time: number) =>
    spreadAt(spreads[index], time);

  function placeOf(
    index: number,
    slot: number,
    time: number,
    leg?: Parameters<typeof seatOf>[5],
  ): Point {
    const group = groups[index];
    const { u, v, lap, sway } = seatOf(
      group,
      index,
      slot,
      group.region === null ? DEVICE : regions[group.region],
      drifted(index, time),
      leg,
      spreadOf(index, time),
    );
    return {
      u: u + sway * swayAt(time, index, slot, 0),
      v: v + JITTER_V * swayAt(time, index, slot, 1),
      opacity: 1,
      lap,
    };
  }

  /** Where it is at `time` if nothing comes after the first `count` legs */
  function pointOf(standing: Standing, count: number, time: number): Point {
    const { group, slot, origin, legs } = standing;
    /** The goal of a leg from `since` on */
    const goalFrom = (since: number) =>
      placeOf(group, slot!, time, { from: drifted(group, since) });
    const atGate = (gate: Gate, since: number): Point => {
      const place = slot === null ? { u: 0, v: 0, lap: 0 } : goalFrom(since);
      return gate.by === "impurity"
        ? { ...place, opacity: 0 }
        : { ...place, u: uOf(gate.at, regions), v: gate.at.v, opacity: 1 };
    };
    if (count === 0)
      return origin ? atGate(origin, time) : placeOf(group, slot!, time);
    const { since, to } = legs[count - 1];
    const end = since + LEG;
    if (to === null && time >= end)
      return placeOf(group, slot!, time, {
        from: drifted(group, since),
        over: { to: drifted(group, end), since: time - end },
      });
    const share = smooth((time - since) / LEG);
    const before = pointOf(standing, count - 1, since);
    const goal = to ? atGate(to, since) : goalFrom(since);
    return {
      u: mix(before.u, goal.u, share),
      v: mix(before.v, goal.v, share),
      opacity: mix(before.opacity, goal.opacity, share),
      lap: before.lap,
    };
  }

  return carriers.flatMap((standing) => {
    const { id, group, origin, legs } = standing;
    const begun = lastSince(legs, time) + 1;
    if (begun === 0 && origin) return [];
    const last = legs[begun - 1];
    if (last?.to && time > last.since + LEG) return [];
    const { u, v, opacity, lap } = pointOf(standing, begun, time);
    return [{ key: `${id}/${lap}`, kind: groups[group].kind, u, v, opacity }];
  });
}

/** Every pair has exactly one hole, so its flash belongs to that. */
export function flashesIn(
  { groups, carriers }: Crowd,
  time: number,
  regions: readonly Span[],
): Flash[] {
  return carriers.flatMap(({ group, origin, legs }) => {
    if (groups[group].kind !== "hole") return [];
    const flash = (kind: Flash["kind"], gate: Gate | null, at: number) => {
      const age = (time - at) / FLASH;
      if (gate?.by !== "pair" || age <= 0 || age >= 1) return [];
      return [
        { kind, u: uOf(gate.at, regions), v: gate.at.v, age, opacity: 1 },
      ];
    };
    const last = legs[legs.length - 1];
    if (!last) return [];
    return [
      ...flash("generation", origin, legs[0].since),
      ...flash("recombination", last.to, last.since + LEG),
    ];
  });
}

/** Everybody at the place, as if it had never been otherwise; the stored ones those of `shown` */
export const crowdOf = (state: State, shown = state) =>
  crowdFrom(groupsBetween(state, shown));

export function crowdFrom(groups: readonly Group[]): Crowd {
  const carriers = groups.flatMap(({ count }, group) =>
    Array.from({ length: numberOf(count) }, (_, slot) => ({
      group,
      slot,
      origin: null,
      legs: [],
    })),
  );
  return {
    groups,
    carriers: carriers.map((carrier, id) => ({ ...carrier, id })),
    drifts: groups.map(({ drift }) => [
      { since: -Infinity, at: 0, rate: drift },
    ]),
    spreads: groups.map(({ spread }) => [{ since: -Infinity, spread }]),
    nextId: carriers.length,
    followed: -Infinity,
  };
}
