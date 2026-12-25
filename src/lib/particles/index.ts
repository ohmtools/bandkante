import type { State } from "~/lib/device";
import { placesOf } from "~/lib/places";

import { carriersIn, type Crowd, crowdOf, flashesIn } from "./crowd";
import { crowdAfter } from "./crowd-after";
import { type Epoch, epochsAfter, epochsOf, passingIn } from "./passes";
import type { Carrier, Flash } from "./spot";

export { noteOf } from "./flows";
export type { Carrier, Flash, Kind } from "./spot";
export { dotScale } from "./standing";
export { THOUGHT, type Thought, thoughtAt } from "./thought";

export interface Particles {
  carriers: readonly Carrier[];
  flashes: readonly Flash[];
}

/** What is known of all carriers; the particle time alone says where they are. */
export interface Swarm {
  standing: Crowd;
  passing: readonly Epoch[];
}

export function swarmOf(state: State): Swarm {
  const places = placesOf(state);
  return {
    standing: crowdOf(state, places),
    passing: epochsOf(state, places),
  };
}

/** From the particle time `time` on it becomes the one of `state`, a steady state; before, all stays as it was. */
export function swarmAfter(
  { standing, passing }: Swarm,
  state: State,
  time: number,
): Swarm {
  const places = placesOf(state);
  return {
    standing: crowdAfter(standing, state, time, places),
    passing: epochsAfter(passing, state, time, places),
  };
}

/** Everybody at the particle time `time`, on the device as it is shown */
export function particlesAt(
  { standing, passing }: Swarm,
  time: number,
  shown: State,
): Particles {
  const { regions } = placesOf(shown);
  const others = passingIn(passing, time, regions);
  return {
    carriers: [...carriersIn(standing, time, regions), ...others.carriers],
    flashes: [...flashesIn(standing, time, regions), ...others.flashes],
  };
}
