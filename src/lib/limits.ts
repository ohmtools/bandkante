import { between } from "~/lib/between";
import { clamp } from "~/lib/clamp";
import type { Constants } from "~/lib/constants";
import type { Limit } from "~/lib/device";
import { DEVICES, solved } from "~/lib/devices";
import {
  entryOf,
  INITIAL,
  isSameValue,
  type Parameter,
  parametersOf,
  type Settings,
  type Values,
} from "~/lib/parameters";
import { rangeOf, shareOf, valueAt } from "~/lib/scales";
import type { SettingsOf, Simulation } from "~/lib/settings";

/** What forbids this setting; the one to name, if there are several */
export const limitOf = <S extends Simulation>(
  simulation: S,
  settings: SettingsOf[S],
  constants: Constants,
): Limit | undefined =>
  DEVICES[simulation].limits(solved(simulation, settings, constants))[0];

/** The last allowed share of a way whose beginning is allowed and whose end is not, and the one after it */
function lastAllowed(isAllowed: (k: number) => boolean) {
  let [last, next] = [0, 1];
  for (let i = 0; i < 18; i++) {
    const middle = (last + next) / 2;
    if (isAllowed(middle)) last = middle;
    else next = middle;
  }
  return { last, next };
}

/** The same object if that changes nothing */
function withVoltages<T extends Settings>(
  simulation: Simulation,
  settings: T,
  change: (voltage: number, name: Parameter) => number,
): T {
  const values: Values = settings;
  const changed = parametersOf(simulation)
    .filter((name) => entryOf(simulation, name).modelUnit === "V")
    .map((name) => [name, change(values[name] as number, name)] as const)
    .filter(([name, voltage]) => voltage !== values[name]);
  return changed.length
    ? { ...settings, ...Object.fromEntries(changed) }
    : settings;
}

const onTheirSliders = <T extends Settings>(
  simulation: Simulation,
  settings: T,
  constants: Constants,
) =>
  withVoltages(simulation, settings, (voltage, name) => {
    const { min, max } = rangeOf(simulation, name, settings, constants);
    return clamp(voltage, min, max);
  });

/** All voltages together towards 0 V until nothing forbids them; `undefined` where not even 0 V is allowed */
function towardsZero<T extends Settings>(
  simulation: Simulation,
  settings: T,
  constants: Constants,
): T | undefined {
  const at = (k: number) =>
    withVoltages(simulation, settings, (voltage, name) => {
      const share = shareOf(simulation, name, voltage, settings, constants);
      const nearer = 0.5 + (share - 0.5) * k;
      return valueAt(simulation, name, nearer, settings, constants);
    });
  const isAllowed = (k: number) => !limitOf(simulation, at(k), constants);
  return isAllowed(0) ? at(lastAllowed(isAllowed).last) : undefined;
}

/** What holds of a setting from a link, from the storage or from before a change of the constants */
export function allowed<T extends Settings>(
  simulation: Simulation,
  wished: T,
  constants: Constants,
): T {
  const settings = onTheirSliders(simulation, wished, constants);
  if (!limitOf(simulation, settings, constants)) return settings;
  const initial = INITIAL[simulation];
  return (
    towardsZero(simulation, settings, constants) ??
    (limitOf(simulation, initial, constants) ? wished : (initial as T))
  );
}

/** The way of a control. On a map over U_BE and U_BC the latter is held, so U_CE follows. */
function wayBetween<T extends Settings>(
  simulation: Simulation,
  from: T,
  to: T,
  constants: Constants,
): (k: number) => T {
  const straight = (k: number) => between(simulation, from, to, k, constants);
  const UBC = ({ UBE, UCE }: Values) => Number(UBE) - Number(UCE);
  const isHeld =
    simulation === "bipolar" &&
    (from as Values).UBE !== (to as Values).UBE &&
    isSameValue(UBC(from), UBC(to));
  if (!isHeld) return straight;
  return (k) => {
    const at = straight(k);
    return { ...at, UCE: Number((at as Values).UBE) - UBC(to) };
  };
}

const hasOtherChoice = (from: Values, to: Values) =>
  Object.keys(to).some(
    (name) => typeof to[name] !== "number" && to[name] !== from[name],
  );

/** A control wants `wanted`: what it gets, as far as the limits allow, and what stopped it */
export function changeByHand<T extends Settings>(
  simulation: Simulation,
  shown: T,
  wanted: T,
  constants: Constants,
): { settings: T; limit?: Limit | undefined } {
  const limitAt = (settings: T) => limitOf(simulation, settings, constants);

  if (hasOtherChoice(shown, wanted)) {
    const settings = onTheirSliders(simulation, wanted, constants);
    const limit = limitAt(settings);
    if (!limit || limitAt(shown)) return { settings };
    const nearer = towardsZero(simulation, settings, constants);
    return { settings: nearer ?? shown, limit };
  }

  const limit = limitAt(wanted);
  // Only constants forbid what is shown, and then everything: nothing would move any more.
  if (!limit || limitAt(shown)) return { settings: wanted };
  const at = wayBetween(simulation, shown, wanted, constants);
  const { last, next } = lastAllowed((k) => !limitAt(at(k)));
  const [settings, beyond]: [T, Values] = [at(last), at(next)];
  const atZero = withVoltages(simulation, settings, (voltage, name) =>
    voltage * (beyond[name] as number) <= 0 ? 0 : voltage,
  );
  return { settings: limitAt(atZero) ? settings : atZero, limit };
}
