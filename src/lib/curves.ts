import type { Axis } from "~/lib/chart";
import type { Language } from "~/lib/language";
import { isMirrored, turned } from "~/lib/mirror";
import { withUnit } from "~/lib/numbers";
import type { Settings } from "~/lib/parameters";
import type { Quantity } from "~/lib/quantities";
import { say } from "~/lib/texts";

/** So many values, exactly from the first to the last */
export const evenly = (from: number, to: number, count: number) =>
  Array.from({ length: count }, (_, i) =>
    i === count - 1 ? to : from + ((to - from) * i) / (count - 1),
  );

/** Rising, each once, and among them exactly the one of the operating point */
export const withOwn = (own: number, values: readonly number[]) =>
  [
    ...new Set([...values.filter((one) => Math.abs(one - own) > 1e-6), own]),
  ].sort((a, b) => a - b);

/** The axes of pnp and pFET have the values of npn and nFET and are named −U_CE, −j_C. */
export const minus = (settings: Settings) => (isMirrored(settings) ? "−" : "");

export const voltageAxis = (
  settings: Settings,
  language: Language,
  symbol: string,
): Axis => ({
  title: `${say(language, "axis.voltage")} ${minus(settings)}${symbol} in V`,
});

/** "U_CE = −1,00 V", with the real sign */
export const read = (
  settings: Settings,
  symbol: string,
  quantity: Quantity,
  value: number,
) => `${symbol} = ${withUnit(turned(quantity, value, settings), quantity)}`;
