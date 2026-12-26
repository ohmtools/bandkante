import {
  type ChangedConstants,
  type Constants,
  constantsWith,
  changedOnly,
} from "~/lib/constants";
import { INITIAL } from "~/lib/parameters";
import type { SettingsOf } from "~/lib/settings";

import { reference } from "../../../test/reference";
import { solve } from "./solve";

type Settings = SettingsOf["bipolar"];
export type Given = Partial<Settings>;

const settingsWith = (given: Given): Settings => ({
  ...INITIAL.bipolar,
  ...given,
});

export const solved = (given: Given = {}, changed: ChangedConstants = {}) =>
  solve(settingsWith(given), constantsWith(changed));

/** Links and reference values name a constant "c.q"; one beyond its limits keeps its default. */
const constantsOf = (changes: Record<string, number> = {}): Constants =>
  constantsWith(
    changedOnly(
      Object.fromEntries(
        Object.entries(changes).map(([key, value]) => [
          key.replace(/^c\./, ""),
          value,
        ]),
      ),
    ),
  );

/** A file of reference values with whole settings and constants */
export const casesOf = <Expected>(file: string) =>
  reference<
    Given,
    Expected,
    { constants?: Record<string, number>; tolerance: number }
  >(file).cases.map(({ given, constants, ...one }) => ({
    ...one,
    settings: settingsWith(given),
    constants: constantsOf(constants),
  }));
