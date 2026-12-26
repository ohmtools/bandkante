import { readAt } from "~/lib/crystal";
import type { State } from "~/lib/device";
import type { Lens } from "~/lib/lenses";
import { placesOf } from "~/lib/places";

import { type LayeredState, sampled } from "./view";

type Values = readonly (readonly [name: string, value: number])[];

/** Nearer to each other everywhere the two Fermi levels are one line, eV. */
const ONE_LEVEL = 1e-3;

const levelsPart = (state: LayeredState) => {
  const { WFn, WFp } = sampled(state);
  return WFn.some((W, i) => Math.abs(W - WFp[i]) > ONE_LEVEL);
};

function inLayers(
  state: Exclude<LayeredState, { simulation: "crystal" }>,
  lens: Lens,
  x: number,
): Values {
  const { regions, blocks, profile } = state;
  const { n, p, E, WL, WFn } = profile([x]);
  const rho = blocks.find(({ from, to }) => x >= from && x < to)?.rho ?? 0;
  const charge = lens === "field" ? ([["ϱ", rho]] as const) : [];
  // In a metal there are no bands, and densities like those of a semiconductor would be invented.
  if (regions.some(({ kind, to }) => kind === "metal" && x < to))
    return [["E", 0], ...charge];
  const level = levelsPart(state) ? "W_L − W_Fn" : "W_L − W_F";
  return [
    ["n", n[0]],
    ["p", p[0]],
    ["E", E[0]],
    ...(lens === "bands" ? ([[level, WL[0] - WFn[0]]] as const) : []),
    ...charge,
  ];
}

/** What one reads off at the place u of the device, for the MOSFET at its cut; by the names that `readOff` gives their units */
export function valuesAt(state: State, lens: Lens, u: number): Values {
  if (state.simulation === "mosfet") {
    const { psi, n, p } = state.surface;
    return [
      ["ψ_s", psi],
      ["n", n],
      ["p", p],
    ];
  }
  const x = placesOf(state).xOf(u);
  return state.simulation === "crystal"
    ? readAt(state, lens as "bands" | "densities", x)
    : inLayers(state, lens, x);
}
