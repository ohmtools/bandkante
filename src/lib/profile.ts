/** A layer of the device from left to right, edges in cm */
export interface Region {
  kind: "n" | "p" | "intrinsic" | "insulator" | "metal" | "depletion";
  from: number;
  to: number;
}

/** Constant space charge, so the field is linear between its two edges. */
export interface ChargeBlock {
  from: number;
  to: number;
  rho: number;
  fieldFrom: number;
  fieldTo: number;
}

/** What the lenses draw, one value for each place; NaN where there is none (bands in a metal). */
export interface Profile {
  n: Float64Array;
  p: Float64Array;
  WL: Float64Array;
  WV: Float64Array;
  WFn: Float64Array;
  WFp: Float64Array;
  E: Float64Array;
  phi: Float64Array;
}

const CURVES = ["n", "p", "WL", "WV", "WFn", "WFp", "E", "phi"] as const;

export const emptyProfile = (places: number) =>
  Object.fromEntries(
    CURVES.map((curve) => [curve, new Float64Array(places)]),
  ) as unknown as Profile;

/** Nearer to each other two Fermi levels are one line, eV. */
const ONE_LEVEL = 1e-3;
export const isOneLevel = (one: number, other: number) =>
  !(Math.abs(one - other) >= ONE_LEVEL);

/** What crystal, junction and bipolar transistor have in common for the pictures, signs as shown (pnp mirrored) */
export interface Layered {
  regions: readonly Region[];
  blocks: readonly ChargeBlock[];
  /** At any places in cm from the left contact, ascending */
  profile(x: ArrayLike<number>): Profile;
}
