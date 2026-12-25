import data from "./data/constants.json";

export type Constant = keyof typeof data.constants;

/** Every constant by its key, in the units of the model */
export type Constants = Readonly<Record<Constant, number>>;

export const DEFAULTS = Object.fromEntries(
  Object.entries(data.constants).map(([key, { value }]) => [key, value]),
) as Constants;
