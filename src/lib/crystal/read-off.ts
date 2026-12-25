import type { Quantity } from "~/lib/quantities";

import { isLit } from "./solve";
import type { CrystalState } from "./state";

/** Closer together the two Fermi levels are one line, eV. */
const ONE_LEVEL = 1e-3;

function levelsPart({ values, excessMax }: CrystalState): boolean {
  const { n = 0, p = 0, UT = 0 } = values;
  const apart = Math.log1p(excessMax / n) + Math.log1p(excessMax / p);
  return excessMax > 0 && UT * apart > ONE_LEVEL;
}

/** Current of the electrons that diffuse, A/cm²: from the densities shown, at a contact from its one side */
export function diffusionCurrent(state: CrystalState, x: number): number {
  const { settings, constants, values, excess } = state;
  const step = settings.length / 240;
  const from = Math.max(0, x - step);
  const to = Math.min(settings.length, x + step);
  const slope = (excess(to) - excess(from)) / (to - from);
  return constants.q * (values.Dn ?? 0) * slope;
}

/** What one reads off at x in cm, by the names that `readOff` gives their units */
export function readAt(
  state: CrystalState,
  lens: "bands" | "densities",
  x: number,
): readonly (readonly [name: string, value: number])[] {
  const { n, p, E, WL, WFn } = state.profile([x]);
  const always = [
    ["n", n[0]] as const,
    ["p", p[0]] as const,
    ["E", E[0]] as const,
  ];
  if (state.case === "insulator") return always;
  if (lens === "densities")
    return isLit(state)
      ? [...always, ["j_n,diff", diffusionCurrent(state, x)]]
      : always;
  const name = levelsPart(state) ? "W_L − W_Fn" : "W_L − W_F";
  return [...always, [name, WL[0] - WFn[0]]];
}

/** The rows of the measurement. Under light the lens shows more than equilibrium, so there they say which they are. */
export const rowsOf = (state: CrystalState): readonly Quantity[] =>
  isLit(state) ? ["n0", "p0", "ni"] : ["n", "p", "ni"];
