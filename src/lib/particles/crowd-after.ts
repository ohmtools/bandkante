import type { State } from "~/lib/device";
import { placesOf, type Span } from "~/lib/places";

import {
  carriersIn,
  type Crowd,
  type Drift,
  driftedAt,
  EVERY,
  type Gate,
  lastSince,
  type Leg,
  LEG,
  spreadAt,
  type Standing,
} from "./crowd";
import { numberOf } from "./finer";
import { chance } from "./random";
import { DEVICE, seatOf } from "./seat";
import { FLASH, inRegion, onDevice, type Spot } from "./spot";
import { groupsBetween, withStored } from "./standing";

/** In them all legs of a change begin, s of particle time. */
const SPREAD = 1;
const SPREAD_OF_PAIRS = 2;
/** So far back the steps find everything as it was. */
const MEMORY = 60;

/** Who stands, or is on the way to the place, by group and place */
const isStanding = ({ slot, legs }: Standing) =>
  slot !== null && !legs[legs.length - 1]?.to;

const endOf = ({ legs }: Standing) => {
  const last = legs[legs.length - 1];
  return last?.to ? last.since + LEG : Infinity;
};

/** Without the legs before the last one that began before `time`: it comes from where it was then. */
function withoutLegsBefore(
  crowd: Crowd,
  carrier: Standing,
  time: number,
  regions: readonly Span[],
): Standing {
  const first = lastSince(carrier.legs, time);
  if (first <= 0) return carrier;
  const before = { ...carrier, legs: carrier.legs.slice(0, first) };
  const legs = carrier.legs.slice(first);
  const [at] = carriersIn(
    { ...crowd, carriers: [before] },
    legs[0].since,
    regions,
  );
  if (!at) return { ...carrier, legs };
  return {
    ...carrier,
    origin: { by: "contact", at: onDevice(at.u, at.v) },
    legs,
  };
}

/** Until `time` everything stays as it was; from then on the carriers become those of `state`, and the stored ones those of `shown`. */
export function crowdAfter(
  crowd: Crowd,
  state: State,
  time: number,
  shown: State = state,
): Crowd {
  const groups = groupsBetween(state, shown);
  const { regions } = placesOf(state);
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
      : [withoutLegsBefore(crowd, kept, forgotten, regions)];
  });
  const drifts = crowd.drifts.map((drift, i): Drift => {
    const { drift: rate } = groups[i];
    const at = driftedAt(drift, time) - rate * time;
    const before = drift.filter(({ since }) => since < time);
    const first = Math.max(0, lastSince(before, forgotten));
    return [...before.slice(first), { since: time, at, rate }];
  });

  const spreads = crowd.spreads.map((spreading) => {
    const before = spreading.filter(({ since }) => since < time);
    return before.slice(Math.max(0, lastSince(before, forgotten)));
  });

  const known: Crowd = {
    ...crowd,
    groups,
    carriers,
    drifts,
    spreads,
    // While somebody drags a slider they follow no more often.
    followed: crowd.followed < time + EVERY ? crowd.followed : time,
  };
  return state.simulation === "crystal"
    ? changedByPairs(
        known,
        state,
        waiting.length > 0 ? Math.min(...waiting) : time,
      )
    : storedAfter(changedByContacts(known, time), shown, time);
}

/** Places that are to be filled, from the first on, and those to be left, from the last on */
function placesToChange({ groups, carriers }: Crowd, index: number) {
  const wanted = numberOf(groups[index].count);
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
    at: (index: number) => carriers[index],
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
  crowd.groups.forEach(({ door, isStored }, group) => {
    if (isStored) return;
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

/**
 * As many minorities as are stored in the device that is shown at `time`. They come and go through the junction, or
 * recombine in their place. What has once been told stays: steps back and forward find it again.
 */
export function storedAfter(crowd: Crowd, shown: State, time: number): Crowd {
  if (time < crowd.followed) return crowd;
  const groups = withStored(crowd.groups, shown);
  const spreads = crowd.spreads.map((spreading, i) => {
    const { spread } = groups[i];
    return spread === spreading.at(-1)!.spread
      ? spreading
      : [
          ...spreading,
          { since: time, from: spreadAt(spreading, time), spread },
        ];
  });
  const next: Crowd = { ...crowd, groups, spreads, followed: time + EVERY };
  const { regions } = placesOf(shown);
  const change = changing(next);
  let isSame = spreads.every((one, i) => one === crowd.spreads[i]);

  /** Where it is, as a place in its region */
  const spotOf = (index: number, region: number, since: number) => {
    const carriers = [change.at(index)];
    const [at] = carriersIn({ ...next, carriers }, since, regions);
    const { u0, u1 } = regions[region];
    return at && at.u > u0 && at.u < u1
      ? inRegion(region, (at.u - u0) / (u1 - u0), at.v)
      : null;
  };

  groups.forEach(({ isStored, door, region, recombining = 0 }, group) => {
    if (!isStored) return;
    const { missing, surplus } = placesToChange(next, group);
    if (missing.length + surplus.length > 0) isSame = false;
    const gate: Gate = { by: "contact", at: door };
    missing.forEach((slot, i) => {
      const leg = { since: time + (i * EVERY) / missing.length, to: null };
      const leaving = change.find(group, slot, time);
      const isBack =
        leaving >= 0 && change.at(leaving).legs.at(-1)!.to?.by === "contact";
      if (isBack) change.send(leaving, leg);
      else change.add(group, slot, gate, leg);
    });
    surplus.forEach((slot, i) => {
      const since = time + (i * EVERY) / surplus.length;
      const index = change.find(group, slot);
      const spot =
        chance(group, slot, change.at(index).id) < recombining
          ? spotOf(index, region!, since)
          : null;
      if (!spot) return change.send(index, { since, to: gate });
      const leg: Leg = { since, to: { by: "pair", at: spot } };
      change.send(index, leg);
      const partner = groups.findIndex(
        (other) => other.region === region && !other.isStored,
      );
      const from = { ...groups[partner].door, v: spot.v };
      change.add(partner, null, { by: "contact", at: from }, leg);
    });
  });
  return isSame ? crowd : change.done();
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
  const minority = values.n0 < values.p0 ? ELECTRONS : HOLES;
  const isDoped =
    values.ni <= MOST_INTRINSIC * Math.abs(settings.ND - settings.NA);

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
