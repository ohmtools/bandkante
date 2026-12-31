import { clamp } from "~/lib/clamp";
import type { State } from "~/lib/device";
import { mix, smooth } from "~/lib/mix";
import { placesOf, type Places, type Span } from "~/lib/places";

import { cellsOf } from "./cells";
import { currentsOf } from "./currents";
import { numberOf } from "./finer";
import { type Hands, handsOn, STEP } from "./hands";
import { inBar } from "./in-bar";
import { inBipolar } from "./in-bipolar";
import { inJunction } from "./in-junction";
import { inMosfet } from "./in-mosfet";
import { heightOf, type Mote, moveOn, moveTo, nextOf } from "./motes";
import { chance } from "./random";
import {
  type Carrier,
  FLASH,
  type Flash,
  inRegion,
  type Spot,
  uOf,
} from "./spot";
import { type Group, groupsOf } from "./standing";

/** All of them in one step */
interface Step {
  /** It begins at so many times `STEP`. */
  number: number;
  motes: readonly Mote[];
  /** Pairs that came into being or recombined when it began */
  flashes: readonly { kind: Flash["kind"]; at: Spot }[];
  nextId: number;
}

/**
 * All steps of the last minute: everybody moves by itself, and all of them together are the current. Each moment is
 * looked up in them, so steps back find it as it was.
 */
export type Gas = readonly Step[];

const MEMORY = 60 / STEP;
/** So many steps a new device has behind it, so that some are already on their way. */
const BEFORE = 20;

function happenIn(state: State, hands: Hands, groups: Group[], places: Places) {
  switch (state.simulation) {
    case "crystal":
      return inBar(hands, state, groups, places);
    case "junction":
      return inJunction(hands, state, groups, places);
    case "bipolar":
      return inBipolar(hands, state, groups, places);
    case "mosfet":
      return inMosfet(hands, state, groups);
  }
}

/** The step after `before`, in the device as it is shown then */
function stepAfter(before: Step, state: State): Step {
  const places = placesOf(state);
  const cells = cellsOf(state, places);
  const groups = groupsOf(state, places);
  const step = {
    number: before.number + 1,
    motes: [] as Mote[],
    flashes: [] as Step["flashes"][number][],
    nextId: before.nextId,
  };
  for (const one of before.motes) {
    const next = nextOf(one, cells, ({ kind, cell, x0, v0 }) => {
      if (kind === "hole")
        step.flashes.push({
          kind: "recombination",
          at: inRegion(cell, x0, v0),
        });
    });
    if (next) step.motes.push(next);
  }

  const hands = handsOn(step, cells, currentsOf(state));
  happenIn(state, hands, groups, places);

  // In order they stand where the density has them, also those who are leaving: once one is gone, all behind it move up.
  // Pairs that recombine are there beside them.
  for (const group of groups) {
    const { cell, kind, bottom, spread, ahead = 0 } = group;
    const all = step.motes
      .filter(
        (one) =>
          one.cell === cell &&
          one.kind === kind &&
          one.task?.then !== "recombines",
      )
      .toSorted((a, b) => a.x0 - b.x0);
    all.forEach((one, i) => {
      if (one.task) return;
      const share = clamp((i + 0.5 + ahead) / all.length);
      const x = spread?.(share) ?? share;
      const top = group.topAt?.(x) ?? group.top;
      if (one.home < top || one.home > bottom)
        one.home = heightOf(one.id, top, bottom);
      moveTo(one, x, cells);
    });
  }
  for (const one of step.motes) if (one.task) moveOn(one, cells);
  return step;
}

/** Everybody at the place */
function motesOf(groups: readonly Group[]): Mote[] {
  let id = 0;
  return groups.flatMap((group) => {
    const count = numberOf(group.count);
    return Array.from({ length: count }, (_, i): Mote => {
      const share = (i + 0.5) / count;
      const x = group.spread?.(share) ?? share;
      const v = heightOf(id, group.topAt?.(x) ?? group.top, group.bottom);
      const place = { x0: x, x1: x, v0: v, v1: v, home: v };
      return { id: id++, kind: group.kind, cell: group.cell, ...place };
    });
  });
}

/** Everybody trembles towards another place so often, s of particle time. */
const TREMBLE = 0.05;
/** At most so far, in radii of the dot: more would hide where the current goes. */
export const FARTHEST = 0.4;

function inCircle(id: number, turn: number) {
  const radius = FARTHEST * Math.sqrt(chance(id, turn, 3));
  const angle = 2 * Math.PI * chance(id, turn, 4);
  return { x: radius * Math.cos(angle), y: radius * Math.sin(angle) };
}

function trembleOf(id: number, time: number) {
  const turn = Math.floor(time / TREMBLE);
  const [from, to] = [inCircle(id, turn), inCircle(id, turn + 1)];
  const share = time / TREMBLE - turn;
  return { x: mix(from.x, to.x, share), y: mix(from.y, to.y, share) };
}

/** After a `share` of the step */
function carrierOf(
  { id, kind, cell, x0, x1, v0, v1, fades }: Mote,
  share: number,
  time: number,
  cells: readonly Span[],
): Carrier {
  const gone = smooth(share);
  return {
    key: `${id}`,
    kind,
    u: uOf(inRegion(cell, mix(x0, x1, share), 0), cells),
    v: mix(v0, v1, share),
    opacity: fades ? (fades === "in" ? gone : 1 - gone) : 1,
    tremble: trembleOf(id, time),
  };
}

/** The groups as if nothing had ever flowed */
export const standingOf = (
  groups: readonly Group[],
  time: number,
  cells: readonly Span[],
) => motesOf(groups).map((one) => carrierOf(one, 0, time, cells));

const numberAt = (time: number) => Math.ceil(time / STEP - 1e-9) - 1;

/** A device that has been as it is for a while, at the particle time `time` */
export function gasOf(state: State, time = 0): Gas {
  const motes = motesOf(groupsOf(state));
  const number = numberAt(time) - BEFORE;
  const first = { number, motes, flashes: [], nextId: motes.length };
  return gasAfter([first], state, time);
}

/** It goes on until `time` in the device as it is shown. What has once been told stays. */
export function gasAfter(gas: Gas, shown: State, time: number): Gas {
  const until = numberAt(time);
  let last = gas[gas.length - 1];
  if (last.number >= until) return gas;
  const steps = gas.filter(({ number }) => number > until - MEMORY);
  while (last.number < until) steps.push((last = stepAfter(last, shown)));
  return steps;
}

/** What would have come after `time` never does. */
export const gasUntil = (gas: Gas, time: number): Gas =>
  gas[gas.length - 1].number > numberAt(time)
    ? gas.filter(({ number }, i) => i === 0 || number <= numberAt(time))
    : gas;

export function gasAt(
  gas: Gas,
  time: number,
  cells: readonly Span[],
): { carriers: Carrier[]; flashes: Flash[] } {
  const index = clamp(numberAt(time) - gas[0].number, 0, gas.length - 1);
  const share = clamp(time / STEP - gas[index].number);
  const flashes = gas
    .slice(Math.max(0, index - Math.ceil(FLASH / STEP)), index + 1)
    .flatMap(({ number, flashes }) => {
      const age = (time - number * STEP) / FLASH;
      if (age <= 0 || age >= 1) return [];
      return flashes.map(({ kind, at }): Flash => ({
        kind,
        u: uOf(at, cells),
        v: at.v,
        age,
        opacity: 1,
      }));
    });
  const { motes } = gas[index];
  return {
    carriers: motes.map((one) => carrierOf(one, share, time, cells)),
    flashes,
  };
}
