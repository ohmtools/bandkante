import type { Span } from "~/lib/places";

export type Kind = "electron" | "hole";

/** One dot on the device */
export interface Carrier {
  /** Two frames show the same carrier under the same key; one that comes in again at the other contact has a new one. */
  key: string;
  kind: Kind;
  /** From 0 to 1 over the width */
  u: number;
  /** From 0 at the upper edge to 1 */
  v: number;
  opacity: number;
  /** Thermal motion around this place, in radii of the dot: never farther than one, so that it hides no current */
  tremble?: { x: number; y: number };
}

/** A pair comes into being or recombines. */
export interface Flash {
  kind: "generation" | "recombination";
  u: number;
  v: number;
  /** From 0 to 1 */
  age: number;
  /** Of the whole flash, beside what its age does */
  opacity: number;
}

/** A place that moves with the edges of its region, or, without one, stands on the device */
export interface Spot {
  region: number | null;
  /** Share of the width of the region or the device */
  u: number;
  v: number;
}

export const onDevice = (u: number, v: number): Spot => ({
  region: null,
  u,
  v,
});

export const inRegion = (region: number, u: number, v: number): Spot => ({
  region,
  u,
  v,
});

export function uOf({ region, u }: Spot, regions: readonly Span[]) {
  if (region === null) return u;
  const { u0, u1 } = regions[region];
  return u0 + u * (u1 - u0);
}

/** How long a flash is seen, s of particle time */
export const FLASH = 0.5;
