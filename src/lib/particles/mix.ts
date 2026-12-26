import { clamp } from "~/lib/clamp";

/** From a to b, `share` of the way */
export const mix = (a: number, b: number, share: number) => a + (b - a) * share;

/** From 0 to 1, softly at both ends */
export function smooth(x: number) {
  const share = clamp(x);
  return share * share * (3 - 2 * share);
}
