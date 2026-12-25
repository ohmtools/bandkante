import type { Constants } from "~/lib/constants";
import {
  entryOf,
  INITIAL,
  type Parameter,
  type ParameterEntry,
  parametersOf,
  type Settings,
} from "~/lib/parameters";
import { rangeOf } from "~/lib/scales";
import type { SettingsOf, Simulation } from "~/lib/settings";

export const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

const isChoice = ({ choices }: ParameterEntry, value: unknown) =>
  Array.isArray(choices) ? choices.includes(value) : typeof value === "boolean";

function isOnSlider(
  value: unknown,
  { min, max }: { min: number; max: number },
) {
  if (typeof value !== "number") return false;
  const room = 1e-9 * Math.max(Math.abs(min), Math.abs(max));
  return value >= min - room && value <= max + room;
}

/** Settings from outside. What is missing, unknown or out of its range is the initial value. */
export function checked<S extends Simulation>(
  simulation: S,
  found: unknown,
  constants: Constants,
): SettingsOf[S] {
  const settings: Record<string, unknown> = { ...INITIAL[simulation] };
  if (isRecord(found))
    // The material is the first: the range of the voltage depends on it.
    for (const name of parametersOf(simulation) as Parameter[]) {
      const value = Object.hasOwn(found, name) ? found[name] : undefined;
      const entry = entryOf(simulation, name);
      const isAllowed =
        entry.scale === "choice"
          ? isChoice(entry, value)
          : (value === 0 && entry.scale === "logWithNone") ||
            isOnSlider(
              value,
              rangeOf(
                simulation,
                name,
                settings as unknown as Settings,
                constants,
              ),
            );
      if (isAllowed) settings[name] = value;
    }
  return settings as unknown as SettingsOf[S];
}
