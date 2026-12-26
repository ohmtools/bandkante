import type { Device } from "~/lib/device";

import { charts } from "./charts";
import { hints, hintsOnCard } from "./hints";
import { limits } from "./limits";
import { marks } from "./marks";
import { solve } from "./solve";

export const mosfet: Device<"mosfet"> = {
  solve,
  hints,
  hintsOnCard,
  limits,
  marks,
  stores: (state) => state.case !== "cutoff",
  charts,
};
