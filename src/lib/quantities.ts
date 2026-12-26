import type { Both } from "~/lib/language";

import data from "./data/quantities.json";

export type Quantity = keyof typeof data.quantities;

export interface QuantityEntry extends Both {
  kind: "parameter" | "computed";
  tex: string;
  /** As plain text; `_` lowers what follows it */
  text: string;
  /** Rising, the first one with a factor of 1 has no prefix */
  units: readonly string[];
  /** What stands in its place for pnp and pFET */
  mirrored?: Quantity;
}

export const QUANTITIES = data.quantities as unknown as Readonly<
  Record<Quantity, QuantityEntry>
>;

/** The units of quantities in those of the model */
const FACTORS: Readonly<Record<string, number>> = data.factors;

export const factorOf = (unit: string) => FACTORS[unit] ?? 1;
