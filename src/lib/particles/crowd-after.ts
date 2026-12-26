import type { State } from "~/lib/device";
import { type Places, placesOf } from "~/lib/places";

import {
  carriersIn,
  type Crowd,
  type Drift,
  driftedAt,
  type Gate,
  lastSince,
  type Leg,
  LEG,
  type Standing,
} from "./crowd";
import { DEVICE, seatOf } from "./seat";
import { FLASH, onDevice, type Spot } from "./spot";
import { groupsOf } from "./standing";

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
  { regions }: Places,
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
      : [withoutLegsBefore(crowd, kept, forgotten, places)];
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

/** Places that are to be filled, from the first on, and those to be left, from the last on */
function placesToChange({ groups, carriers }: Crowd, index: number) {
  const wanted = Math.ceil(groups[index].count);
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
