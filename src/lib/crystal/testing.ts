import { type Constants, DEFAULTS } from "~/lib/constants";
import { INITIAL } from "~/lib/parameters";
import type { SettingsOf } from "~/lib/settings";
import { glideOf } from "~/lib/time/glide";

import { begin } from "./process";
import { solve } from "./solve";
import type { CrystalState } from "./state";

/** What a case of the reference values gives: what differs from the initial state */
export type Given = Partial<SettingsOf["crystal"]> & {
  constants?: Partial<Constants>;
};

export const solved = ({ constants, ...given }: Given = {}) =>
  solve({ ...INITIAL.crystal, ...given }, { ...DEFAULTS, ...constants });

/** What a change begins at the state that is shown */
export function changed(
  shown: CrystalState,
  change: Partial<SettingsOf["crystal"]>,
) {
  const to = { ...shown.settings, ...change };
  const tau = Math.max(shown.tau, solve(to, shown.constants).tau);
  return begin(shown, glideOf<"crystal">(shown.settings, to, tau));
}
