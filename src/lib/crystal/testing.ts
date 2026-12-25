import { type Constants, DEFAULTS } from "~/lib/constants";
import { INITIAL } from "~/lib/parameters";
import type { SettingsOf } from "~/lib/settings";

import { solve } from "./solve";

/** What a case of the reference values gives: what differs from the initial state */
export type Given = Partial<SettingsOf["crystal"]> & {
  constants?: Partial<Constants>;
};

export const solved = ({ constants, ...given }: Given = {}) =>
  solve({ ...INITIAL.crystal, ...given }, { ...DEFAULTS, ...constants });
