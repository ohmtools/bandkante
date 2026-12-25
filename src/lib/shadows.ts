import type { ChangedConstants } from "~/lib/constants";
import { hasSameValues, type Settings } from "~/lib/parameters";

/** By their names in the storage, in the order in which they are given out */
export const COLOURS = [
  "grey",
  "teal",
  "lime",
  "amber",
  "violet",
  "blue",
  "orange",
] as const;

export type Colour = (typeof COLOURS)[number];

/** A setting that stays to compare with, in the form of the storage */
export interface Shadow {
  id: string;
  params: Settings;
  /** The changed ones */
  constants: ChangedConstants;
  color: Colour;
}

export const MOST_SHADOWS = 6;

type Frozen = Pick<Shadow, "params" | "constants">;

export const isSameShadow = (one: Frozen, other: Frozen) =>
  hasSameValues(one.params, other.params) &&
  hasSameValues(one.constants, other.constants);

/** Why a setting cannot be frozen, as the key of its text */
export function refusalOf(shadows: readonly Shadow[], wanted: Frozen) {
  if (shadows.some((shadow) => isSameShadow(shadow, wanted)))
    return "shadowExists";
  return shadows.length >= MOST_SHADOWS ? "shadowsFull" : undefined;
}

export const freeColour = (shadows: readonly Shadow[]): Colour =>
  COLOURS.find((colour) => shadows.every(({ color }) => color !== colour)) ??
  COLOURS[0];
