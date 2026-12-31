import { type ChangedConstants, hasSameConstants } from "~/lib/constants";
import type { Language } from "~/lib/language";
import { mirrorOf } from "~/lib/mirror";
import { writtenChoice } from "~/lib/names";
import {
  entryOf,
  hasSameValues,
  isSameValue,
  parametersOf,
  type Settings,
} from "~/lib/parameters";
import { QUANTITIES, type Quantity } from "~/lib/quantities";
import { writtenParameter } from "~/lib/scales";
import type { Simulation } from "~/lib/settings";
import { say } from "~/lib/texts";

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
  hasSameConstants(one.constants, other.constants);

/** Why a setting cannot be frozen, as the key of its text */
export function refusalOf(shadows: readonly Shadow[], wanted: Frozen) {
  if (shadows.some((shadow) => isSameShadow(shadow, wanted)))
    return "shadowExists";
  return shadows.length >= MOST_SHADOWS ? "shadowsFull" : undefined;
}

/** With those again that were deleted from `before`, each ahead of what followed it, as far as there is room */
export function restored(
  shadows: readonly Shadow[],
  deleted: readonly Shadow[],
  before: readonly Shadow[],
) {
  let all = [...shadows];
  for (const shadow of deleted) {
    if (refusalOf(all, shadow)) continue;
    // One frozen since may have taken the colour.
    const isTaken = all.some(({ color }) => color === shadow.color);
    const back = isTaken ? { ...shadow, color: freeColour(all) } : shadow;
    const followers = before.slice(before.indexOf(shadow) + 1);
    const at = all.findIndex(({ id }) => followers.some((it) => it.id === id));
    all = all.toSpliced(at < 0 ? all.length : at, 0, back);
  }
  return all;
}

export const freeColour = (shadows: readonly Shadow[]): Colour =>
  COLOURS.find((colour) => shadows.every(({ color }) => color !== colour)) ??
  COLOURS[0];

/** A name, or symbol and value: "Metall", "U = 450 mV" */
export type Difference = string | { symbol: string; value: string };

/** What a shadow would change, in the order of the link; the constants last */
export function differencesOf(
  simulation: Simulation,
  { params, constants }: Frozen,
  now: Frozen,
  language: Language,
): Difference[] {
  const [frozen, present] = [params, now.params];
  const differences = parametersOf(simulation)
    .filter((name) => !isSameValue(frozen[name], present[name]))
    .map((name): Difference => {
      const value = frozen[name];
      if (name === "metal") return say(language, value ? "metal" : "pRegion");
      if (typeof value !== "number") return writtenChoice(String(value));
      const { tex, control } = entryOf(simulation, name);
      if (!tex) return control[language];
      return {
        symbol: QUANTITIES[mirrorOf(name as Quantity, params)].text,
        value: writtenParameter(simulation, name, value, params, language),
      };
    });
  return hasSameConstants(constants, now.constants)
    ? differences
    : [...differences, say(language, "shadowOtherConstants")];
}
