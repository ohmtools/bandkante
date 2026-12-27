import type { Both } from "~/lib/language";
import type { SettingsOf, Simulation } from "~/lib/settings";

import data from "./data/parameters.json";

export type ParameterOf<S extends Simulation> = {
  [One in S]: keyof SettingsOf[One] & string;
}[S];
export type Parameter = ParameterOf<Simulation>;

/** The settings of any simulation; what only others have is undefined. */
export type Settings = {
  [S in Simulation]: Readonly<SettingsOf[S]> & {
    readonly [P in Exclude<Parameter, keyof SettingsOf[S]>]?: undefined;
  };
}[Simulation];
/** The same, to go through by name */
export type Values = Readonly<
  Record<string, number | string | boolean | undefined>
>;

type ValueOf<P extends Parameter> = {
  [S in Simulation]: P extends keyof SettingsOf[S] ? SettingsOf[S][P] : never;
}[Simulation];

/** Some parameters of the simulation in question */
export type Patch = { readonly [P in Parameter]?: ValueOf<P> };

export interface ParameterEntry {
  /** Name at its control */
  control: Both;
  tex?: string;
  /** For pFET */
  texMirrored?: string;
  /** Unit of the settings, of links and storage */
  modelUnit?: string;
  scale: "linear" | "log" | "logWithNone" | "power" | "choice";
  /** Metal has a text for `false` and `true` instead. */
  choices?: readonly string[] | Readonly<Record<string, string>>;
  /** Of the two arms of a voltage's scale: a·t^ka above 0, −b·|t|^kb below */
  power?: { a: number | "Umax"; ka: number; b: number; kb: number };
  min?: number;
  max?: number | "Umax";
  step?: number;
  /** Shown value = value / factor */
  field?: { unit: string; factor: number };
  marks?: readonly (Both & { key: string })[];
}

type Register = {
  [S in Simulation]: Readonly<Record<ParameterOf<S>, ParameterEntry>>;
};

/** In the order of the link */
export const PARAMETERS = data as unknown as Register;

export const SIMULATIONS = Object.keys(data) as readonly Simulation[];

/** The entry of a parameter that the simulation has */
export const entryOf = (simulation: Simulation, parameter: string) =>
  (PARAMETERS[simulation] as Readonly<Record<string, ParameterEntry>>)[
    parameter
  ];

export const parametersOf = <S extends Simulation>(simulation: S) =>
  Object.keys(PARAMETERS[simulation]) as ParameterOf<S>[];

/** What each simulation starts with */
export const INITIAL = Object.fromEntries(
  Object.entries(data).map(([simulation, parameters]) => [
    simulation,
    Object.fromEntries(
      Object.entries(parameters).map(([name, entry]) => [
        name,
        name === "metal" ? entry.default === "1" : entry.default,
      ]),
    ),
  ]),
) as unknown as { readonly [S in Simulation]: Readonly<SettingsOf[S]> };

/** What a preset or a step of the guide sets: what it does not name returns to its start. */
export const settingsWith = <S extends Simulation>(simulation: S, set: Patch) =>
  ({ ...INITIAL[simulation], ...set }) as Readonly<SettingsOf[S]>;

/** Steps of a slider leave a rounding. */
export const isSameValue = (one: unknown, other: unknown) =>
  one === other ||
  (typeof one === "number" &&
    typeof other === "number" &&
    Math.abs(one - other) <=
      Math.max(1e-14, 1e-9 * Math.max(Math.abs(one), Math.abs(other))));

export const hasSameValues = (one: object, other: object) =>
  Object.keys({ ...one, ...other }).every((name) =>
    isSameValue(
      (one as Record<string, unknown>)[name],
      (other as Record<string, unknown>)[name],
    ),
  );
