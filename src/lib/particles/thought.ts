import { clamp } from "~/lib/clamp";
import type { JunctionState } from "~/lib/junction/state";
import { JUNCTION, placesOf, type Span } from "~/lib/places";

import { carriersIn, crowdFrom } from "./crowd";
import { mix } from "~/lib/mix";
import { type Carrier, FLASH, type Flash, type Kind } from "./spot";
import { type Group, groupsOf } from "./standing";

/** Two crystals meet, and between them the depletion zone grows. */
export interface Thought {
  /** Between the crystals, around the junction, in widths of the device */
  gap: number;
  /** As far as it has grown */
  zone: Span;
  carriers: readonly Carrier[];
  flashes: readonly Flash[];
}

/** How long it lasts, s on the screen */
export const THOUGHT = 2;
/** Shares of it: until then the crystals come together, and then the zone grows. */
const MEETING = 0.45;
const GROWN = 0.9;
/** All pairs have recombined this much earlier. */
const HASTE = 1.5;

const WIDEST_GAP = 0.16;
const IN_EACH = 13;
const LEAST_PAIRS = 3;

/**
 * What is there after so many seconds, on the way to the junction of `state`, where at the particle time `time` there
 * are `carriers`.
 */
export function thoughtAt(
  seconds: number,
  state: JunctionState,
  time: number,
  carriers: readonly Carrier[],
): Thought {
  const share = clamp(seconds / THOUGHT);
  const gap = WIDEST_GAP * (1 - clamp(share / MEETING)) ** 3;
  const growth = clamp((share - MEETING) / (GROWN - MEETING));
  /** In the end the carriers of the device take the place of these. */
  const settled = clamp((share - GROWN) / (1 - GROWN));
  const faded = (all: readonly Carrier[], by: number) =>
    by > 0 ? all.map((one) => ({ ...one, opacity: one.opacity * by })) : [];

  const places = placesOf(state);
  const { u0, u1 } = places.regions[1];
  const inZone = Math.max(
    (JUNCTION - u0) / JUNCTION,
    (u1 - JUNCTION) / (1 - JUNCTION),
  );
  const pairs = Math.min(
    IN_EACH,
    Math.max(LEAST_PAIRS, Math.round(IN_EACH * inZone)),
  );

  // Who remains stands in its region, and the pairs beside the junction; the gap pushes all of them together.
  const strip = pairs / IN_EACH;
  const inP = (u: number) => (u * (JUNCTION - gap / 2)) / JUNCTION;
  const inN = (u: number) =>
    1 - ((1 - u) * (1 - JUNCTION - gap / 2)) / (1 - JUNCTION);
  const regions: Span[] = [
    { u0: 0, u1: inP(u0) },
    { u0: JUNCTION, u1: JUNCTION },
    { u0: inN(u1), u1: 1 },
    { u0: inP(JUNCTION * (1 - strip)), u1: inP(JUNCTION) },
    { u0: inN(JUNCTION), u1: inN(mix(JUNCTION, 1, strip)) },
  ];
  const groups = groupsOf(state, places).map((group): Group => {
    const isMajority = (group.kind === "hole") === (group.region === 0);
    return { ...group, count: isMajority ? IN_EACH - pairs : 0 };
  });
  const [holes, electrons] = [3, 4].map((region) => ({
    ...groups[0],
    kind: (region === 3 ? "hole" : "electron") as Kind,
    region,
    count: pairs,
  }));
  const at = (groups: readonly Group[]) =>
    carriersIn(crowdFrom(groups), time, regions);

  const run = growth * HASTE;
  const downwards = (group: Group) => at([group]).toSorted((a, b) => a.v - b.v);
  const [ofP, ofN] = [holes, electrons].map(downwards);
  const heights = ofP.map(({ v }, i) => (v + ofN[i].v) / 2);
  const running = [...ofP, ...ofN].map((carrier, i): Carrier => ({
    ...carrier,
    key: `pair/${carrier.kind}/${carrier.key}`,
    u: mix(carrier.u, JUNCTION, run),
    v: mix(carrier.v, heights[i % heights.length], run),
  }));
  const met = THOUGHT * mix(MEETING, GROWN, 1 / HASTE);
  const age = (seconds - met) / FLASH;
  return {
    gap,
    zone: { u0: mix(JUNCTION, u0, growth), u1: mix(JUNCTION, u1, growth) },
    carriers: [
      ...faded(at(groups), 1 - settled).map((one) => ({
        ...one,
        key: `rest/${one.key}`,
      })),
      ...(run < 1 ? running : []),
      ...faded(carriers, settled),
    ],
    flashes:
      age >= 0 && age < 1
        ? heights.map((v) => ({
            kind: "recombination",
            u: JUNCTION,
            v,
            age,
            opacity: 1,
          }))
        : [],
  };
}
