import type { Constants } from "~/lib/constants";
import type { SettingsOf } from "~/lib/settings";

import { limits } from "./cases";
import { describe } from "./describe";
import type { JunctionState } from "./state";
import { operateAt } from "./steady";

export const solve = (
  settings: SettingsOf["junction"],
  constants: Constants,
): JunctionState => describe(operateAt(settings, constants));

/** The same junction at another voltage, or none where the slider would not go */
export function atVoltage(
  { settings, constants }: JunctionState,
  U: number,
): JunctionState | undefined {
  const state = solve({ ...settings, U }, constants);
  return limits(state).length ? undefined : state;
}

/** From where on `holds` is true, between a place where it is not and one where it is */
export function borderBetween(
  not: number,
  yes: number,
  holds: (x: number) => boolean,
): number {
  for (let i = 0; i < 40; i++) {
    const middle = (not + yes) / 2;
    if (holds(middle)) yes = middle;
    else not = middle;
  }
  return yes;
}
