import { clamp } from "~/lib/clamp";
import type { State } from "~/lib/device";
import { placesOf, type Span } from "~/lib/places";

import { type Flow, FLOWS, flowsOf, type Pass } from "./flows";
import { chance } from "./random";
import {
  type Carrier,
  FLASH,
  type Flash,
  type Kind,
  type Spot,
  uOf,
} from "./spot";

/** What flows from `since` on. Whoever is on the way ends as it began: a pass belongs to what flowed at its start. */
export interface Epoch {
  since: number;
  flows: readonly Flow[];
}

/** A minute back the steps find everything as it was, also the slowest pass that had begun before; s of particle time. */
const MEMORY = 60 + 15;

export const epochsOf = (state: State, places = placesOf(state)): Epoch[] => [
  { since: -Infinity, flows: flowsOf(state, places) },
];

export function epochsAfter(
  epochs: readonly Epoch[],
  state: State,
  time: number,
  places = placesOf(state),
): Epoch[] {
  const before = epochs.filter(({ since }) => since < time);
  const isKnown = (_: Epoch, i: number) =>
    !(before[i + 1]?.since < time - MEMORY);
  const [first, ...others] = before.filter(isKnown);
  return [
    { ...first, since: -Infinity },
    ...others,
    { since: time, flows: flowsOf(state, places) },
  ];
}

/** The height of the device counts less than its width. */
const lengthBetween = (a: Point, b: Point) =>
  Math.hypot(b.u - a.u, 0.3 * (b.v - a.v));

interface Point {
  u: number;
  v: number;
}

/** At an even speed along the way */
function pointOn(way: readonly Point[], share: number): Point {
  const lengths = way.slice(1).map((to, i) => lengthBetween(way[i], to));
  let left = share * lengths.reduce((sum, length) => sum + length, 0);
  let i = 0;
  while (i < lengths.length - 1 && left > lengths[i]) left -= lengths[i++];
  const [from, to] = [way[i], way[i + 1]];
  const part = lengths[i] > 0 ? Math.min(1, left / lengths[i]) : 0;
  return {
    u: from.u + (to.u - from.u) * part,
    v: from.v + (to.v - from.v) * part,
  };
}

const WOBBLE = 0.012;
const KINDS: readonly Kind[] = ["electron", "hole"];

/** All that passes at a moment, with its flashes */
export function passingIn(
  epochs: readonly Epoch[],
  time: number,
  regions: readonly Span[],
): { carriers: Carrier[]; flashes: Flash[] } {
  const carriers: Carrier[] = [];
  const flashes: Flash[] = [];

  function show(
    { name, rate, pass }: Flow,
    flow: number,
    lane: number,
    turn: number,
    age: number,
  ) {
    const seed = 1000 * flow + lane;
    const {
      ways,
      isCreated,
      recombines,
      bow = 0,
    }: Pass = pass((what) => chance(seed, turn, what));
    // Pairs meet early, so that their flash belongs to the pass.
    const lasting = 1 / rate - (recombines ? FLASH : 0);
    const share = age / lasting;
    const point = ({ v, ...spot }: Spot) => ({
      u: uOf({ ...spot, v }, regions),
      v,
    });
    const swing = Math.sin(Math.PI * Math.min(1, share));
    const waves = 2 + 2 * chance(seed, turn, 100);
    const phase = 2 * Math.PI * chance(seed, turn, 101);
    for (const kind of KINDS) {
      const way = ways[kind];
      if (!way || share > 1) continue;
      const { u, v } = pointOn(way.map(point), share);
      const aside = kind === "electron" ? bow : -bow;
      carriers.push({
        key: `${name}/${lane}/${turn}/${kind}`,
        kind,
        u: clamp(u + aside * swing),
        v: v + WOBBLE * swing * Math.sin(2 * Math.PI * waves * share + phase),
        opacity: 1,
      });
    }
    const way = ways.electron!;
    if (isCreated && age > 0 && age < FLASH)
      flashes.push({
        kind: "generation",
        ...point(way[0]),
        age: age / FLASH,
        opacity: 1,
      });
    if (recombines && share > 1)
      flashes.push({
        kind: "recombination",
        ...point(way[way.length - 1]),
        age: (age - lasting) / FLASH,
        opacity: 1,
      });
  }

  epochs.forEach(({ since, flows }, i) => {
    if (since > time) return;
    const until = epochs[i + 1]?.since ?? Infinity;
    for (const flow of flows) {
      const { name, count, rate } = flow;
      if (count <= 0 || until <= time - 1 / rate) continue;
      const number = FLOWS.indexOf(name);
      for (let lane = 0; lane < count; lane++) {
        // The lanes are out of step, whatever flows in them.
        const phase = chance(number, lane, 0);
        const turn = Math.floor(time * rate - phase);
        const start = (turn + phase) / rate;
        if (start < since || start >= until) continue;
        const isRunning =
          lane + 1 <= count ||
          chance(1000 * number + lane, turn, 102) < count - lane;
        if (isRunning) show(flow, number, lane, turn, time - start);
      }
    }
  });
  return { carriers, flashes };
}
