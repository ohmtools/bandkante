import type { State } from "~/lib/device";
import type { Run } from "~/lib/time";

/** How many U_T of voltage take the current e times as high */
const STEEPNESS: Readonly<Record<string, number>> = {
  ideal: 1,
  recombination: 2,
};

/** What a state shows, by its key in `EFFECTS`: its case, or that case with a text of its own */
export function effectIn(state: State): string {
  if (state.simulation === "junction" && state.case in STEEPNESS) {
    const { j = 0, UT = 0 } = state.values;
    const isHalfAsSteep = state.R * j > STEEPNESS[state.case] * UT;
    return isHalfAsSteep ? `${state.case}WithBulk` : state.case;
  }
  return state.case;
}

/** What the device shows: the effect of the settings, or the charge that delays it */
export const effectOf = ({ change, t }: Run): string =>
  change.storage === undefined || change.hasEnded(t)
    ? effectIn(change.end)
    : "storage";
