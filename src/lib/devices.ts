import { bipolar } from "~/lib/bipolar";
import type { Constants } from "~/lib/constants";
import { crystal } from "~/lib/crystal";
import type { Device, State, StateOf } from "~/lib/device";
import { junction } from "~/lib/junction";
import { mosfet } from "~/lib/mosfet";
import type { SettingsOf, Simulation } from "~/lib/settings";

export const DEVICES: { readonly [S in Simulation]: Device<S> } = {
  crystal,
  junction,
  bipolar,
  mosfet,
};

const kept = new WeakMap<object, State>();

/** The steady state. Each object of settings is solved once, though limits, moment and texts ask for it. */
export function solved<S extends Simulation>(
  simulation: S,
  settings: SettingsOf[S],
  constants: Constants,
): StateOf[S] {
  const before = kept.get(settings);
  if (before?.constants === constants) return before as StateOf[S];
  const state = DEVICES[simulation].solve(settings, constants);
  kept.set(settings, state);
  return state;
}
