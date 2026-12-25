import type { JunctionState } from "~/lib/junction/state";
import type { Run } from "~/lib/time";

/** The charge still stored has to flow off first, as the junction's process says of its states later. */
const isSwitchedIntoReverse = (
  { values, settings, isStoring }: JunctionState,
  end: JunctionState,
) =>
  end.settings.U < 0 &&
  values.Uj! > 0 &&
  (isStoring || settings.U >= 0) &&
  !end.settings.metal;

/** What the device shows, by its key in `EFFECTS`: the case of the settings, or the charge that delays it */
export function effectOf({ change, t }: Run): string {
  const { end } = change;
  if (end.simulation !== "junction" || change.hasEnded(t)) return end.case;
  const shown = change.at(0) as JunctionState;
  return isSwitchedIntoReverse(shown, end) ? "storage" : end.case;
}
