import { type Constant, type Constants, DEFAULTS } from "~/lib/constants";
import type { Process } from "~/lib/device";
import { INITIAL } from "~/lib/parameters";
import type { SettingsOf } from "~/lib/settings";
import { glideOf } from "~/lib/time/glide";

import { junction } from ".";
import { begin } from "./process";
import type { JunctionState } from "./state";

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

/** What a change begins at the state that is shown */
export function changed(
  shown: JunctionState,
  change: Partial<Settings>,
): Process<"junction"> {
  const to = { ...shown.settings, ...change };
  const { tau } = junction.solve(to, shown.constants);
  return begin(
    shown,
    glideOf<"junction">(shown.settings, to, Math.max(shown.tau, tau)),
  );
}
