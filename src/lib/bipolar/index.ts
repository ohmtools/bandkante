import type { Device } from "~/lib/device";

import { charts } from "./charts";
import { hints, hintsOnCard, limits } from "./effects";
import { begin } from "./process";
import { solve } from "./solve";

export const bipolar: Device<"bipolar"> = {
  solve,
  hints,
  hintsOnCard,
  limits,
  // With U_BE ≤ 0 this voltage borders on inverse operation.
  marks: ({ settings: { UBE } }) =>
    UBE > 0 ? [{ parameter: "UCE", name: "satBorder", value: UBE }] : [],
  stores: (state) => state.case !== "cutoff" && state.case !== "equilibrium",
  charts,
  begin,
};
