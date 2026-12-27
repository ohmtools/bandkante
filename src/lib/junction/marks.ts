import type { Mark } from "~/lib/device";
import { remembered } from "~/lib/remembered";
import { scaleOf } from "~/lib/scales";

import { atVoltage, borderBetween } from "./solve";
import type { JunctionCase, JunctionState } from "./state";
import { operateAt } from "./steady";

const BROKEN: readonly (JunctionCase | undefined)[] = [
  "zener",
  "avalanche",
  "thermal",
];

/**
 * Voltage where the breakdown begins, if the slider gets there. U_BR belongs to the temperature of
 * the junction and that to the voltage; where the heating finds no end first, that is the breakdown.
 */
export function breakdownVoltage(state: JunctionState): number | undefined {
  const { settings, constants } = state;
  const { min } = scaleOf("junction", "U", settings, constants);
  const isBroken = (U: number) => {
    const { junction, isRunaway } = operateAt({ ...settings, U }, constants);
    return isRunaway || U <= -junction.breakdown.UBR;
  };
  if (!isBroken(min)) return undefined;
  const U = borderBetween(0, min, isBroken);
  // A tunnel diode conducts from 0 V on: nothing begins there.
  const isBefore = BROKEN.includes(atVoltage(state, 0.99 * U)?.case);
  return isBefore || !atVoltage(state, U) ? undefined : U;
}

const PLACES = 60;

/** Of the voltage: they are the same wherever it stands. */
export const marks = remembered(({ settings, constants }: JunctionState) => {
  const { material, metal, NA, ND, Wp, Wn, T, tau0 } = settings;
  const { light, hnu, lamp } = settings;
  return [
    ...[material, metal, NA, ND, Wp, Wn, T, tau0],
    ...[light, hnu, lamp, constants],
  ];
}, marksOf);

function marksOf(state: JunctionState): readonly Mark<"junction">[] {
  const { settings, constants } = state;
  const { max } = scaleOf("junction", "U", settings, constants);
  const found = new Map<string, number>();
  const breakdown = breakdownVoltage(state);
  if (breakdown !== undefined) found.set("breakdown", breakdown);

  let isAfterAnother = false;
  for (let k = 1; k <= PLACES && !settings.metal; k++) {
    const U = (k * max) / PLACES;
    const there = atVoltage(state, U);
    const here = there?.case;
    if (here === "strong") {
      found.set("strong", U);
      break;
    }
    // The light moves the characteristic down (p. 179): it is steeper until the current exceeds the photocurrent.
    const isAsSteep = there && there.values.j! > Math.abs(there.values.jph!);
    if (here === "ideal" && isAsSteep && isAfterAnother && !found.has("ideal"))
      found.set("ideal", U);
    if (here !== "ideal" && here !== "equilibrium") isAfterAnother = true;
  }
  return Array.from(found, ([name, value]) => ({
    parameter: "U",
    name,
    value,
  }));
}
