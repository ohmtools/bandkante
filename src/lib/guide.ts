import type { Both } from "~/lib/language";
import type { Lens } from "~/lib/lenses";
import type { Patch } from "~/lib/parameters";
import type { Simulation } from "~/lib/settings";

import effects from "./texts/effects.json";
import data from "./texts/guide.json";

export interface Step {
  key: string;
  title: Both;
  text: Both;
  /** Number of the effect it shows; `key` is the key of the effect then. */
  effect?: string;
  /** Pages of the lecture notes, for an effect */
  ref?: string;
  /** What differs from the initial state */
  set: Patch;
  /** Holds for a moment first, so that a process begins from there */
  before?: Patch;
  lens?: Lens;
  chart?: string;
  /** With the sketch of the atoms */
  atoms?: boolean;
}

/** A step that shows an effect has the effect's title and text. */
export const GUIDE = Object.fromEntries(
  Object.entries(data).map(([simulation, steps]) => {
    const texts: Readonly<Record<string, object>> =
      effects[simulation as Simulation];
    return [simulation, steps.map((step) => ({ ...texts[step.key], ...step }))];
  }),
) as unknown as Readonly<Record<Simulation, readonly Step[]>>;
