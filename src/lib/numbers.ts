import { clamp } from "~/lib/clamp";
import type { Language } from "~/lib/language";
import { factorOf, QUANTITIES, type Quantity } from "~/lib/quantities";

/** How a number is written; the same in both languages */
interface Look {
  comma: string;
  thousands: string;
  minus: string;
  power(factor: string, exponent: number): string;
  /** Up to here whole numbers are written out, all others up to 10⁵ */
  largestWhole: number;
  notFinite: Readonly<Record<string, string>>;
}

const RAISED = "⁰¹²³⁴⁵⁶⁷⁸⁹";
const raised = (exponent: number) =>
  [...String(exponent)]
    .map((sign) => (sign === "-" ? "⁻" : RAISED[Number(sign)]))
    .join("");

/** Each raised number of a text in another form, given as "-3" */
export const withPowers = (text: string, form: (power: string) => string) =>
  text.replace(/[⁻⁰¹²³⁴-⁹]+/g, (raised) => {
    const signs = [...raised].map((sign) =>
      sign === "⁻" ? "-" : RAISED.indexOf(sign),
    );
    return form(signs.join(""));
  });

/** At an axis with powers of ten: "10⁻³", "10⁰", "10¹" */
export const powerOfTen = (exponent: number) => `10${raised(exponent)}`;

const SHOWN: Look = {
  comma: ",",
  thousands: "\u202f",
  minus: "−",
  power: (factor, exponent) =>
    `${factor === "1" ? "" : `${factor}·`}${powerOfTen(exponent)}`,
  largestWhole: 1e7,
  notFinite: { NaN: "–", Infinity: "∞", "-Infinity": "−∞" },
};

const TYPED: Look = {
  comma: ",",
  thousands: "",
  minus: "-",
  power: (factor, exponent) => `${factor}e${exponent}`,
  largestWhole: 1e5,
  notFinite: { NaN: "", Infinity: "", "-Infinity": "" },
};

const LATEX: Look = {
  comma: "{,}",
  thousands: "\\,",
  minus: "-",
  power: (factor, exponent) => `${factor} \\cdot 10^{${exponent}}`,
  largestWhole: 1e5,
  notFinite: {
    NaN: "\\text{–}",
    Infinity: "\\infty",
    "-Infinity": "-\\infty",
  },
};

const withoutZeros = (decimal: string) =>
  decimal.includes(".") ? decimal.replace(/\.?0+$/, "") : decimal;

function write(
  value: number,
  digits: number,
  look: Look,
  keepsZeros = false,
): string {
  if (!Number.isFinite(value)) return look.notFinite[String(value)];
  if (value === 0) return "0";
  const localised = (decimal: string) => {
    const [whole, decimals] = decimal.split(".");
    const grouped = whole.replace(/\B(?=(\d{3})+$)/g, look.thousands);
    return decimals ? grouped + look.comma + decimals : grouped;
  };

  const size = Math.abs(value);
  const minus = value < 0 ? look.minus : "";
  const rounded = size.toExponential(digits - 1);
  const [factor, power] = rounded.split("e");
  const exponent = Number(power);
  const isWhole = Number.isInteger(size) && Number(rounded) === size;
  if (size < 1e-3 || size >= (isWhole ? look.largestWhole : 1e5))
    return minus + look.power(localised(withoutZeros(factor)), exponent);

  const decimal = Number(rounded).toFixed(Math.max(0, digits - 1 - exponent));
  const isPadded = keepsZeros && !(isWhole && size >= 1000);
  return minus + localised(isPadded ? decimal : withoutZeros(decimal));
}

/** As everywhere in the app: "0,500", "1 230", "4,5·10¹⁴" */
export const written = (value: number, digits = 3) =>
  write(value, digits, SHOWN, true);

/** The same without zeros at the end: "0,5" */
export const trimmed = (value: number, digits = 3) =>
  write(value, digits, SHOWN);

/** In a field, to be typed over: "1234,5", "4,5e14" */
export const toTypeOver = (value: number, digits = 4) =>
  write(value, digits, TYPED);

export const inLatex = (value: number, digits = 3) =>
  write(value, digits, LATEX);

/** Without the rounding that a product leaves, so 50 · 10⁻⁷ is 5·10⁻⁶ again */
export const clean = (value: number) => Number(value.toPrecision(15));

/** The value in the largest unit in which it is not below 1, else in the smallest one */
export function inUnit(
  value: number,
  quantity: Quantity,
): { number: number; unit: string } {
  const { units } = QUANTITIES[quantity];
  const reaches = (unit: string) => Math.abs(value) >= 0.9995 * factorOf(unit);
  const unit =
    (value === 0
      ? units.find((unit) => factorOf(unit) === 1)
      : units.findLast(reaches)) ?? units[0];
  return { number: clean(value / factorOf(unit)), unit };
}

export const joined = (number: string, unit: string) =>
  unit ? `${number} ${unit}` : number;

/** "450 mV"; `write` says how the number itself is written */
export function withUnit(
  value: number,
  quantity: Quantity,
  digits = 3,
  write: (value: number, digits: number) => string = written,
): string {
  if (!Number.isFinite(value)) return write(value, digits);
  const { number, unit } = inUnit(value, quantity);
  return joined(write(number, digits), unit);
}

const LATEX_OF: Readonly<Record<string, string>> = {
  "·": "\\cdot ",
  µ: "\\mu ",
  Ω: "\\Omega ",
  "%": "\\%",
};

const unitInLatex = (unit: string) =>
  withPowers(unit, (power) => `^{${power}}`).replace(
    /[·µΩ%]/g,
    (sign) => LATEX_OF[sign],
  );

export const joinedInLatex = (number: string, unit: string) =>
  unit ? `${number}\\,\\mathrm{${unitInLatex(unit)}}` : number;

export function withUnitInLatex(
  value: number,
  quantity: Quantity,
  digits = 3,
): string {
  if (!Number.isFinite(value)) return inLatex(value);
  const { number, unit } = inUnit(value, quantity);
  return joinedInLatex(inLatex(number, digits), unit);
}

/** "12 %", below 5 % "42 von 10 000" */
export function writtenShare(share: number, language: Language): string {
  if (share === 0) return "0";
  if (share >= 0.05) return `${Math.round(clean(share * 100))} %`;
  const [twoDigits, exponent] = share.toExponential(1).split("e");
  const of = { de: "von", en: "in" }[language];
  return `${Number(twoDigits) * 10} ${of} ${trimmed(10 ** (1 - Number(exponent)))}`;
}

const PREFIXES = ["", "k", "M", "G", "T"];

/** Without a space: "2,5k" */
export function writtenTempo(value: number): string {
  const rounded = Number(value.toPrecision(3));
  const thousands = Math.floor(Math.log10(rounded) / 3 + 1e-9);
  const prefix = clamp(thousands, 0, PREFIXES.length - 1);
  return trimmed(rounded / 1000 ** prefix) + PREFIXES[prefix];
}

const UNITS_AT_READ_HEAD: readonly [RegExp, string][] = [
  [/^[np]$/, "cm⁻³"],
  [/^W/, "eV"],
  [/^ϱ/, "A·s/cm³"],
  [/^ψ/, "V"],
  [/^j/, "A/cm²"],
];

/** The value beside its name where one reads it off: "1,04 eV" for "W_L − W_F" */
export function readOff(name: string, value: number): string {
  if (name === "E") return withUnit(value, "E");
  const unit = UNITS_AT_READ_HEAD.find(([names]) => names.test(name))?.[1];
  return joined(written(value), unit ?? "");
}
