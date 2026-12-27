import type { Constants } from "~/lib/constants";
import { mix } from "~/lib/mix";
import {
  entryOf,
  parametersOf,
  type Settings,
  type Values,
} from "~/lib/parameters";
import { scaleOf } from "~/lib/scales";
import type { Simulation } from "~/lib/settings";

/** On the way from one setting to another: every slider evenly by its place. `k` from 0 to 1 */
export function between<T extends Settings>(
  simulation: Simulation,
  from: T,
  to: T,
  k: number,
  constants: Constants,
): T {
  if (k <= 0) return from;
  if (k >= 1) return to;
  const [before, after]: [Values, Values] = [from, to];
  // The voltage of the junction then has another slider.
  const isOtherMaterial = before.material !== after.material;
  const at: Record<string, unknown> = { ...after };
  for (const name of parametersOf(simulation)) {
    const [a, b] = [before[name], after[name]];
    if (a === b || name === "lamp" || name === "cut") continue;
    if (typeof a !== "number" || typeof b !== "number")
      at[name] = k < 0.5 ? a : b;
    else if (isOtherMaterial && entryOf(simulation, name).modelUnit === "V")
      at[name] = mix(a, b, k);
    else {
      const [start, end] = [from, to].map((settings) =>
        scaleOf(simulation, name, settings, constants),
      );
      at[name] = end.valueAt(mix(start.shareOf(a), end.shareOf(b), k));
    }
  }
  return at as T;
}
