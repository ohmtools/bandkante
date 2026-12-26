import type { Constants } from "~/lib/constants";

import type { Channel } from "./channel";
import type { MosfetState } from "./state";
import { bendingBy, seriesCapacitance } from "./surface";
import type { Transistor } from "./transistor";

/** `psi`: bending at the end that conducts; UDB: drain against the substrate */
export function capacitancesOf(
  fet: Transistor,
  { a, U, isSwapped }: Channel,
  psi: number,
  UDB: number,
  { Cov, AD, Nwell, Umin }: Constants,
): MosfetState["capacitances"] {
  const { CoxTotal, UT, NA, lnNi, eps, q } = fet;
  const isOpen = a > 0;
  // The gate reaches the channel as far as it is open; from pinch-off on the far end has no share.
  const far = Math.max(a - U, 0);
  const shareOf = (other: number) =>
    isOpen ? (2 / 3) * CoxTotal * (1 - (other / (a + far)) ** 2) : 0;
  const [near, away] = [shareOf(far) + Cov, shareOf(a) + Cov];

  const builtIn = UT * (Math.log(Nwell) + Math.log(NA) - 2 * lnNi);
  const barrier = Math.max(builtIn + UDB, Umin);
  return {
    CGS: isSwapped ? away : near,
    CGD: isSwapped ? near : away,
    CGB: isOpen ? 0 : CoxTotal * seriesCapacitance(psi, Infinity, fet),
    CDB: eps * AD * Math.sqrt((q * NA) / (2 * eps * barrier)),
  };
}

/** C(V): C′/C′_ox without source and drain at the voltage U_GB */
export const relativeCapacitance = (fet: Transistor, UGB: number) => {
  const phi = 2 * fet.phib;
  return seriesCapacitance(bendingBy(UGB - fet.UFB, phi, fet), phi, fet);
};
