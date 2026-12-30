import type { State } from "~/lib/device";

import { cellsOf } from "./cells";
import { type Gas, gasAt } from "./gas";
import type { Carrier, Flash } from "./spot";

export { noteOf } from "./currents";
/** What is known of all carriers; the particle time alone says where they are. */
export {
  type Gas as Swarm,
  gasAfter as swarmAfter,
  gasOf as swarmOf,
  gasUntil as swarmUntil,
} from "./gas";
export type { Carrier, Flash } from "./spot";
export { dotScale } from "./standing";
export { THOUGHT, thoughtAt } from "./thought";

export interface Particles {
  carriers: readonly Carrier[];
  flashes: readonly Flash[];
}

/** Everybody at the particle time `time`, on the device as it is shown */
export const particlesAt = (
  swarm: Gas,
  time: number,
  shown: State,
): Particles => gasAt(swarm, time, cellsOf(shown));
