import { expect, test } from "vitest";

import { DEFAULTS } from "~/lib/constants";
import {
  entryOf,
  parametersOf,
  type Settings,
  settingsWith,
  SIMULATIONS,
  type Values,
} from "~/lib/parameters";
import { rangeOf, writtenParameter } from "~/lib/scales";

import { hasSameScales } from "./same-scales";

const OTHERS: Values = {
  type: "pnp",
  metal: true,
  material: "GaN",
};

test.each(SIMULATIONS)(
  "%s: what no other scale or sign follows from changes no control but its own",
  (simulation) => {
    const initial = settingsWith(simulation, {});
    const all = parametersOf(simulation);
    const sliders = all.filter((one) => entryOf(simulation, one).scale);
    const shown = (settings: Settings, but: string) =>
      sliders
        .filter((one) => one !== but)
        .map((one) => {
          const value = (settings as Values)[one] as number;
          return [
            one,
            rangeOf(simulation, one, settings, DEFAULTS),
            writtenParameter(simulation, one, value, settings, "de"),
          ];
        });
    let same = 0;
    for (const changed of all) {
      const { max } = entryOf(simulation, changed);
      const value =
        simulation === "mosfet" && changed === "type"
          ? "pfet"
          : (OTHERS[changed] ?? max);
      const settings = { ...initial, [changed]: value } as Settings;
      if (!hasSameScales(initial, settings)) continue;
      same++;
      expect(JSON.stringify(shown(settings, changed)), changed).toBe(
        JSON.stringify(shown(initial, changed)),
      );
    }
    expect(same).toBeGreaterThan(3);
  },
);
