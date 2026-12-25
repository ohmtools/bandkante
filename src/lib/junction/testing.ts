import { type Constant, type Constants, DEFAULTS } from "~/lib/constants";
import { INITIAL } from "~/lib/parameters";
import type { SettingsOf } from "~/lib/settings";

import { junction } from ".";

type Settings = SettingsOf["junction"];

/** As in the files of reference values: what differs from the initial state, constants as `c.<name>` */
export type Given = { readonly [name: string]: unknown } & Partial<
  Omit<Settings, "metal">
> & { metal?: boolean | number };

export function settingsOf({ metal, ...given }: Given): Settings {
  const settings = { ...INITIAL.junction, metal: !!metal };
  const isSetting = ([name]: [string, unknown]) => name in settings;
  return {
    ...settings,
    ...Object.fromEntries(Object.entries(given).filter(isSetting)),
  };
}

export const constantsOf = (given: Given): Constants => ({
  ...DEFAULTS,
  ...(Object.fromEntries(
    Object.entries(given)
      .filter(([name]) => name.startsWith("c."))
      .map(([name, value]) => [name.slice(2), value]),
  ) as Partial<Record<Constant, number>>),
});

export const solved = (given: Given = {}) =>
  junction.solve(settingsOf(given), constantsOf(given));
