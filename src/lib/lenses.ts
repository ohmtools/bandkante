import type { Simulation } from "~/lib/settings";

/** By their names in links, in the order of the tabs; the first is there at the start. */
export const LENSES = {
  crystal: ["bands", "densities"],
  junction: ["bands", "field", "densities", "minorities"],
  bipolar: ["bands", "densities", "minorities", "currents", "field"],
  mosfet: ["cross", "along"],
} as const satisfies Record<Simulation, readonly string[]>;

export type Lens = (typeof LENSES)[Simulation][number];

export const isLensOf = (simulation: Simulation, lens: unknown): lens is Lens =>
  LENSES[simulation].some((one) => one === lens);
