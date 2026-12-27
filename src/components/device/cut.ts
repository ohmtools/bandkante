import { clamp } from "~/lib/clamp";
import type { State } from "~/lib/device";
import { WELL } from "~/lib/places";

const CHANNEL = 1 - 2 * WELL;

/** Where a cut through the channel, 0 to 1 from the source to the drain, lies over the device; and back */
export const placeOfCut = (cut: number) => WELL + CHANNEL * cut;
/** Below 0 in the source, above 1 in the drain */
export const placeInChannel = (u: number) => (u - WELL) / CHANNEL;
export const cutAt = (u: number) => clamp(placeInChannel(u));

/** Where the lens reads off: a MOSFET at its cut, the others at the read head, if there is one */
export const headOf = (state: State, readHead: number | null) =>
  state.simulation === "mosfet" ? placeOfCut(state.settings.cut) : readHead;
