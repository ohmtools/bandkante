/** From a to b, `share` of the way */
export const mix = (a: number, b: number, share: number) => a + (b - a) * share;

export const clamp = (value: number, min = 0, max = 1) =>
  Math.min(max, Math.max(min, value));

/** From 0 to 1, softly at both ends */
export function smooth(x: number) {
  const share = clamp(x);
  return share * share * (3 - 2 * share);
}
