import { clamp } from "~/lib/clamp";
import type { Constants } from "~/lib/constants";
import type { Language } from "~/lib/language";
import { isMirrored, mirrorOf } from "~/lib/mirror";
import { written } from "~/lib/numbers";
import {
  entryOf,
  type Parameter,
  type Settings,
  type Values,
} from "~/lib/parameters";
import { QUANTITIES, type Quantity } from "~/lib/quantities";
import { type Scale, scaleFrom, scaleOf, writtenParameter } from "~/lib/scales";
import type { Simulation } from "~/lib/settings";

/** A parameter of the simulation, or the voltage that U_BE and U_CE leave at the collector */
export type AxisName = Parameter | "UBC";
export type Pair = readonly [x: AxisName, y: AxisName];

/** In the order of the menu, the first is the default. */
export const PAIRS: Readonly<Record<Simulation, readonly Pair[]>> = {
  crystal: [
    ["T", "ND"],
    ["T", "NA"],
    ["ND", "NA"],
    ["U", "length"],
    ["light", "hnu"],
    ["light", "ND"],
    ["light", "NA"],
    ["light", "tau0"],
  ],
  junction: [
    ["U", "ND"],
    ["U", "NA"],
    ["U", "T"],
    ["U", "light"],
    ["U", "tau0"],
    ["ND", "NA"],
    ["T", "ND"],
    ["light", "hnu"],
  ],
  bipolar: [
    ["UBE", "UBC"],
    ["UBE", "UCE"],
    ["UCE", "NC"],
    ["UCE", "NB"],
    ["NB", "NC"],
  ],
  mosfet: [
    ["UGS", "UDS"],
    ["UGS", "UBS"],
    ["UGS", "NA"],
    ["UGS", "dox"],
    ["UGS", "NK"],
    ["UGS", "T"],
    ["NA", "NK"],
  ],
};

/** Those of the device as it is: a metal has no doping. */
export const pairsOf = (simulation: Simulation, settings: Settings) =>
  "metal" in settings && settings.metal
    ? PAIRS[simulation].filter((pair) => !pair.includes("NA"))
    : PAIRS[simulation];

/** One axis of a map: shares from 0, left or below, to 1 */
export interface Axis {
  /** Below `none` there is no doping or no light. */
  scale: Pick<Scale, "min" | "none" | "valueAt" | "shareOf">;
  read(settings: Settings): number;
  /** The settings with this value, all others as they were */
  set<T extends Settings>(settings: T, value: number): T;
  /** With its real sign: "−4,35 V" */
  written(value: number, language: Language): string;
  /** "U_BE" */
  symbol: string;
  /** "Basis-Emitter-Spannung U_BE" */
  name(language: Language): string;
  unit: string;
}
export type Axes = readonly [x: Axis, y: Axis];

const LEAST_LIGHT = 0.01;
const NO_LIGHT = 1 / 16;
/** On the slider no light is a single place: here it needs some width. */
const LIGHT: Axis["scale"] = {
  min: LEAST_LIGHT,
  none: NO_LIGHT,
  valueAt: (share) =>
    share < NO_LIGHT - 1e-9
      ? 0
      : LEAST_LIGHT + (1 - LEAST_LIGHT) * ((share - NO_LIGHT) / (1 - NO_LIGHT)),
  shareOf: (light) =>
    light <= 0
      ? 0
      : NO_LIGHT +
        (1 - NO_LIGHT) * Math.max(0, (light - LEAST_LIGHT) / (1 - LEAST_LIGHT)),
};

const COLLECTOR = scaleFrom({
  scale: "power",
  power: { a: 0.9, ka: 1, b: 10, kb: 2 },
  min: -10,
  max: 0.9,
});

/** Of two equal voltages a rounding would be left. */
const difference = (a: number, b: number) =>
  Math.abs(a - b) < 1e-9 ? 0 : a - b;

const collectorOf = (settings: Settings) => {
  const { UBE, UCE } = settings as Values;
  return difference(UBE as number, UCE as number);
};

const collectorAxis = (settings: Settings): Axis => ({
  scale: COLLECTOR,
  read: collectorOf,
  set: (settings, value) => ({
    ...settings,
    UCE: difference((settings as Values).UBE as number, value),
  }),
  written: (value) => `${written(isMirrored(settings) ? -value + 0 : value)} V`,
  symbol: "U_BC",
  name: (language) => `${QUANTITIES.U[language]} U_BC`,
  unit: "V",
});

/** Beside U_BC that one is kept, so U_CE follows. */
const withEmitter = <T extends Settings>(settings: T, UBE: number): T => ({
  ...settings,
  UBE,
  UCE: difference(UBE, collectorOf(settings)),
});

/** `other`: the axis beside it. Scale, signs and names follow the settings. */
export function axisOf(
  simulation: Simulation,
  name: AxisName,
  other: AxisName,
  settings: Settings,
  constants: Constants,
): Axis {
  if (name === "UBC") return collectorAxis(settings);
  const isSubstrate = simulation === "mosfet" && name === "NA";
  const computed = isSubstrate ? "NSub" : (name as Quantity);
  const quantity = QUANTITIES[mirrorOf(computed, settings)];
  return {
    scale:
      name === "light" ? LIGHT : scaleOf(simulation, name, settings, constants),
    read: (settings) => (settings as Values)[name] as number,
    set: (settings, value) =>
      name === "UBE" && other === "UBC"
        ? withEmitter(settings, value)
        : { ...settings, [name]: value },
    written: (value, language) =>
      writtenParameter(simulation, name, value, settings, language),
    symbol: quantity.text,
    name: (language) => `${quantity[language]} ${quantity.text}`,
    unit: entryOf(simulation, name).field!.unit,
  };
}

export const axesOf = (
  simulation: Simulation,
  [x, y]: Pair,
  settings: Settings,
  constants: Constants,
): Axes => [
  axisOf(simulation, x, y, settings, constants),
  axisOf(simulation, y, x, settings, constants),
];

/** The settings at a place of the map */
export const settingsAt = <T extends Settings>(
  [x, y]: Axes,
  settings: T,
  [across, up]: readonly [across: number, up: number],
): T => y.set(x.set(settings, x.scale.valueAt(across)), y.scale.valueAt(up));

const STEP = 1 / 50;

/** One arrow key along an axis; between none and the smallest value there is no other stop. */
export function stepped<T extends Settings>(
  { scale, read, set }: Axis,
  settings: T,
  direction: 1 | -1,
): T {
  const share = scale.shareOf(read(settings));
  const next = clamp(share + direction * STEP);
  // At the end of the axis, or beyond it, there is no further stop.
  if (direction * (next - share) <= 0) return settings;
  if (next >= scale.none) return set(settings, scale.valueAt(next));
  const isLeast = share <= scale.none + 1e-9;
  return set(settings, direction < 0 && isLeast ? 0 : scale.min);
}
