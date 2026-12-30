import type { State } from "~/lib/device";
import { placesOf } from "~/lib/places";

import { carriersIn, type Crowd, crowdOf, flashesIn } from "./crowd";
import { crowdAfter, storedAfter } from "./crowd-after";
import { type Gas, gasAfter, gasAt, gasOf, gasUntil } from "./gas";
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
export type Swarm =
  /** In the junction each one moves by itself, and all of them together are the current. */
  | { gas: Gas }
  /** In the other devices most stand, and the current passes between them. */
  | { standing: Crowd; passing: readonly Epoch[] };

/** At the particle time `time`; `shown`: the device on its way to `state`, which its stored minorities follow */
export function swarmOf(state: State, time = 0, shown = state): Swarm {
  if (shown.simulation === "junction") return { gas: gasOf(shown, time) };
  return {
    standing: crowdOf(state, shown),
    passing: epochsOf(state, placesOf(state)),
  };
}

/** From the particle time `time` on it becomes the one of `state`, a steady state; before, all stays as it was. */
export function swarmAfter(
  swarm: Swarm,
  state: State,
  time: number,
  shown = state,
): Swarm {
  if ("gas" in swarm)
    return swarmUntil({ gas: gasUntil(swarm.gas, time) }, shown, time);
  return {
    standing: crowdAfter(swarm.standing, state, time, shown),
    passing: epochsAfter(swarm.passing, state, time),
  };
}

/** The same one, but at the particle time `time` as many minorities are stored as in `shown`. */
export function swarmFollowing(
  swarm: Swarm,
  shown: State,
  time: number,
): Swarm {
  if ("gas" in swarm) return swarmUntil(swarm, shown, time);
  const standing = storedAfter(swarm.standing, shown, time);
  return standing === swarm.standing ? swarm : { ...swarm, standing };
}

/** In a junction everybody has gone on until the particle time `time`. */
export function swarmUntil(swarm: Swarm, shown: State, time: number): Swarm {
  if (!("gas" in swarm) || shown.simulation !== "junction") return swarm;
  const gas = gasAfter(swarm.gas, shown, time);
  return gas === swarm.gas ? swarm : { gas };
}

/** Everybody at the particle time `time`, on the device as it is shown */
export function particlesAt(
  swarm: Swarm,
  time: number,
  shown: State,
): Particles {
  const { regions } = placesOf(shown);
  if ("gas" in swarm) return gasAt(swarm.gas, time, regions);
  const { standing, passing } = swarm;
  const others = passingIn(passing, time, regions);
  return {
    carriers: [...carriersIn(standing, time, regions), ...others.carriers],
    flashes: [...flashesIn(standing, time, regions), ...others.flashes],
  };
}
