import type { Limit } from "~/lib/device";

import type { MosfetState } from "./state";

export function limits({
  values,
  settings,
  constants,
}: MosfetState): readonly Limit[] {
  const { ID, IBD, Uth, Eox, jG } = values as Record<string, number>;
  if (![ID, Uth, Eox].every(Number.isFinite)) return ["solver"];
  const { IDmax, jMax, EoxBD, thSubDiode } = constants;
  const { UBS, UDS } = settings;
  const found: Limit[] = [];
  if (Math.max(Math.abs(ID), Math.abs(IBD)) > IDmax || jG > jMax)
    found.push("current");
  if (Math.abs(Eox) > EoxBD) found.push("oxide");
  if (Math.max(UBS, UBS - UDS) > thSubDiode) found.push("substrate");
  return found;
}
