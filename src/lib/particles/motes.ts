import { clamp } from "~/lib/clamp";
import { mix } from "~/lib/mix";
import type { Span } from "~/lib/places";

import { chance } from "./random";
import type { Kind } from "./spot";

/** A place on the way of somebody: `x` and `v` in the cell; it takes `moves`, or as many as it needs without a hurry. */
export interface Stop {
  cell: number;
  x: number;
  v?: number;
  moves?: number;
  /** A field pulls: faster and faster */
  isPulled?: boolean;
}

/** What somebody is about to do; without a task it only moves along with the others of its cell. */
export interface Task {
  stops: readonly Stop[];
  then: { into: number } | "leaves" | "recombines";
}

/** One carrier in one step: it goes straight from one place in its cell to the other. */
export interface Mote {
  id: number;
  kind: Kind;
  cell: number;
  x0: number;
  v0: number;
  x1: number;
  v1: number;
  /** The height where it wants to be */
  home: number;
  task?: Task & { from: { x: number; v: number }; done: number };
  /** An impurity gives or takes it. */
  fades?: "in" | "out";
}

type Cells = readonly Span[];

/** In one step at most, in widths of the device, without a field or a partner that waits */
const STRIDE = 0.03;
/** The height of the device counts less than its width. */
const HEIGHT_IN_WIDTHS = 0.3;

export const lengthOf = (du: number, dv: number) =>
  Math.hypot(du, HEIGHT_IN_WIDTHS * dv);

const widthOf = ({ u0, u1 }: Span) => u1 - u0;

function movedInto(one: Mote, cell: number, cells: Cells) {
  if (cell === one.cell) return;
  const u = cells[one.cell].u0 + one.x0 * widthOf(cells[one.cell]);
  const width = widthOf(cells[cell]);
  one.x0 = one.x1 = width > 0 ? clamp((u - cells[cell].u0) / width) : 0;
  one.cell = cell;
}

const farTo = ({ cell, x0, v0 }: Mote, { x, v = v0 }: Stop, cells: Cells) =>
  lengthOf((x - x0) * widthOf(cells[cell]), v - v0);

/** It gets something to do, from where it is at the beginning of the step. */
export function give(one: Mote, task: Task, cells: Cells) {
  const [first, ...others] = task.stops;
  movedInto(one, first.cell, cells);
  const isThere = first.moves === undefined && farTo(one, first, cells) === 0;
  if (isThere && others.length > 0) {
    one.x0 = first.x;
    return give(one, { ...task, stops: others }, cells);
  }
  one.task = { ...task, from: { x: one.x0, v: one.v0 }, done: 0 };
}

const hasReached = ({ x1, v1, task }: Mote, { x, v, moves }: Stop) =>
  moves === undefined
    ? x1 === x && (v === undefined || v1 === v)
    : task!.done >= moves;

/** At the beginning of the next step; `null`: it has left. Whoever recombines says so. */
export function nextOf(
  before: Mote,
  cells: Cells,
  recombines: (one: Mote) => void,
): Mote | null {
  if (before.fades === "out") return null;
  const { fades: _, ...one } = {
    ...before,
    x0: before.x1,
    v0: before.v1,
  } as Mote;
  if (!one.task || !hasReached(one, one.task.stops[0])) return one;
  const { stops, then } = one.task;
  if (stops.length > 1) give(one, { stops: stops.slice(1), then }, cells);
  else if (then === "recombines") recombines(one);
  else if (then !== "leaves") {
    delete one.task;
    movedInto(one, then.into, cells);
    return one;
  }
  return stops.length > 1 ? one : null;
}

/** One move of somebody with a task */
export function moveOn(one: Mote, cells: Cells) {
  const { stops, from, done } = one.task!;
  const { x, v = one.v0, moves, isPulled } = stops[0];
  if (moves === undefined) {
    const far = farTo(one, stops[0], cells);
    const share = far > STRIDE ? STRIDE / far : 1;
    one.x1 = share < 1 ? mix(one.x0, x, share) : x;
    one.v1 = share < 1 ? mix(one.v0, v, share) : v;
  } else {
    const share = Math.min(1, (done + 1) / moves);
    one.x1 = mix(from.x, x, isPulled ? share ** 2 : share);
    one.v1 = mix(from.v, v, share);
  }
  one.task = { ...one.task!, done: done + 1 };
}

const GOLDEN = 0.618034;
/** Of the height: with less of it many would stand in rows. */
const SCATTER = 0.3;

/** Those who come one after the other stand far apart, and nowhere is a hole. */
export function heightOf(id: number, top: number, bottom: number) {
  const height = id * GOLDEN + SCATTER * chance(id, 0, 2);
  return mix(top, bottom, height % 1);
}

/** Of the way to its place, in each step */
const PULL = 0.3;
/** So many steps they are behind a place that moves on. */
export const BEHIND = 1 / PULL - 0.5;

/** Along with the others towards the place it has among them */
export function moveTo(one: Mote, x: number, cells: Cells) {
  const [dx, dv] = [PULL * (x - one.x0), PULL * (one.home - one.v0)];
  const far = lengthOf(dx * widthOf(cells[one.cell]), dv);
  const share = far > STRIDE ? STRIDE / far : 1;
  one.x1 = one.x0 + share * dx;
  one.v1 = one.v0 + share * dv;
}
