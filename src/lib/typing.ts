import { clean } from "~/lib/numbers";

const POWERS_OF_PREFIXES: Readonly<Record<string, number>> = {
  ...{ a: -18, f: -15, p: -12, n: -9, µ: -6, m: -3 },
  ...{ k: 3, M: 6, G: 9, T: 12, P: 15 },
};

const DIGITS = "⁰¹²³⁴⁵⁶⁷⁸⁹";

const SIMPLE_UNIT = /^([afpnµmkMGTP])?(m|s|V|eV|A|F|S|Ω|Hz|W|J|K)$/;

/** Without spaces, all minus signs, raised digits and powers in one form */
const normalised = (text: string) =>
  text
    .replace(/\s/g, "")
    .replace(/[−–]/g, "-")
    .replace(/[uμ]/g, "µ")
    .replace(/\*\*/g, "^")
    .replace(/[⁻⁰¹²³⁴-⁹]+/g, (raised) => {
      const plain = [...raised].map((sign) =>
        sign === "⁻" ? "-" : DIGITS.indexOf(sign),
      );
      return `^${plain.join("")}`;
    })
    .replace(/\^[({]([^(){}]*)[)}]/g, "^$1");

const NUMBER =
  /^([+-]?)(?:(\d+[.,]?\d*|[.,]\d+)(?:[eE]([+-]?\d+)|[·*×x]10\^([+-]?\d+))?|10\^([+-]?\d+))([afpnµmkMGTP])?$/;

/**
 * The number that is typed in a field with this unit, and the unit that then stands beside it: a
 * prefix takes the place of the one the unit has, "500n" in µm is 0.5.
 */
export function readNumber(
  text: string,
  unit: string,
): { value: number; unitBeside: string } | null {
  const found = NUMBER.exec(normalised(text));
  if (!found) return null;
  const [, sign, factor = "1", e, times, power, prefix] = found;
  const [, prefixOfUnit, withoutPrefix] = SIMPLE_UNIT.exec(unit) ?? [];
  const replaces = prefix && prefixOfUnit;

  let exponent = Number(e ?? times ?? power ?? 0);
  if (prefix) exponent += POWERS_OF_PREFIXES[prefix];
  if (replaces) exponent -= POWERS_OF_PREFIXES[prefixOfUnit];
  const value = Number(`${sign}${factor.replace(",", ".")}e${exponent}`) + 0;
  return Number.isFinite(value)
    ? { value, unitBeside: replaces ? withoutPrefix : unit }
    : null;
}

/** What is typed in units of `factor`, in the units of the model; `null` if it is unreadable */
export function readValue(
  text: string,
  { unit, factor }: { unit: string; factor: number },
): number | null {
  const typed = readNumber(text, unit);
  return typed && clean(typed.value * factor);
}
