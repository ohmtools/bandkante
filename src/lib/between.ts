import type { Constants } from "~/lib/constants";
import {
  entryOf,
  parametersOf,
  type Settings,
  type Values,
} from "~/lib/parameters";
import { shareOf, valueAt } from "~/lib/scales";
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
  const mix = (a: number, b: number) => a + (b - a) * k;
  // The voltage of the junction then has another slider.
  const isOtherMaterial = before.material !== after.material;
  const at: Record<string, unknown> = { ...after };
  for (const name of parametersOf(simulation)) {
    const [a, b] = [before[name], after[name]];
    if (a === b || name === "lamp" || name === "cut") continue;
    if (typeof a !== "number" || typeof b !== "number")
      at[name] = k < 0.5 ? a : b;
    else if (isOtherMaterial && entryOf(simulation, name).modelUnit === "V")
      at[name] = mix(a, b);
    else {
      const share = mix(
        shareOf(simulation, name, a, from, constants),
        shareOf(simulation, name, b, to, constants),
      );
      at[name] = valueAt(simulation, name, share, to, constants);
    }
  }
  return at as T;
}
