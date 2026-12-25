import type { State } from "~/lib/device";
import { type Places, placesOf, type Span } from "~/lib/places";

import { chance } from "./random";
import {
  type Carrier,
  FLASH,
  type Flash,
  onDevice,
  type Spot,
  uOf,
} from "./spot";
import { type Group, groupsOf } from "./standing";

/** All that is known of the standing carriers, now and a while ago: any moment is looked up in it. */
export interface Crowd {
  groups: readonly Group[];
  carriers: readonly Standing[];
  /** For each group */
  drifts: readonly Drift[];
  nextId: number;
}

/** Where a carrier comes from or ends */
type Gate =
  | { by: "contact"; at: Spot }
  /** It appears at its place, or fades there. */
  | { by: "impurity" }
  | { by: "pair"; at: Spot };

interface Standing {
  id: number;
  group: number;
  /** It has a place of its own for each number; null: the partner of a pair, which only passes. */
  slot: number | null;
  /** null: it has been there all along. */
  origin: Gate | null;
  legs: readonly Leg[];
}

/** One second on its way from wherever it is at `since`: to its place (null) or to its end */
interface Leg {
  since: number;
  to: Gate | null;
}

/** The way a group has drifted at the particle time t: at + rate·t, each from its `since` on */
type Drift = readonly { since: number; at: number; rate: number }[];

/** s of particle time, as all below */
const LEG = 1;
/** In them all legs of a change begin. */
const SPREAD = 1;
const SPREAD_OF_PAIRS = 2;
/** So far back the steps find everything as it was. */
const MEMORY = 60;

const smooth = (x: number) => {
  const part = Math.min(1, Math.max(0, x));
  return part * part * (3 - 2 * part);
};
const mix = (a: number, b: number, share: number) => a + (b - a) * share;
const clamp = (value: number, min: number, max: number) =>
  Math.min(max, Math.max(min, value));

function lastSince<T extends { since: number }>(
  entries: readonly T[],
  time: number,
) {
  let i = entries.length - 1;
  while (i >= 0 && entries[i].since >= time) i--;
  return i;
}

function driftedAt(drift: Drift, time: number) {
  const { at, rate } = drift[Math.max(0, lastSince(drift, time))];
  return at + rate * time;
}

/** Steps that spread every number of places evenly and do not beat with each other */
const STEP_U = 0.618034;
const STEP_V = 0.56984;
/** The first place, so that none comes near a contact */
const START = 0.2295;
const SCATTER = 0.04;

const MARGIN = 0.01;
const JITTER_U = 0.006;
const JITTER_V = 0.01;

/** Softly between −1 and 1, with two periods of its own between 1 s and 3.5 s */
function swayAt(time: number, group: number, slot: number, what: number) {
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
interface Leaving {
  from: number | null;
  /** null: it is still on the leg. */
  to: number | null;
  /** From 0 to 1 */
  opened: number;
}
const STANDING: Leaving = { from: null, to: 0, opened: 1 };

/** Where the carrier with a number belongs in its group, without the sway; it drifts from one contact to the other. */
function seatOf(
  { from, to, top, bottom, aside }: Group,
  index: number,
  slot: number,
  { u0, u1 }: Span,
  drifted: number,
  { from: left, to: come, opened }: Leaving = STANDING,
) {
  const width = (u1 - u0) * (to - from);
  const margin = Math.min(MARGIN, width / 4);
  const inner = width - 2 * margin;
  // Partners in the bar have the same seat, side by side.
  const series = aside === undefined ? index : 0;
  const first = START + 0.37 * series + slot * STEP_U + (aside ?? 0) / inner;
  const lapAt = (drifted: number) => Math.floor(first + drifted);
  const lap = lapAt(come === null ? left! : drifted);
  let share = clamp(first + drifted - lap, 0, 1);
  if (left !== null && come !== null && lap === lapAt(come))
    if (lap > lapAt(left)) share *= opened;
    else if (lap < lapAt(left)) share = 1 - (1 - share) * opened;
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

const DEVICE: Span = { u0: 0, u1: 1 };

interface Point {
  u: number;
  v: number;
  opacity: number;
  lap: number;
}

export function carriersIn(
  { groups, carriers, drifts }: Crowd,
  time: number,
  regions: readonly Span[],
): Carrier[] {
  const drifted = (index: number, time: number) =>
    driftedAt(drifts[index], time);

  function placeOf(
    index: number,
    slot: number,
    time: number,
    leaving = STANDING,
  ): Point {
    const group = groups[index];
    const { u, v, lap, sway } = seatOf(
      group,
      index,
      slot,
      group.region === null ? DEVICE : regions[group.region],
      drifted(index, time),
      leaving,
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
      placeOf(group, slot!, time, {
        from: drifted(group, since),
        to: null,
        opened: 0,
      });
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
        to: drifted(group, end),
        opened: smooth((time - end) / LEG),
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

/** Everybody at the place, as if it had never been otherwise */
export const crowdOf = (state: State, places = placesOf(state)) =>
  crowdFrom(groupsOf(state, places));

export function crowdFrom(groups: readonly Group[]): Crowd {
  const carriers = groups.flatMap(({ count }, group) =>
    Array.from({ length: Math.ceil(count) }, (_, slot) => ({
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
    nextId: carriers.length,
  };
}

/** Who stands, or is on the way to the place, by group and place */
const isStanding = ({ slot, legs }: Standing) =>
  slot !== null && !legs[legs.length - 1]?.to;

const endOf = ({ legs }: Standing) => {
  const last = legs[legs.length - 1];
  return last?.to ? last.since + LEG : Infinity;
};

/** Until `time` everything stays as it was; from then on the carriers become those of `state`. */
export function crowdAfter(
  crowd: Crowd,
  state: State,
  time: number,
  places: Places = placesOf(state),
): Crowd {
  const groups = groupsOf(state, places);
  const forgotten = time - MEMORY;

  // What has not begun never comes; what has begun goes on.
  const waiting = crowd.carriers.flatMap(({ legs }) =>
    legs.map(({ since }) => since).filter((since) => since >= time),
  );
  const carriers = crowd.carriers.flatMap((carrier) => {
    const legs = carrier.legs.filter(({ since }) => since < time);
    const kept = { ...carrier, legs };
    if (carrier.origin && legs.length === 0) return [];
    if (endOf(kept) + FLASH < forgotten) return [];
    const last = legs[legs.length - 1];
    return last && !last.to && last.since + LEG < forgotten
      ? [{ ...kept, origin: null, legs: [] }]
      : [kept];
  });
  const drifts = crowd.drifts.map((drift, i): Drift => {
    const { drift: rate } = groups[i];
    const at = driftedAt(drift, time) - rate * time;
    const before = drift.filter(({ since }) => since < time);
    const first = Math.max(0, lastSince(before, forgotten));
    return [...before.slice(first), { since: time, at, rate }];
  });

  const known: Crowd = { ...crowd, groups, carriers, drifts };
  return state.simulation === "crystal"
    ? changedByPairs(
        known,
        state,
        waiting.length > 0 ? Math.min(...waiting) : time,
      )
    : changedByContacts(known, time);
}

const wantedOf = ({ count }: Group) => Math.ceil(count);

/** Places that are to be filled, from the first on, and those to be left, from the last on */
function placesToChange({ groups, carriers }: Crowd, index: number) {
  const wanted = wantedOf(groups[index]);
  const taken = carriers
    .filter((carrier) => carrier.group === index && isStanding(carrier))
    .map(({ slot }) => slot!)
    .toSorted((a, b) => b - a);
  const missing = Array.from({ length: wanted }, (_, slot) => slot).filter(
    (slot) => !taken.includes(slot),
  );
  return { missing, surplus: taken.filter((slot) => slot >= wanted) };
}

/** Collects what a change adds to the crowd. */
function changing(crowd: Crowd) {
  const carriers = [...crowd.carriers];
  let { nextId } = crowd;
  return {
    /** The one that stands at a place, or leaves it and can still turn back */
    find: (group: number, slot: number, time = Infinity) =>
      carriers.findLastIndex(
        (carrier) =>
          carrier.group === group &&
          carrier.slot === slot &&
          (isStanding(carrier) || endOf(carrier) > time),
      ),
    send(index: number, leg: Leg) {
      const carrier = carriers[index];
      carriers[index] = { ...carrier, legs: [...carrier.legs, leg] };
    },
    add(group: number, slot: number | null, origin: Gate, leg: Leg) {
      carriers.push({ id: nextId++, group, slot, origin, legs: [leg] });
    },
    done: (): Crowd => ({ ...crowd, carriers, nextId }),
  };
}

function changedByContacts(crowd: Crowd, time: number): Crowd {
  const change = changing(crowd);
  crowd.groups.forEach(({ door }, group) => {
    const gate: Gate = { by: "contact", at: door };
    const { missing, surplus } = placesToChange(crowd, group);
    missing.forEach((slot, i) => {
      const leg = { since: time + (i * SPREAD) / missing.length, to: null };
      const leaving = change.find(group, slot, time);
      if (leaving >= 0) change.send(leaving, leg);
      else change.add(group, slot, gate, leg);
    });
    surplus.forEach((slot, i) => {
      const since = time + (i * SPREAD) / surplus.length;
      change.send(change.find(group, slot), { since, to: gate });
    });
  });
  return change.done();
}

/** Beyond it the intrinsic carriers are so many that all come and go as pairs. */
const MOST_INTRINSIC = 0.3;

const ELECTRONS = 0;
const HOLES = 1;

/** In the bar carriers come and go one after the other, the first one at `next`: a change does not put it off. */
function changedByPairs(
  crowd: Crowd,
  { settings, values }: Extract<State, { simulation: "crystal" }>,
  next: number,
): Crowd {
  const change = changing(crowd);
  const { groups, carriers, drifts } = crowd;
  const changes = [ELECTRONS, HOLES].map((group) =>
    placesToChange(crowd, group),
  );
  const minority = values.n0! < values.p0! ? ELECTRONS : HOLES;
  const isDoped =
    values.ni! <= MOST_INTRINSIC * Math.abs(settings.ND - settings.NA);

  /** The place of a pair is that of its minority, between the two partners. */
  const middleOf = (slots: readonly (number | undefined)[], since: number) => {
    const group = slots[minority] === undefined ? 1 - minority : minority;
    const { u, v } = seatOf(
      { ...groups[group], aside: 0 },
      group,
      slots[group]!,
      DEVICE,
      driftedAt(drifts[group], since),
    );
    return onDevice(u, v);
  };
  /** The contact to which a carrier drifts, without a field the nearer one */
  const contactOf = (group: number, { u, v }: Spot, isComing: boolean) => {
    const { drift } = groups[group];
    const isRight = drift === 0 ? u > 0.5 : drift > 0 !== isComing;
    return onDevice(isRight ? 1 : 0, v);
  };

  const each = (
    lists: readonly (readonly number[])[],
    first: number,
    then: (slots: readonly (number | undefined)[], since: number) => void,
  ) => {
    const length = Math.max(...lists.map((list) => list.length));
    for (let i = 0; i < length; i++)
      then(
        lists.map((list) => list[i] as number | undefined),
        first + (i * SPREAD_OF_PAIRS) / length,
      );
  };
  const isByImpurity = (slots: readonly (number | undefined)[]) =>
    isDoped && slots[minority] === undefined;

  each(
    changes.map(({ surplus }) => surplus),
    next,
    (slots, since) => {
      if (isByImpurity(slots)) {
        const majority = 1 - minority;
        return change.send(change.find(majority, slots[majority]!), {
          since,
          to: { by: "impurity" },
        });
      }
      const spot = middleOf(slots, since);
      const leg: Leg = { since, to: { by: "pair", at: spot } };
      slots.forEach((slot, group) => {
        if (slot !== undefined) change.send(change.find(group, slot), leg);
        else
          change.add(
            group,
            null,
            { by: "contact", at: contactOf(group, spot, true) },
            leg,
          );
      });
    },
  );

  // New ones take the free places: they wait until the last one has gone, with its flash.
  const free = Math.max(
    next,
    ...carriers
      .map(endOf)
      .filter(Number.isFinite)
      .map((end) => end + FLASH),
  );
  each(
    changes.map(({ missing }) => missing),
    free,
    (slots, since) => {
      if (isByImpurity(slots)) {
        const majority = 1 - minority;
        return change.add(
          majority,
          slots[majority]!,
          { by: "impurity" },
          { since, to: null },
        );
      }
      const spot = middleOf(slots, since);
      const origin: Gate = { by: "pair", at: spot };
      slots.forEach((slot, group) =>
        change.add(group, slot ?? null, origin, {
          since,
          to:
            slot === undefined
              ? { by: "contact", at: contactOf(group, spot, false) }
              : null,
        }),
      );
    },
  );
  return change.done();
}
