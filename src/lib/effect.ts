import { isSwitchedIntoReverse } from "~/lib/junction";
import type { JunctionState } from "~/lib/junction/state";
import type { Run } from "~/lib/time";

/** What the device shows, by its key in `EFFECTS`: the case of the settings, or the charge that delays it */
export function effectOf({ change, t }: Run): string {
  const { end } = change;
  if (end.simulation !== "junction" || change.hasEnded(t)) return end.case;
  const shown = change.at(0) as JunctionState;
  return isSwitchedIntoReverse(shown, end.settings) ? "storage" : end.case;
}
