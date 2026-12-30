import type { State } from "~/lib/device";
import { placesOf } from "~/lib/places";

import { carriersIn, type Crowd, crowdOf, flashesIn } from "./crowd";
import { crowdAfter, storedAfter } from "./crowd-after";
import { type Epoch, epochsAfter, epochsOf, passingIn } from "./passes";
import type { Carrier, Flash } from "./spot";

export { noteOf } from "./flows";
export type { Carrier, Flash } from "./spot";
export { dotScale } from "./standing";
export { THOUGHT, thoughtAt } from "./thought";

export interface Particles {
  carriers: readonly Carrier[];
  flashes: readonly Flash[];
}

/** What is known of all carriers; the particle time alone says where they are. */
export interface Swarm {
  standing: Crowd;
  passing: readonly Epoch[];
}

/** `shown`: the device on its way to `state`, which its stored minorities follow */
export function swarmOf(state: State, shown = state): Swarm {
  const places = placesOf(state);
  return {
    standing: crowdOf(state, shown),
    passing: epochsOf(state, places),
  };
}

/** From the particle time `time` on it becomes the one of `state`, a steady state; before, all stays as it was. */
export function swarmAfter(
  { standing, passing }: Swarm,
  state: State,
  time: number,
  shown = state,
): Swarm {
  return {
    standing: crowdAfter(standing, state, time, shown),
    passing: epochsAfter(passing, state, time),
  };
}

/** The same one, but at the particle time `time` as many minorities are stored as in `shown`. */
export function swarmFollowing(
  swarm: Swarm,
  shown: State,
  time: number,
): Swarm {
  const standing = storedAfter(swarm.standing, shown, time);
  return standing === swarm.standing ? swarm : { ...swarm, standing };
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
