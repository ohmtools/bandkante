import type { Both } from "~/lib/language";
import {
  isSameValue,
  type Patch,
  type Settings,
  settingsWith,
  type Values,
} from "~/lib/parameters";
import type { Simulation } from "~/lib/settings";

import data from "./texts/presets.json";

export interface Preset {
  name: Both;
  line: Both;
  /** What differs from the initial state */
  set: Patch;
  /** Effect that the device then shows */
  case: string;
}

export const PRESETS = data as unknown as Readonly<
  Record<Simulation, Readonly<Record<string, Preset>>>
>;

/** The key of the preset that is set. The cut never counts, the lamp only with light. */
export function presetOf(simulation: Simulation, settings: Settings) {
  const values: Values = settings;
  const isLit = Number(values.light) > 0;
  return Object.keys(PRESETS[simulation]).find((key) => {
    const { set } = PRESETS[simulation][key];
    return Object.entries(settingsWith(simulation, set)).every(
      ([name, value]) =>
        name === "cut" ||
        (name === "lamp" && !isLit) ||
        isSameValue(value, values[name]),
    );
  });
}
