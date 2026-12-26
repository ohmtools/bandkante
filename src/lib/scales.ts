import { clamp } from "~/lib/clamp";
import type { Constants } from "~/lib/constants";
import type { Language } from "~/lib/language";
import { isMirrored } from "~/lib/mirror";
import { clean, trimmed, withUnit, written } from "~/lib/numbers";
import {
  entryOf,
  type Parameter,
  type ParameterEntry,
  type Settings,
} from "~/lib/parameters";
import type { Quantity } from "~/lib/quantities";
import type { Semiconductor, Simulation } from "~/lib/settings";
import { readValue } from "~/lib/typing";

/** A slider: places on it from 0 to 1, values in the units of the model */
export interface Scale {
  min: number;
  max: number;
  /** One step of a key, as a share */
  step: number;
  /** Where the values begin, if below it there is "none" */
  none: number;
  valueAt(share: number): number;
  /** Beyond the track: its end */
  shareOf(value: number): number;
}

const NONE = 0.04;
/** Steps reach the middle and the ends only up to rounding. */
const HAIR = 1e-9;

/** Without the rounding of the way there: 0.01 V, not 0.010000000000000009 V */
const settled = (value: number) => Number(value.toPrecision(12));

type Track = Pick<ParameterEntry, "scale" | "power" | "step"> & {
  min: number;
  max: number;
};

/** The two directions between share and value, both only for what lies on the track */
function directions({ scale, power, min, max }: Track) {
  switch (scale) {
    case "log":
    case "logWithNone": {
      const none = scale === "log" ? 0 : NONE;
      const range = Math.log(max / min);
      return {
        valueAt: (share: number) =>
          share < none - HAIR
            ? 0
            : min * Math.exp((range * (share - none)) / (1 - none)),
        shareOf: (value: number) =>
          value <= 0 && none
            ? 0
            : none +
              ((1 - none) * Math.log(clamp(value, min, max) / min)) / range,
      };
    }
    case "power": {
      const { ka, kb } = power!;
      return {
        valueAt: (share: number) => {
          const t = 2 * share - 1;
          if (Math.abs(t) < HAIR) return 0;
          return t > 0 ? max * t ** ka : min * (-t) ** kb;
        },
        shareOf: (value: number) =>
          value >= 0
            ? (1 + (value / max) ** (1 / ka)) / 2
            : (1 - (value / min) ** (1 / kb)) / 2,
      };
    }
    default:
      return {
        valueAt: (share: number) => min + (max - min) * share,
        shareOf: (value: number) => (value - min) / (max - min),
      };
  }
}

export function scaleFrom(track: Track): Scale {
  const { min, max, step = 0.01, scale } = track;
  const none = scale === "logWithNone" ? NONE : 0;
  const { valueAt, shareOf } = directions(track);
  return {
    min,
    max,
    step,
    none,
    valueAt: (share) => {
      if (share >= 1 - HAIR) return max;
      return share < HAIR ? (none ? 0 : min) : settled(valueAt(share));
    },
    shareOf: (value) => clamp(shareOf(clamp(value, none ? 0 : min, max))),
  };
}

/** Forward up to where a junction with this band gap lets very much current through */
function highestVoltage(settings: Settings, constants: Constants) {
  const material = "material" in settings ? settings.material : "Si";
  const Wg = constants[`Wg_${material as Semiconductor}`];
  return Wg <= 1.2 ? 1 : settled(1.05 * Wg);
}

export function scaleOf(
  simulation: Simulation,
  parameter: Parameter,
  settings: Settings,
  constants: Constants,
): Scale {
  const { min = 0, max = 1, ...entry } = entryOf(simulation, parameter);
  return scaleFrom({
    ...entry,
    min,
    max: max === "Umax" ? highestVoltage(settings, constants) : max,
  });
}

export const rangeOf = (
  ...slider: Parameters<typeof scaleOf>
): Pick<Scale, "min" | "max"> => scaleOf(...slider);

export const valueAt = (
  simulation: Simulation,
  parameter: Parameter,
  share: number,
  settings: Settings,
  constants: Constants,
) => scaleOf(simulation, parameter, settings, constants).valueAt(share);

export const shareOf = (
  simulation: Simulation,
  parameter: Parameter,
  value: number,
  settings: Settings,
  constants: Constants,
) => scaleOf(simulation, parameter, settings, constants).shareOf(value);

/** Direction and number of steps */
const STEPS: Readonly<Record<string, readonly [1 | -1, number]>> = {
  ArrowRight: [1, 1],
  ArrowUp: [1, 1],
  ArrowLeft: [-1, 1],
  ArrowDown: [-1, 1],
  PageUp: [1, 10],
  PageDown: [-1, 10],
};

/**
 * Where a key takes a slider, `undefined` for other keys. `last` is the last value that no key
 * set: a stop of its own among the steps, so there and back again ends where it began.
 */
export function afterKey(
  scale: Scale,
  key: string,
  value: number,
  last: number,
): number | undefined {
  if (key === "Home") return scale.valueAt(0);
  if (key === "End") return scale.valueAt(1);
  if (!Object.hasOwn(STEPS, key)) return undefined;
  const [direction, count] = STEPS[key];
  const NEAR = 1e-6;
  const isPast = (one: number, other: number) =>
    (one - other) * direction > NEAR;

  const stop = scale.shareOf(last) / scale.step;
  let at = scale.shareOf(value) / scale.step;
  for (let i = 0; i < count; i++) {
    const nearest = Math.round(at);
    const isOnStep = Math.abs(at - nearest) < NEAR;
    const next = isOnStep
      ? nearest + direction
      : direction > 0
        ? Math.ceil(at)
        : Math.floor(at);
    at = isPast(stop, at) && isPast(next, stop) ? stop : next;
  }
  if (at === stop) return last;
  const share = clamp(at * scale.step);
  const isBetweenNoneAndLeast = share > HAIR && share < scale.none - HAIR;
  if (isBetweenNoneAndLeast) return direction > 0 ? scale.min : 0;
  return scale.valueAt(share);
}

const isVoltage = (entry: ParameterEntry) => entry.modelUnit === "V";

/** A voltage as it is shown, or one that is shown as it is computed: pnp and pFET turn its sign. */
const real = (entry: ParameterEntry, value: number, settings: Settings) =>
  isVoltage(entry) && isMirrored(settings) ? -value + 0 : value;

/** What is typed for a parameter, or the key of the message why it is not taken */
export function readParameter(
  text: string,
  simulation: Simulation,
  parameter: Parameter,
  settings: Settings,
  constants: Constants,
): { value: number } | { error: "notANumber" | "outOfRange" } {
  const entry = entryOf(simulation, parameter);
  const { factor } = entry.field!;
  const typed = readValue(text, entry.field!);
  if (typed === null) return { error: "notANumber" };
  const value = real(entry, typed, settings);
  const { min, max, none } = scaleOf(
    simulation,
    parameter,
    settings,
    constants,
  );
  if (none && value === 0) return { value };
  // An end typed as the range names it, with three digits, or as the field shows it, with four, is that end.
  const ends = [3, 4].flatMap((digits) =>
    [min, max].map((end) =>
      clean(Number((end / factor).toPrecision(digits)) * factor),
    ),
  );
  const room = HAIR * Math.max(Math.abs(min), Math.abs(max));
  return value >= Math.min(min, ...ends) - room &&
    value <= Math.max(max, ...ends) + room
    ? { value: clamp(value, min, max) }
    : { error: "outOfRange" };
}

const NONE_TEXT = { de: "ohne", en: "none" };

/** "450 mV", "300 K", "30 %", "0,4 %", "ohne" */
export function writtenParameter(
  simulation: Simulation,
  parameter: Parameter,
  value: number,
  settings: Settings,
  language: Language,
): string {
  const entry = entryOf(simulation, parameter);
  if (parameter === "T") return `${trimmed(Math.round(value), 4)} K`;
  if (entry.field?.unit === "%" || !entry.field) {
    const percent = clean(value * 100);
    // A little is not none.
    return `${percent < 1 ? trimmed(percent, 1) : Math.round(percent)} %`;
  }
  if (entry.scale === "logWithNone" && value === 0) return NONE_TEXT[language];
  return withUnit(real(entry, value, settings), parameter as Quantity);
}

/** What stands below the track of a voltage: "−16 V", "0", "+1 V" */
export function writtenEnds(
  simulation: Simulation,
  parameter: Parameter,
  settings: Settings,
  constants: Constants,
): [from: string, middle: string, to: string] {
  const entry = entryOf(simulation, parameter);
  const { min, max } = scaleOf(simulation, parameter, settings, constants);
  const end = (value: number) => {
    const shown = real(entry, value, settings);
    return `${shown > 0 ? "+" : ""}${trimmed(shown)} V`;
  };
  return [end(min), "0", end(max)];
}

/** Key and values of the text about what a field takes: "Bereich −0,900 V bis 5,00 V" */
export function writtenRange(
  simulation: Simulation,
  parameter: Parameter,
  settings: Settings,
  constants: Constants,
): { key: "range" | "rangeWithNone"; min: string; max: string } {
  const entry = entryOf(simulation, parameter);
  const scale = scaleOf(simulation, parameter, settings, constants);
  const { unit, factor } = entry.field!;
  const [min, max] = [scale.min, scale.max]
    .map((value) => real(entry, value, settings))
    .sort((one, other) => one - other)
    .map((value) => `${written(clean(value / factor))} ${unit}`);
  return { key: scale.none ? "rangeWithNone" : "range", min, max };
}
