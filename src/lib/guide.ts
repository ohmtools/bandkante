import type { Both } from "~/lib/language";
import type { Lens } from "~/lib/lenses";
import type { Patch } from "~/lib/parameters";
import type { Simulation } from "~/lib/settings";

import data from "./texts/guide.json";

export interface Step {
  key: string;
  title: Both;
  text: Both;
  /** Number of the effect it shows; `key` is the key of the effect then. */
  effect?: string;
  /** What differs from the initial state */
  set: Patch;
  /** Holds for a moment first, so that a process begins from there */
  before?: Patch;
  lens?: Lens;
  chart?: string;
  /** With the sketch of the atoms */
  atoms?: boolean;
}

export const GUIDE = data as unknown as Readonly<
  Record<Simulation, readonly Step[]>
>;
