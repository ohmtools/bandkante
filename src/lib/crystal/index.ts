import type { Device } from "~/lib/device";

import { charts } from "./charts";
import { hints, hintsOnCard, limits, marks } from "./hints";
import { begin } from "./process";
import { solve } from "./solve";

export { readAt } from "./read-off";

export const crystal: Device<"crystal"> = {
  solve,
  hints,
  hintsOnCard,
  limits,
  marks,
  stores: ({ excessMax }) => excessMax > 0,
  charts,
  begin,
};
