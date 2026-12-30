import type { Span } from "~/lib/places";
import { mix } from "~/lib/mix";

import type { Current } from "./currents";
import { FINER, numberOf } from "./finer";
import {
  BEHIND,
  give,
  heightOf,
  lengthOf,
  type Mote,
  type Task,
} from "./motes";
import { chance } from "./random";
import { type Flash, inRegion, type Kind, type Spot } from "./spot";
import type { Group } from "./standing";

/** How long a step lasts, s of particle time */
export const STEP = 0.15;
/** Of those who are too many or too few, in each step */
const EASE = 0.3;
/** A minority is seen for so long at least, s. */
const LEAST_LIFE = 1.5;
const TO_PARTNER = 2;
export const HEIGHT = { top: 0.1, bottom: 0.9 };

export const other = (kind: Kind): Kind =>
  kind === "hole" ? "electron" : "hole";

export interface Place {
  cell: number;
  x: number;
  v?: number;
}

export type Hands = ReturnType<typeof handsOn>;

/** What can happen to the carriers in one step: `motes` and `flashes` change with it. */
export function handsOn(
  step: {
    number: number;
    motes: Mote[];
    flashes: { kind: Flash["kind"]; at: Spot }[];
    nextId: number;
  },
  cells: readonly Span[],
  currents: readonly Current[],
) {
  const { motes, flashes } = step;
  let drawn = 0;
  const draw = () => chance(step.number, drawn++, 5);
  const drawBetween = (from: number, to: number) => mix(from, to, draw());
  const drawHeight = ({ top, bottom } = HEIGHT) => drawBetween(top, bottom);
  const oneOf = (all: readonly Mote[]) => all[Math.floor(draw() * all.length)];

  const times = (perSecond: number, then: () => void) => {
    for (let n = Math.floor(perSecond * STEP + draw()); n > 0; n--) then();
  };
  const each = (count: number, then: () => void) => {
    for (let n = Math.ceil(count * EASE); n > 0; n--) then();
  };
  /** Passes per second of a current */
  const paceOf = (name: string) => {
    const current = currents.find((one) => one.name === name);
    return current ? current.count * current.rate * FINER : 0;
  };

  /** Those without a task */
  const free = (cell: number, kind: Kind) =>
    motes.filter((one) => !one.task && one.cell === cell && one.kind === kind);
  const nearestTo = (all: readonly Mote[], { cell, x, v }: Place) => {
    const { u0, u1 } = cells[cell];
    const farOf = ({ x0, v0 }: Mote) =>
      lengthOf((x0 - x) * (u1 - u0), v === undefined ? 0 : v0 - v);
    return all.reduce<Mote | undefined>(
      (best, one) => (best && farOf(best) <= farOf(one) ? best : one),
      undefined,
    );
  };

  const add = (
    kind: Kind,
    { cell, x, v: at }: Place,
    task?: Task,
    { top, bottom } = HEIGHT,
  ) => {
    const id = step.nextId++;
    const v = at ?? heightOf(id, top, bottom);
    const one: Mote = {
      id,
      kind,
      cell,
      ...{ x0: x, x1: x, v0: v, v1: v, home: v },
    };
    if (task) give(one, task, cells);
    motes.push(one);
    return one;
  };
  /** Whoever is nearest to the place gets the task. */
  const send = (kind: Kind, from: Place, task: Task) => {
    const first = nearestTo(free(from.cell, kind), from);
    if (first) give(first, task, cells);
  };
  const createPair = (
    at: Required<Place>,
    tasks: Partial<Record<Kind, Task>> = {},
  ) => {
    flashes.push({ kind: "generation", at: inRegion(at.cell, at.x, at.v) });
    for (const kind of ["electron", "hole"] as const)
      add(kind, at, tasks[kind]);
  };
  /** With the nearest partner, halfway between them */
  const recombine = (one: Mote | undefined) => {
    if (!one) return;
    const { cell, x0, v0 } = one;
    const partner = nearestTo(free(cell, other(one.kind)), {
      cell,
      x: x0,
      v: v0,
    });
    if (!partner) return;
    const x = (x0 + partner.x0) / 2;
    const v = (v0 + partner.v0) / 2;
    const stops = [{ cell, x, v, moves: TO_PARTNER }];
    for (const who of [one, partner])
      give(who, { stops, then: "recombines" }, cells);
  };

  const enter = ({ cell, kind, contact, ...group }: Group, at = contact!) =>
    add(kind, { cell, ...at }, undefined, group);
  const leave = ({ cell, kind, contact }: Group, at = contact!) => {
    const place = { cell, ...at };
    // By its height nobody is nearer: else the lowest would stay forever.
    send(kind, { ...place, v: undefined }, { stops: [place], then: "leaves" });
  };

  return {
    ...{ cells, draw, drawBetween, drawHeight, oneOf, times, each, paceOf },
    ...{ free, add, send, createPair, recombine, enter, leave },

    /** A region stays neutral: for whoever leaves it the next one comes in at the contact. */
    keepNeutral(group: Group) {
      const missing =
        numberOf(group.count) - free(group.cell, group.kind).length;
      each(missing, () => enter(group));
      each(-missing, () => leave(group));
    },

    /** As many as are stored: `arriving` per second they come and go by themselves. */
    keepStored(
      group: Group,
      {
        arriving = 0,
        towards,
        come,
        go,
      }: {
        arriving?: number;
        /** The side where they leave: they are a current. */
        towards?: "left" | "right";
        come: () => void;
        go: () => void;
      },
    ) {
      const { cell, kind, count } = group;
      if (towards)
        group.ahead = (towards === "right" ? 1 : -1) * arriving * STEP * BEHIND;
      times(arriving, come);
      const here = free(cell, kind).length;
      const coming = motes.filter(
        ({ kind: its, task }) =>
          its === kind &&
          typeof task?.then === "object" &&
          task.then.into === cell,
      ).length;
      const wanted = Math.max(
        numberOf(count),
        Math.ceil(arriving * LEAST_LIFE),
      );
      each(wanted - here - coming, come);
      each(here - wanted, go);
    },
  };
}
