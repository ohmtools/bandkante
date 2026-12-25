import type { ChangedConstants } from "~/lib/constants";
import { isSameValue, type Settings } from "~/lib/parameters";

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

const hasSameValues = (one: object, other: object) =>
  Object.keys({ ...one, ...other }).every((name) =>
    isSameValue(
      (one as Record<string, unknown>)[name],
      (other as Record<string, unknown>)[name],
    ),
  );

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
