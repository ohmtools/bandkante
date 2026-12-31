import type { Both } from "~/lib/language";
import { trimmed } from "~/lib/numbers";
import type { Material } from "~/lib/settings";
import { readValue } from "~/lib/typing";

import data from "./data/constants.json";

export type Constant = keyof typeof data.constants;
export type ConstantGroup = keyof typeof data.groups;
export type ConstantKind = keyof typeof data.kinds;

/** Every constant by its key, in the units of the model */
export type Constants = Readonly<Record<Constant, number>>;

/** Only what differs from the defaults */
export type ChangedConstants = Readonly<Partial<Record<Constant, number>>>;

export interface ConstantEntry extends Both {
  /** Key without the material */
  base?: string;
  material?: Material;
  group: ConstantGroup;
  kind: ConstantKind;
  tex: string;
  /** Shown value = value / scale, in this unit */
  unit: string;
  scale: number;
  value: number;
  min: number;
  max: number;
  /** Outside of it the equations no longer hold. */
  trust: readonly [from: number, to: number];
  /** Page of the lecture notes, "literature" or "model" */
  source: string;
}

/** In the order of the settings */
export const CONSTANTS = data.constants as unknown as Readonly<
  Record<Constant, ConstantEntry>
>;
export const CONSTANT_GROUPS: Readonly<Record<ConstantGroup, Both>> =
  data.groups;
/** Why a constant of a kind is to stay in its trust range */
export const CONSTANT_KINDS: Readonly<Record<ConstantKind, Both>> = data.kinds;

const KEYS = Object.keys(CONSTANTS) as Constant[];

export const constantsOf = (group: ConstantGroup) =>
  KEYS.filter((key) => CONSTANTS[key].group === group);

export const DEFAULTS = Object.fromEntries(
  KEYS.map((key) => [key, CONSTANTS[key].value]),
) as Constants;

export const constantsWith = (changed: ChangedConstants): Constants => ({
  ...DEFAULTS,
  ...changed,
});

/** Nobody slides them, so no rounding is to be allowed for: q is smaller than any. */
export const hasSameConstants = (
  one: ChangedConstants,
  other: ChangedConstants,
) => KEYS.every((key) => one[key] === other[key]);

const isWithin = (value: number, from: number, to: number, tolerance = 0) =>
  value >= from - Math.abs(from) * tolerance &&
  value <= to + Math.abs(to) * tolerance;

/** What of this, from a link or the storage, are changed constants with a value that is possible */
export function changedOnly(anything: unknown): ChangedConstants {
  if (typeof anything !== "object" || anything === null) return {};
  const values = anything as Readonly<Record<string, unknown>>;
  const isChange = (key: Constant) => {
    const value = values[key];
    const { min, max } = CONSTANTS[key];
    return (
      typeof value === "number" &&
      value !== DEFAULTS[key] &&
      isWithin(value, min, max)
    );
  };
  return Object.fromEntries(
    KEYS.filter((key) => Object.hasOwn(values, key) && isChange(key)).map(
      (key) => [key, values[key]],
    ),
  );
}

/** Without its unit, as its field and its limits show it */
export const shownConstant = (key: Constant, value: number) =>
  trimmed(value / CONSTANTS[key].scale, 6);

/** What is typed for a constant, or the key of the message why it is not taken */
export function readConstant(
  key: Constant,
  text: string,
): { value: number } | { error: "notANumber" | "limitError" } {
  const { unit, scale, min, max } = CONSTANTS[key];
  const value = readValue(text, { unit, factor: scale });
  if (value === null) return { error: "notANumber" };
  return isWithin(value, min, max) ? { value } : { error: "limitError" };
}

export type ConstantWarning = "trust" | "order" | "mobility";

/** What speaks against the value a constant was changed to */
export function warningOf(
  key: Constant,
  constants: Constants,
): ConstantWarning | undefined {
  const value = constants[key];
  if (value === DEFAULTS[key]) return undefined;
  // The border typed as it is shown, with six digits, is inside.
  if (!isWithin(value, ...CONSTANTS[key].trust, 1e-5)) return "trust";
  const isOutOfOrder = (data.ordered as [Constant, Constant][]).some(
    (pair) => pair.includes(key) && constants[pair[0]] >= constants[pair[1]],
  );
  if (isOutOfOrder) return "order";
  if (!key.startsWith("mu")) return undefined;
  const least = key.replace("muMax", "muMin") as Constant;
  const most = key.replace("muMin", "muMax") as Constant;
  return least !== most && constants[least] >= constants[most]
    ? "mobility"
    : undefined;
}
