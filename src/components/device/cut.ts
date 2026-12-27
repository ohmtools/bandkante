import { clamp } from "~/lib/clamp";
import { WELL } from "~/lib/places";

const CHANNEL = 1 - 2 * WELL;

/** Where a cut through the channel, 0 to 1 from the source to the drain, lies over the device; and back */
export const placeOfCut = (cut: number) => WELL + CHANNEL * cut;
/** Below 0 in the source, above 1 in the drain */
export const placeInChannel = (u: number) => (u - WELL) / CHANNEL;
export const cutAt = (u: number) => clamp(placeInChannel(u));
