import { clamp } from "~/lib/clamp";
import type { JunctionState } from "~/lib/junction/state";
import { mix } from "~/lib/mix";
import { placesOf, type Span } from "~/lib/places";

import { type Current, currentsOf } from "./currents";
import { FINER, numberOf } from "./finer";
import { fieldsOf } from "./minorities";
import { chance } from "./random";
import {
  type Carrier,
  FLASH,
  type Flash,
  inRegion,
  type Kind,
  type Spot,
  uOf,
} from "./spot";
import { type Group, groupsOf } from "./standing";

/** What somebody is about to do; without a task it only moves along with the others. `left`: moves until it is done */
type Task =
  | { to: "contact"; left: number }
  /** Through the depletion zone, to a side of it or to a partner in it */
  | {
      to: "crossing";
      from: number;
      goal: number;
      moves: number;
      left: number;
      isPulled: boolean;
      /** The height where a partner comes, too */
      meetsAt?: number;
    }
  | { to: "partner"; x: number; v: number; left: number };

/** One carrier in one step: it goes straight from one place in its region to the other. */
interface Mote {
  id: number;
  kind: Kind;
  region: number;
  x0: number;
  v0: number;
  x1: number;
  v1: number;
  task?: Task;
}

/** All of them in one step */
interface Step {
  /** It begins at so many times `STEP`. */
  number: number;
  motes: readonly Mote[];
  /** Pairs that came into being or recombined when it began */
  flashes: readonly { kind: Flash["kind"]; at: Spot }[];
  nextId: number;
}

/** All steps of the last minute: each moment is looked up in them, so steps back find it as it was. */
export type Gas = readonly Step[];

/** How long a step lasts, s of particle time */
const STEP = 0.15;
const MEMORY = 60 / STEP;
/** So many steps a new device has behind it, so that some are already on their way. */
const BEFORE = 20;

/** In one step at most, in widths of the device, to an edge of the region, once somebody leaves it */
const STRIDE_OUT = 0.03;
/** Of the way to where the density wants it, in each step */
const PULL = 0.3;
/** Of those who are too many or too few, in each step */
const EASE = 0.3;
/** Slower than the currents of the other devices: here everybody moves for them, not only those who are drawn on top. */
const PACE = 0.13;
/** A minority is seen for so long at least, s. */
const LEAST_LIFE = 1.5;

/** Without a voltage so many cross the zone per second in each direction: the two currents cancel. */
const EXCHANGED = 0.6;

const HEIGHT = { top: 0.1, bottom: 0.9 };
/** Moves through the zone: down the potential the field pulls, up it only few get, by diffusion. */
const PULLED = 3;
const CLIMBING = 6;
const TO_PARTNER = 2;

const ZONE = 1;
const [IN_P, IN_N] = [0, 2];
/** The side of a neutral region at the zone; the contact is at the other one. */
const doorOf = (region: number) => (region === IN_P ? 1 : 0);
const other = (kind: Kind): Kind => (kind === "hole" ? "electron" : "hole");

const nearestTo = (all: readonly Mote[], x: number) =>
  all.reduce<Mote | undefined>(
    (best, one) =>
      best && Math.abs(best.x0 - x) <= Math.abs(one.x0 - x) ? best : one,
    undefined,
  );

const crossing = (
  kind: Kind,
  from: number,
  goal: number,
  { meetsAt, more = 0 }: { meetsAt?: number; more?: number } = {},
): Task => {
  const isPulled =
    meetsAt === undefined && goal > from === (kind === "electron");
  const moves = (isPulled ? PULLED : CLIMBING) + more;
  const way = { from, goal, moves, left: moves };
  return { to: "crossing", ...way, isPulled, meetsAt };
};

/** One move of somebody with a task */
function moveOn(one: Mote, task: Task, regions: readonly Span[]) {
  if (task.to === "partner") {
    one.x1 = mix(one.x0, task.x, 1 / task.left);
    one.v1 = mix(one.v0, task.v, 1 / task.left);
  } else if (task.to === "crossing" && one.region === ZONE) {
    const done = 1 - (task.left - 1) / task.moves;
    one.x1 = mix(task.from, task.goal, task.isPulled ? done ** 2 : done);
    if (task.meetsAt !== undefined)
      one.v1 = mix(one.v0, task.meetsAt, 1 / task.left);
  } else {
    const door = doorOf(one.region);
    const edge = task.to === "contact" ? 1 - door : door;
    const { u0, u1 } = regions[one.region];
    const way = (edge - one.x0) * (u1 - u0);
    // Two who meet in the zone set out together.
    const isThere =
      Math.abs(way) <= STRIDE_OUT ||
      (task.to === "crossing" && task.meetsAt !== undefined);
    one.x1 = isThere
      ? edge
      : one.x0 + (Math.sign(way) * STRIDE_OUT) / (u1 - u0);
    if (task.to === "crossing" || !isThere) return;
  }
  one.task = { ...task, left: task.left - 1 };
}

/** The step after `before`, in the device as it is shown then */
function stepAfter(before: Step, state: JunctionState): Step {
  const number = before.number + 1;
  let { nextId } = before;
  const { regions, lit } = placesOf(state);
  const fields = fieldsOf(state);
  const isMetal = state.settings.metal;
  const groups = groupsOf(state);
  const flows = currentsOf(state);
  const flashes: Step["flashes"][number][] = [];
  const motes: Mote[] = [];

  let drawn = 0;
  const draw = () => chance(number, drawn++, 5);
  const drawBetween = (from: number, to: number) => mix(from, to, draw());
  const drawHeight = () => drawBetween(HEIGHT.top, HEIGHT.bottom);
  /** Passes per second of a current */
  const paceOf = (name: Current["name"]) => {
    const { count, rate } = flows.find((flow) => flow.name === name)!;
    return count * rate * FINER * PACE;
  };
  const times = (perSecond: number, then: () => void) => {
    for (let n = Math.floor(perSecond * STEP + draw()); n > 0; n--) then();
  };
  const add = (
    kind: Kind,
    region: number,
    x: number,
    v: number,
    task?: Task,
  ) => {
    motes.push({
      id: nextId++,
      kind,
      region,
      x0: x,
      v0: v,
      x1: x,
      v1: v,
      task,
    });
  };

  // Everybody goes on from the last step, and who has done his task is at his goal.
  for (const { x0: _, v0: __, task, ...mote } of before.motes) {
    const here = { ...mote, x0: mote.x1, v0: mote.v1 };
    if (!task) motes.push(here);
    else if (task.left > 0)
      motes.push(
        task.to === "crossing" &&
          mote.region !== ZONE &&
          mote.x1 === doorOf(mote.region)
          ? { ...here, region: ZONE, x0: task.from, x1: task.from, task }
          : { ...here, task },
      );
    else if (
      task.to === "partner" ||
      (task.to === "crossing" && task.meetsAt !== undefined)
    ) {
      if (mote.kind === "hole")
        flashes.push({
          kind: "recombination",
          at: inRegion(mote.region, mote.x1, mote.v1),
        });
    } else if (task.to === "crossing") {
      const region = task.goal === 0 ? IN_P : IN_N;
      const x = doorOf(region);
      if (region !== IN_P || !isMetal)
        motes.push({ ...here, region, x0: x, x1: x });
    }
  }

  const free = (region: number, kind: Kind) =>
    motes.filter(
      (one) => !one.task && one.region === region && one.kind === kind,
    );
  /** Whoever is nearest to the zone goes into it; from a metal comes a new one. */
  const send = (kind: Kind, region: number, goal: number, meetsAt?: number) => {
    const from = region === IN_P ? 0 : 1;
    if (region === IN_P && isMetal)
      return add(
        kind,
        ZONE,
        from,
        drawHeight(),
        crossing(kind, from, goal, { meetsAt, more: 1 }),
      );
    const first = nearestTo(free(region, kind), doorOf(region));
    if (first) first.task = crossing(kind, from, goal, { meetsAt });
  };
  const createPair = (region: number, x: number) => {
    if (region === IN_P && isMetal) return;
    const v = drawHeight();
    flashes.push({ kind: "generation", at: inRegion(region, x, v) });
    for (const kind of ["electron", "hole"] as const)
      add(
        kind,
        region,
        x,
        v,
        region === ZONE
          ? crossing(kind, x, kind === "electron" ? 1 : 0)
          : undefined,
      );
  };
  const meetInZone = (from: number, to: number) => {
    if (!isMetal && free(IN_P, "hole").length === 0) return;
    if (free(IN_N, "electron").length === 0) return;
    const goal = drawBetween(from, to);
    const v = drawHeight();
    send("electron", IN_N, goal, v);
    send("hole", IN_P, goal, v);
  };
  const createInLight = (from = lit!.u0, to = lit!.u1) => {
    const u = drawBetween(from, to);
    const region = regions.findIndex(({ u1 }) => u <= u1);
    const { u0, u1 } = regions[region];
    createPair(region, (u - u0) / (u1 - u0));
  };
  const recombine = (one: Mote) => {
    const partner = nearestTo(free(one.region, other(one.kind)), one.x0);
    if (!partner) return;
    const task: Task = {
      to: "partner",
      x: (one.x0 + partner.x0) / 2,
      v: (one.v0 + partner.v0) / 2,
      left: TO_PARTNER,
    };
    one.task = partner.task = task;
  };

  times(paceOf("over the barrier"), () =>
    state.jTh > 0
      ? send("electron", IN_N, 0)
      : add("electron", ZONE, 0, drawHeight(), crossing("electron", 0, 1)),
  );
  times(paceOf("recombination in the depletion zone"), () => meetInZone(0, 1));
  times(paceOf("tunnel"), () => meetInZone(0.4, 0.6));
  times(paceOf("tunnel backwards"), () =>
    createPair(ZONE, drawBetween(0.4, 0.6)),
  );
  times(paceOf("breakdown"), () => createPair(ZONE, draw()));
  times(paceOf("generation in the depletion zone"), () =>
    createPair(ZONE, drawBetween(0.3, 0.7)),
  );
  times(paceOf("light pairs"), () => createInLight());

  const { Uj, UT } = state.values;
  times(EXCHANGED * Math.exp(-Math.abs(Uj) / UT), () => {
    const kind = isMetal || draw() < 0.5 ? "electron" : "hole";
    const [from, to] = kind === "electron" ? [IN_N, IN_P] : [IN_P, IN_N];
    if (isMetal) add(kind, ZONE, 0, drawHeight(), crossing(kind, 0, 1));
    else if (free(to, kind).length > 0) send(kind, to, from === IN_N ? 1 : 0);
    else return;
    send(kind, from, to === IN_N ? 1 : 0);
  });

  /** As many minorities as are stored: they come through the zone and go by themselves. */
  const balanceMinorities = (group: Group) => {
    const { kind } = group;
    const region = group.region!;
    const door = doorOf(region);
    const isInP = region === IN_P;
    const inject = () => send(kind, isInP ? IN_N : IN_P, isInP ? 0 : 1);
    const arriving = paceOf(
      isInP ? "electrons injected into p" : "holes injected into n",
    );
    times(arriving, inject);

    const here = free(region, kind);
    const onTheWay = motes.filter(
      ({ kind: its, task }) =>
        its === kind &&
        task?.to === "crossing" &&
        task.meetsAt === undefined &&
        task.goal === 1 - door,
    );
    const wanted = Math.max(
      numberOf(group.count),
      Math.ceil(arriving * LEAST_LIFE),
    );
    const missing = wanted - here.length - onTheWay.length;
    const { spread, toContact = 0 } = fields[region].minorities ?? {};
    for (let n = Math.ceil(missing * EASE); n > 0; n--)
      if (arriving > 0) inject();
      else {
        const { u0, u1 } = regions[region];
        const from = Math.max(u0, lit?.u0 ?? 1);
        const to = Math.min(u1, lit?.u1 ?? 0);
        if (from < to) createInLight(from, to);
        else createPair(region, spread?.(draw()) ?? draw());
      }

    const j = isInP ? state.jn : state.values.jpS;
    const drawnOut = j < 0 ? 1 - (group.recombining ?? 0) : 0;
    for (let n = Math.ceil((here.length - wanted) * EASE); n > 0; n--) {
      const left = here.filter(({ task }) => !task);
      const fate = draw();
      if (fate < drawnOut) send(kind, region, isInP ? 1 : 0);
      else if (fate < drawnOut + (1 - drawnOut) * toContact)
        nearestTo(left, 1 - door)!.task = { to: "contact", left: 1 };
      else recombine(left[Math.floor(draw() * left.length)]);
    }
  };
  /** A region stays neutral: for whoever goes into the zone or recombines the next one comes in at the contact. */
  const balanceMajorities = ({ kind, count, ...group }: Group) => {
    const region = group.region!;
    const contact = 1 - doorOf(region);
    const missing = numberOf(count) - free(region, kind).length;
    for (let n = Math.ceil(missing * EASE); n > 0; n--)
      add(kind, region, contact, drawHeight());
    for (let n = Math.ceil(-missing * EASE); n > 0; n--)
      nearestTo(free(region, kind), contact)!.task = { to: "contact", left: 1 };
  };
  for (const group of groups) if (group.isStored) balanceMinorities(group);
  for (const group of groups) if (!group.isStored) balanceMajorities(group);

  // In order they stand where the density has them: if one is missing, all behind it move up.
  for (const { kind, region, spread } of groups) {
    const all = free(region!, kind).toSorted((a, b) => a.x0 - b.x0);
    all.forEach((one, i) => {
      const share = (i + 0.5) / all.length;
      one.x1 = mix(one.x0, spread?.(share) ?? share, PULL);
    });
  }
  for (const one of motes) if (one.task) moveOn(one, one.task, regions);
  return { number, motes, flashes, nextId };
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

const numberAt = (time: number) => Math.ceil(time / STEP - 1e-9) - 1;

/** A device that has been as it is for a while, at the particle time `time` */
export function gasOf(state: JunctionState, time = 0): Gas {
  let nextId = 0;
  const motes = groupsOf(state).flatMap(({ kind, region, count, spread }) =>
    Array.from({ length: numberOf(count) }, (_, i): Mote => {
      const share = (i + 0.5) / numberOf(count);
      const x = spread?.(share) ?? share;
      const v = mix(HEIGHT.top, HEIGHT.bottom, chance(nextId, 0, 2));
      const place = { x0: x, x1: x, v0: v, v1: v };
      return { id: nextId++, kind, region: region!, ...place };
    }),
  );
  const first = { number: numberAt(time) - BEFORE, motes, flashes: [], nextId };
  return gasAfter([first], state, time);
}

/** It goes on until `time` in the device as it is shown. What has once been told stays. */
export function gasAfter(gas: Gas, shown: JunctionState, time: number): Gas {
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
  regions: readonly Span[],
): { carriers: Carrier[]; flashes: Flash[] } {
  const first = gas[0].number;
  const index = clamp(numberAt(time) - first, 0, gas.length - 1);
  const share = clamp(time / STEP - gas[index].number);
  const carriers = gas[index].motes.map(
    ({ id, kind, region, x0, x1, v0, v1 }): Carrier => ({
      key: `${id}`,
      kind,
      u: uOf(inRegion(region, mix(x0, x1, share), 0), regions),
      v: mix(v0, v1, share),
      opacity: 1,
      tremble: trembleOf(id, time),
    }),
  );
  const flashes = gas
    .slice(Math.max(0, index - Math.ceil(FLASH / STEP)), index + 1)
    .flatMap(({ number, flashes }) => {
      const age = (time - number * STEP) / FLASH;
      if (age <= 0 || age >= 1) return [];
      return flashes.map(({ kind, at }): Flash => ({
        kind,
        u: uOf(at, regions),
        v: at.v,
        age,
        opacity: 1,
      }));
    });
  return { carriers, flashes };
}
