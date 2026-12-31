import type { BipolarState } from "~/lib/bipolar/state";
import { clamp } from "~/lib/clamp";
import type { Places } from "~/lib/places";

import { injectionOf, LEAST_RECOMBINING } from "./currents";
import type { Hands } from "./hands";
import { type Group, kindsOf } from "./standing";
import { acrossZones, PACE } from "./zones";

const [EMITTER, BASE, COLLECTOR] = [0, 2, 4];

export function inBipolar(
  hands: Hands,
  state: BipolarState,
  groups: Group[],
  { regions }: Places,
) {
  const { draw, times } = hands;
  const [major, minor] = kindsOf(state);
  const { cross, createIn, exchange } = acrossZones(hands, regions);
  const paceOf = (name: string) => PACE * hands.paceOf(name);
  const { isInverse, j, reached } = injectionOf(state);
  const [injecting, blocking] = isInverse
    ? [COLLECTOR, EMITTER]
    : [EMITTER, COLLECTOR];
  const recombining = clamp(1 - reached, LEAST_RECOMBINING, 0.98);

  const { jpE, jpC } = state.values;
  const largest = Math.max(j, jpE, jpC);
  /** In proportion: near U_CE = 0 more holes go from the base into the collector than electrons through the base. */
  const besideOthers = (j: number) =>
    largest > 0 ? paceOf("through the base") * (Math.max(0, j) / largest) : 0;

  times(paceOf("punch-through"), () => cross(major, EMITTER, BASE));
  // Between the two zones nothing holds them.
  if (state.case === "punch")
    for (const _ of hands.free(BASE, major)) cross(major, BASE, COLLECTOR);
  times(paceOf("generation at the blocking junction"), () =>
    createIn((blocking + BASE) / 2, 0.5),
  );
  if (state.case !== "punch") {
    exchange(1, state.UjBE, state.values.UT);
    exchange(3, state.UjBC, state.values.UT);
  }

  const lose = ({ cell, kind }: Group) =>
    hands.recombine(hands.oneOf(hands.free(cell, kind)));
  for (const group of groups) {
    const { cell } = group;
    if (!group.isStored) hands.keepNeutral(group);
    else if (cell === BASE)
      hands.keepStored(group, {
        arriving: besideOthers(j),
        towards: isInverse ? "left" : "right",
        come: () => cross(major, injecting, BASE),
        go: () =>
          draw() < recombining ? lose(group) : cross(major, BASE, blocking),
      });
    else
      hands.keepStored(group, {
        arriving: Math.max(
          cell === injecting
            ? paceOf("base current into the injecting region")
            : 0,
          besideOthers(cell === EMITTER ? jpE : jpC),
        ),
        come: () => cross(minor, BASE, cell),
        // During a change the stored charge flows back.
        go: () => (state.began ? cross(minor, cell, BASE) : lose(group)),
      });
  }
}
