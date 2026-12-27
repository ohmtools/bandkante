import type { Limit } from "~/lib/device";
import { holding } from "~/lib/hints";

import type { MosfetState } from "./state";

export function limits({
  values,
  settings,
  constants,
}: MosfetState): readonly Limit[] {
  const { ID, IBD, Uth, Eox, jG } = values;
  if (![ID, Uth, Eox, jG].every(Number.isFinite)) return ["solver"];
  const { IDmax, jMax, EoxBD, thSubDiode } = constants;
  const { UBS, UDS } = settings;
  return holding({
    current: Math.max(Math.abs(ID), Math.abs(IBD)) > IDmax || jG > jMax,
    oxide: Math.abs(Eox) > EoxBD,
    substrate: Math.max(UBS, UBS - UDS) > thSubDiode,
  });
}
