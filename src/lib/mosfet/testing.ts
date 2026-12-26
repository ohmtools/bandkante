import { type Constants, DEFAULTS } from "~/lib/constants";
import { INITIAL } from "~/lib/parameters";

import { solve } from "./solve";
import type { Settings } from "./transistor";

export type Given = Partial<Settings>;

export const settingsWith = (given: Given): Settings => ({
  ...INITIAL.mosfet,
  ...given,
});

/** Links and reference values name a constant "c.q". */
export const constantsWith = (changes: Record<string, number> = {}) =>
  ({
    ...DEFAULTS,
    ...Object.fromEntries(
      Object.entries(changes).map(([key, value]) => [
        key.replace(/^c\./, ""),
        value,
      ]),
    ),
  }) as Constants;

export const solved = (given: Given = {}, changes?: Record<string, number>) =>
  solve(settingsWith(given), constantsWith(changes));
